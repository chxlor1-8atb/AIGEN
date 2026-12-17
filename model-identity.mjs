import {variants,refVariants} from './models.mjs'
import {createHash} from 'node:crypto'
import {open,realpath} from 'node:fs/promises'
import {join,relative,isAbsolute,sep} from 'node:path'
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

export async function currentIdentity(input,full){
  if(input.wanIdentity)return wanIdentity(input.wanFiles||input.wanIdentity.map(f=>f.name),full)
  return telaIdentity(input.format,input.generator==='identity'||input.board?.generator==='identity',
    input.telaIdentity.length===4,full)
}
export async function assertModelIdentity(input){
  const original=input.wanIdentity||input.telaIdentity
  if(!original)return
  const actual=await currentIdentity(input)
  const changed=actual.find((file,i)=>JSON.stringify(file)!==JSON.stringify(original[i]))
  if(changed)throw Error('ไฟล์โมเดลเปลี่ยนหรือหายไป · '+changed.name+' · กรุณาตรวจโฟลเดอร์แล้วส่งงานใหม่')
}

export async function fullModelHashes(job,signal,report){
  const original=job.wanIdentity||job.telaIdentity
  if(!original?.length||original.some(f=>f.candidates.length!==1))
    throw Error('ต้องมีพาธที่ยืนยันได้หนึ่งตำแหน่งต่อไฟล์')
  const before=await currentIdentity(job)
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
    return {name:f.name,sha256:c.sha256}
  })
}
