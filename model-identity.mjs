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
async function sample(root,dir,name){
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
    const id=stamp(info)
    if(id!==stamp(await file.stat({bigint:true})))throw Error('ไฟล์โมเดลเปลี่ยนระหว่างอ่าน')
    return {size,sampleSha256:digest.digest('hex'),revision:hash().update(path).update(id).digest('hex')}
  }finally{await file.close()}
}

export async function wanIdentity(files){
  if(!validWanFiles(files))throw Error('ชื่อไฟล์ Wan ไม่ถูกต้อง')
  return collect(files.map((name,i)=>({directory:directories[i],name})),false)
}

export async function telaIdentity(format,ref,audio){
  const variant=(ref?refVariants:variants)[format]
  if(!variant?.file)throw Error('ไม่พบรุ่น Tela')
  const files=[
    {directory:'diffusion_models',name:variant.file},
    {directory:'text_encoders',name:'qwen3vl_32b_minimax_h3_int8_convrot.safetensors'},
    {directory:'vae',name:'minimax_h3_video_vae_int8_convrot.safetensors'}
  ]
  if(audio)files.push({directory:'vae',name:'minimax_h3_audio_vae_fp32.safetensors'})
  return collect(files,true)
}

function rootsFor(tela){
  const paths=locations()
  if(tela)return new Set([paths.active,paths.comfy])
  const roots=new Set([paths.comfy])
  if(managed)roots.add(join(portable,'ComfyUI','models'))
  return roots
}

async function collect(files,tela){
  const result=[]
  for(const {directory,name} of files){
    const candidates=[]
    for(const root of rootsFor(tela)){
      try{
        const data=await sample(root,directory,name)
        if(data&&!candidates.some(c=>c.revision===data.revision))candidates.push(data)
      }catch(e){
        if(!['ENOENT','ENOTDIR'].includes(e.code))throw Error('ตรวจไฟล์โมเดลไม่สำเร็จ · '+name)
      }
    }
    result.push({directory,name,candidates})
  }
  return result
}

export async function currentIdentity(input){
  if(input.wanIdentity)return wanIdentity(input.wanFiles||input.wanIdentity.map(f=>f.name))
  return telaIdentity(input.format,input.generator==='identity'||input.board?.generator==='identity',
    input.telaIdentity.length===4)
}
export async function assertModelIdentity(input){
  const original=input.wanIdentity||input.telaIdentity
  if(!original)return
  const actual=await currentIdentity(input)
  const changed=actual.find((file,i)=>JSON.stringify(file)!==JSON.stringify(original[i]))
  if(changed)throw Error('ไฟล์โมเดลเปลี่ยนหรือหายไป · '+changed.name+' · กรุณาตรวจโฟลเดอร์แล้วส่งงานใหม่')
}
