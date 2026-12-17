import {variants,refVariants} from './models.mjs'
import {createHash} from 'node:crypto'
import {stageConfig} from './stage-config.mjs'
import {open,realpath,readdir,stat} from 'node:fs/promises'
import {join,relative,isAbsolute,sep,dirname,basename} from 'node:path'
import {managed,portable} from './local-runtime.mjs'
import {locations} from './model-location.mjs'
import {validWanFiles} from './comfy.mjs'

const directories=['diffusion_models','text_encoders','vae']
const stamp=s=>[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':')
const hash=()=>createHash('sha256')

// A bounded change detector, not a full integrity digest. Do not put machine
// paths in the exported history. Reject traversal through nested symlinks.
async function sample(root,dir,name,full){
  const path=await realpath(join(root,dir,...name.split(/[\\/]/)))
  const base=await realpath(root)
  const rel=relative(base,path)
  if(!rel||isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep))return null
  const file=await open(path,'r')
  try{
    const info=await file.stat({bigint:true})
    const size=Number(info.size)
    if(!info.isFile()||!Number.isSafeInteger(size)||size<1)return null
    const length=Math.min(size,65536)
    const bytes=Buffer.allocUnsafe(length)
    const digest=hash().update(String(size))
    for(const pos of new Set([0,Math.floor((size-length)/2),size-length])){
      const {bytesRead}=await file.read(bytes,0,length,pos)
      if(bytesRead!==length)throw Error('อ่านตัวอย่างไฟล์โมเดลไม่ครบ')
      digest.update(bytes)
    }
    let sha256
    if(full){
      const content=hash()
      let offset=0
      while(offset<size){
        full.signal.throwIfAborted()
        const {bytesRead}=await file.read(full.buffer,0,Math.min(full.buffer.length,size-offset),offset)
        if(!bytesRead)throw Error('อ่านไฟล์ไม่ครบ')
        content.update(full.buffer.subarray(0,bytesRead))
        offset+=bytesRead
        full.progress(bytesRead,name)
      }
      sha256=content.digest('hex')
    }
    const id=stamp(info)
    if(id!==stamp(await file.stat({bigint:true})))throw Error('ไฟล์โมเดลเปลี่ยนระหว่างอ่าน')
    return {size,...(sha256?{sha256}:{}),sampleSha256:digest.digest('hex'),revision:hash().update(path).update(id).digest('hex')}
  }finally{await file.close()}
}

export async function wanIdentity(files,full){
  if(!validWanFiles(files))throw Error('ชื่อไฟล์ Wan ไม่ถูกต้อง')
  return collect(files.map((name,i)=>({directory:directories[i],name})),false,full)
}

export async function telaIdentity(format,ref,audio,full){
  const variant=(ref?refVariants:variants)[format]
  if(!variant?.file)throw Error('ไม่พบรุ่น Tela')
  const files=[
    {directory:'diffusion_models',name:variant.file},
    {directory:'text_encoders',name:'qwen3vl_32b_minimax_h3_int8_convrot.safetensors'},
    {directory:'vae',name:'minimax_h3_video_vae_int8_convrot.safetensors'}
  ]
  if(audio)files.push({directory:'vae',name:'minimax_h3_audio_vae_fp32.safetensors'})
  return collect(files,true,full)
}

function rootsFor(tela){
  const paths=locations()
  if(tela)return new Set([paths.active,paths.comfy])
  const roots=new Set([paths.comfy])
  if(managed)roots.add(join(portable,'ComfyUI','models'))
  return roots
}

async function collect(files,tela,full){
  const result=[]
  for(const {directory,name} of files){
    const candidates=[]
    for(const root of rootsFor(tela)){
      try{
        const data=await sample(root,directory,name,full)
        if(data&&!candidates.some(c=>c.revision===data.revision))candidates.push(data)
      }catch(e){
        if(!['ENOENT','ENOTDIR'].includes(e.code))throw Error('ตรวจไฟล์โมเดลไม่สำเร็จ · '+name)
      }
    }
    result.push({directory,name,candidates})
  }
  return result
}

