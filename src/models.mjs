import {selectedRoot} from './model-location.mjs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {join,isAbsolute} from 'node:path'
import {locateModels} from './engine.mjs'
import {link,lstat,mkdtemp,open,rm,statfs} from 'node:fs/promises'

import {selectedTela,telaCommand} from './tela-engine.mjs'

const exec=promisify(execFile)
const localModels=selectedRoot||locateModels()
if(localModels)process.env.TELA_MODELS=localModels
export const imageCheckpoint='minimax_h3_image_pruned_int8_convrot.safetensors'
export const variants = {
  int8: {file:'minimax_h3_fl2va_pruned_int8_convrot.safetensors',dit:'int8'},
  int4: {file:'minimax-h3-fl2va-int4.safetensors',dit:'w4a8',metadata:'tela_w4a4_v1'},
  nvfp4: {file:'minimax-h3-fl2va-nvfp4.safetensors',dit:'nvfp4',metadata:'nvfp4'}
}

export const refVariants = Object.fromEntries(Object.entries(variants).map(([key,v])=>
  [key,{...v,file:v.file.replace('fl2va','ref2va')}]))
export function targetFor(cc) {
  if ([120,121].includes(cc)) return 'nvfp4'
  if ([86,89].includes(cc)) return 'int4'
  return null
}

const unavailable = telaIssue => ({telaIssue,formats:[],target:null,canConvert:false})
async function exists(path) {
  try {return await lstat(path)}
  catch (e) {if (e.code!=='ENOENT') throw e}
}

// Only use roots discovered by Tela. Never accept paths, executable names or flags over HTTP.
async function doctor(command,run=exec) {
  const {stdout}=await run(command,['doctor','--json'],{timeout:30000,windowsHide:true}).catch(err=>{
    // Tela writes a full report even when its health check exits with status 1.
    if(err.code!==1||!err.stdout)throw err
    return err
  })
  const info=JSON.parse(stdout)
  if(typeof info?.gpu?.ok!=='boolean'||!info.media||!info.models)throw Error('Invalid doctor report')
  return info
}

async function inspect({gpu,media,models,host,spill},files=variants) {
  if (!gpu?.ok) return {status:unavailable('ไม่พบ GPU NVIDIA ที่ใช้ CUDA ได้ ตรวจไดรเวอร์ก่อนสร้างวิดีโอ')}
  const target = targetFor(gpu.cc)
  const detected = new Set(models.checkpoints.map(c=>c.name))
  const formats = ['int8','int4','nvfp4'].filter(f =>
    (f!=='nvfp4' || target==='nvfp4') && detected.has(files[f].file))
  const textEncoder=models.text_encoders.includes('qwen3vl_32b_minimax_h3_int8_convrot.safetensors')
  const videoVae=models.vaes.includes('minimax_h3_video_vae_int8_convrot.safetensors')
  const audioVae=models.vaes.includes('minimax_h3_audio_vae_fp32.safetensors')
  const imageVae=['ostris_h3_image_vae_fp16.safetensors','minimax_h3_image_vae_fp16.safetensors'].some(name=>models.vaes.includes(name))
  const assets = textEncoder && videoVae
  const family=files===variants?'FL2VA':'Ref2VA'
  const missing=[!formats.length&&'MiniMax-H3 '+family,!textEncoder&&'Qwen3-VL text encoder',!videoVae&&'Video VAE'].filter(Boolean)
  const telaIssue = !media?.ffmpeg||media.ffprobe===false?'ต้องมี FFmpeg และ ffprobe สำหรับวิดีโอ':assets && formats.length ? '' : 'ยังขาด '+missing.join(', ')
  const status = {nativeImage:detected.has(imageCheckpoint),formats,target,textEncoder,videoVae,audioVae,imageVae,gpu:gpu.name,telaIssue,canConvert:false,
    spillFreeMiB:spill?.free_bytes>0?Math.floor(spill.free_bytes/1048576):null,spillWritable:spill?.writable,driver:gpu.driver_version,compute:gpu.cc,vramFreeMiB:gpu.vram_free_mb,vramTotalMiB:gpu.vram_total_mb,ramAvailableMiB:host?.ram_avail_mb}
  if (!target) return {status:{...status,reason:'GPU นี้อยู่นอกรุ่นที่รองรับการแปลงอัตโนมัติ'}}
  if (formats.includes(target)) return {status:{...status,reason:'พบไฟล์ '+target.toUpperCase()+' แล้ว'}}
  if (!formats.includes('int8')) return {status:{...status,reason:'ต้องมีต้นฉบับ INT8 ConvRot'}}
  const roots = models.roots?.map(r=>r.path) || []
  for (const root of new Set([...roots,models.dir])) {
    if (!root || !isAbsolute(root)) continue
    const dir = join(root,'diffusion_models')
    const source = join(dir,files.int8.file)
    const output = join(dir,files[target].file)
    if (!(await exists(source))?.isFile()) continue
    if (await exists(output)) return {status:{...status,reason:'ไฟล์ปลายทางมีอยู่แล้ว ระบบจะไม่เขียนทับ'}}
    const {bavail,bsize} = await statfs(dir)
    if (bavail*bsize < 15*1024**3) return {status:{...status,reason:'เตรียมพื้นที่ว่างอย่างน้อย 15 GiB ในไดรฟ์โมเดล'}}
    return {status:{...status,canConvert:true},dir,source,output}
  }
  return {status:{...status,reason:'ไม่พบไฟล์ต้นฉบับใน diffusion_models'}}
}