export async function stageIdentity(only,full,includeImage=false){
  const c=await stageConfig()
  const rows=[]
  async function add(stage,path,label){
    if(!path||!isAbsolute(path))throw Error('ตรวจพาธโมเดล '+stage)
    const name=basename(path)
    const candidate=await sample(dirname(path),'.',name,full)
    if(!candidate)throw Error('อ่านไฟล์โมเดลไม่ได้ · '+name)
    rows.push({directory:stage,name:label||name,candidates:[candidate]})
  }
  if(only==='image'||(!only&&includeImage)){
    async function component(source,role){
      if(!isAbsolute(source||''))throw Error('ตรวจพาธ '+role)
      const info=await stat(source)
      if(info.isFile())return add('image',source,role+'/'+basename(source))
      const dirs=role==='SDXL'?['','unet','vae','text_encoder','text_encoder_2','scheduler','tokenizer','tokenizer_2']:['']
      let weights=0
      for(const dir of dirs){
        const items=await readdir(join(source,dir),{withFileTypes:true}).catch(e=>{
          if(e.code==='ENOENT')return []
          throw e
        })
        const names=items.filter(f=>f.isFile()&&/\.(safetensors|bin|json|txt)$/i.test(f.name)).map(f=>f.name).sort()
        for(const name of names){
          if(/\.(safetensors|bin)$/i.test(name))weights++
          await add('image',join(source,dir,name),[role,dir,name].filter(Boolean).join('/'))
        }
      }
      if(!weights)throw Error('ไม่พบไฟล์น้ำหนัก '+role)
    }
    if(c.sdxl||c.imagePython){
      await component(c.sdxl,'SDXL')
      if(c.lora)await component(c.lora,'LoRA')
    }
  }
  if(!only||only==='voice'){
    if(!isAbsolute(c.cosyModel||''))throw Error('ตรวจพาธ cosyModel')
    const names=(await readdir(c.cosyModel)).filter(n=>/\.(pt|pth|onnx|safetensors|yaml|bin)$/i.test(n)).sort()
    if(!names.some(n=>!n.endsWith('.yaml')))throw Error('ไม่พบไฟล์น้ำหนัก CosyVoice')
    for(const name of names)await add('voice',join(c.cosyModel,name))
    const base=join(c.cosyModel,'CosyVoice-BlankEN')
    const extra=await readdir(base).catch(e=>{if(e.code==='ENOENT')return [];throw e})
    for(const name of extra.filter(n=>/\.(safetensors|bin|json)$/i.test(n)).sort())
      await add('voice',join(base,name),'CosyVoice-BlankEN/'+name)
  }
  if(!only||only==='sync'){
    await add('sync',c.syncConfig)
    await add('sync',c.syncCheckpoint)
    if(isAbsolute(c.syncRepo||'')){
      const base=join(c.syncRepo,'checkpoints','whisper')
      const entries=await readdir(base).catch(e=>{if(e.code==='ENOENT')return [];throw e})
      for(const name of ['tiny.pt','small.pt'])if(entries.includes(name))
        await add('sync',join(base,name),'whisper/'+name)
    }
  }
  if(!only||only==='scale')await add('scale',c.upscaler)
  return rows
}

export function storedModels(input){
  const primary=input.wanIdentity||input.telaIdentity
  return primary&&primary.concat(input.stageIdentity||[])
}

function verify(original,actual){
  if(JSON.stringify(original)===JSON.stringify(actual))return
  const i=original.findIndex((file,i)=>JSON.stringify(file)!==JSON.stringify(actual[i]))
  const changed=i<0?actual[original.length]:original[i]
  throw Error('ไฟล์โมเดลเปลี่ยนหรือหายไป · '+changed.name+' · กรุณาตรวจโฟลเดอร์แล้วส่งงานใหม่')
}
export async function assertStage(input,stage){
  if(!input.stageIdentity||(stage==='image'&&!input.trackImage))return
  verify(input.stageIdentity.filter(f=>f.directory===stage),await stageIdentity(stage))
}

export async function currentIdentity(input,full,includeStages=true){
  const primary=input.wanIdentity?
    await wanIdentity(input.wanFiles||input.wanIdentity.map(f=>f.name),full):
    await telaIdentity(input.format,input.generator==='identity'||input.board?.generator==='identity',
      input.telaIdentity.length===4,full)
  if(includeStages&&input.stageIdentity)primary.push(...await stageIdentity(undefined,full,input.trackImage))
  return primary
}
export async function assertModelIdentity(input,includeStages=false){
  const original=includeStages?storedModels(input):input.wanIdentity||input.telaIdentity
  if(original)verify(original,await currentIdentity(input,undefined,includeStages))
}

export async function fullModelHashes(job,signal,report){
  const original=storedModels(job)
  if(!original?.length||original.some(f=>f.candidates.length!==1))
    throw Error('ต้องมีพาธที่ยืนยันได้หนึ่งตำแหน่งต่อไฟล์')
  const before=await currentIdentity(job)
  if(original.length!==before.length||original.some((f,i)=>f.name!==before[i].name||f.directory!==before[i].directory))
    throw Error('รายการไฟล์เปลี่ยน กรุณาตรวจโฟลเดอร์โมเดล')
  if(before.some(f=>f.candidates.length!==1))throw Error('ตรวจโฟลเดอร์โมเดลอีกครั้ง มีไฟล์หายหรือพบหลายตำแหน่ง')
  if(!job.fullHashes&&JSON.stringify(before)!==JSON.stringify(original))
    throw Error('ตัวอย่างไฟล์เปลี่ยนจากตอนเข้าคิว จึงไม่บันทึกค่าเริ่มต้น')
  const total=before.reduce((sum,f)=>sum+f.candidates[0].size,0)
  let done=0,last=0
  const result=await currentIdentity(job,{signal,buffer:Buffer.allocUnsafe(1024*1024),
    progress(bytes,name){
      done+=bytes
      if(Date.now()-last>400){report({name,done,total});last=Date.now()}
    }})
  signal.throwIfAborted()
  if(JSON.stringify(await currentIdentity(job))!==JSON.stringify(before))
    throw Error('ไฟล์เปลี่ยนระหว่างตรวจ กรุณาเริ่มใหม่')
  return result.map((f,i)=>{
    const c=f.candidates[0]
    if(f.candidates.length!==1||c.revision!==before[i].candidates[0].revision||!c.sha256)
      throw Error('ไฟล์เปลี่ยนระหว่างตรวจ กรุณาเริ่มใหม่')
    return {directory:f.directory,name:f.name,sha256:c.sha256}
  })
}