export async function modelStatus(engine=selectedTela,run=exec) {
  const source=engine.source
  if(!engine.command)return {...unavailable(engine.issue),telaEngine:{source,doctor:'unavailable'}}
  let telaEngine={source,doctor:'failed'}
  try {
    const info=await doctor(engine.command,run)
    // Expose only public metadata. Doctor also reports user paths and environment overrides.
    const version=/^[a-z0-9][a-z0-9.+_-]{0,63}$/i.test(info.version??'')?info.version:undefined
    telaEngine={source,version,doctor:!info.gpu.ok?'no-gpu':!info.media.ffmpeg?'missing-ffmpeg':info.ok===false?'warning':'ok'}
    const [fl,ref]=await Promise.all([inspect(info),inspect(info,refVariants)])
    return {...fl.status,ref:ref.status,telaEngine}
  }catch{
    const issue=source==='override'?'เรียก tela doctor จากไฟล์ใน TELA_BIN ไม่สำเร็จ':'ตรวจสอบการติดตั้งด้วย tela doctor'
    return {...unavailable(issue),telaEngine}
  }
}

const tensorBits=new Map(Object.entries({
  BOOL:8,I8:8,U8:8,F8_E4M3:8,F8_E5M2:8,F8_E8M0:8,F8_E4M3FNUZ:8,F8_E5M2FNUZ:8,
  I16:16,U16:16,F16:16,BF16:16,I32:32,U32:32,F32:32,
  I64:64,U64:64,F64:64,C64:64,C128:128,F4:4,F6_E2M3:6,F6_E3M2:6
}))
// Read just the SafeTensors header. A truncated interrupted conversion must never be published.
export async function checkWeights(path,target) {
  const file = await open(path,'r')
  try {
    const {size} = await file.stat()
    const prefix = Buffer.alloc(8)
    await file.read(prefix,0,8,0)
    const n = Number(prefix.readBigUInt64LE())
    if (n < 2 || n > 32*1024**2 || n+8>=size) throw Error('Invalid header')
    const bytes = Buffer.alloc(n)
    if ((await file.read(bytes,0,n,8)).bytesRead!==n) throw Error('Short header')
    const weights=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
    if(!weights||typeof weights!=='object'||Array.isArray(weights))throw Error('Invalid header')
    const meta=weights.__metadata__
    delete weights.__metadata__
    const unknown=new Set()
    if (target && (meta?.format!==variants[target].metadata || meta?.self_contained!=='true')) throw Error('Incorrect format')
    const ranges = Object.values(weights).map(t=>{
      if(!Array.isArray(t.shape)||!t.shape.every(d=>Number.isSafeInteger(d)&&d>=0)||
         typeof t.dtype!=='string'||!Array.isArray(t.data_offsets)||t.data_offsets.length!==2)
        throw Error('Invalid tensor')
      const [start,stop]=t.data_offsets
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(stop)||start<0||stop<start)
        throw Error('Invalid offsets')
      const bits=tensorBits.get(t.dtype)
      if(!bits)unknown.add(t.dtype.slice(0,40))
      else {
        let elements=t.shape.includes(0)?0n:1n
        for(const dim of t.shape){
          elements*=BigInt(dim)
          if(elements>BigInt(size)*8n)throw Error('Invalid shape')
        }
        if(elements*BigInt(bits)!==BigInt(stop-start)*8n)
          throw Object.assign(Error('Inconsistent tensor byte length'),{code:'TENSOR_SIZE'})
      }
      return t.data_offsets
    }).sort((a,b)=>a[0]-b[0]||a[1]-b[1])
    let end = 0
    for (const [lo,hi] of ranges) {
      if (lo!==end || !Number.isSafeInteger(hi) || hi<lo) throw Error('Invalid offsets')
      end = hi
    }
    if (end+n+8!==size) throw Error('Incomplete checkpoint')
    return {tensors:ranges.length,unknown:[...unknown].slice(0,8)}
  } finally {await file.close()}
}

export async function convertModel(execute,signal,report,ref=false) {
  const files=ref?refVariants:variants
  const command=telaCommand()
  const {status,source,dir,output} = await inspect(await doctor(command),files)
  if (!status.canConvert) throw Error('Conversion unavailable')
  const {target} = status
  const staging = await mkdtemp(join(dir,'.aigen-'))
  const tmp = join(staging,files[target].file)
  try {
    report({label:'กำลังแปลง INT8 เป็น '+target.toUpperCase()})
    await execute(command,['quantize','--in',source,'--format',target,'-o',tmp],signal,()=>{})
    report({label:'กำลังตรวจไฟล์โมเดล'})
    await checkWeights(tmp,target)
    signal.throwIfAborted()
    // Same-volume hard link is atomic and fails if the destination appeared in the meantime.
    await link(tmp,output)
  } finally {await rm(staging,{recursive:true,force:true,maxRetries:3})}
  return target
}
