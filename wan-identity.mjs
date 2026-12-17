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
      if(bytesRead!==length)throw Error('อ่านตัวอย่างไฟล์ Wan ไม่ครบ')
      digest.update(bytes)
    }
    const id=stamp(info)
    if(id!==stamp(await file.stat({bigint:true})))throw Error('ไฟล์ Wan เปลี่ยนระหว่างอ่าน')
    return {size,sampleSha256:digest.digest('hex'),revision:hash().update(path).update(id).digest('hex')}
  }finally{await file.close()}
}

export async function wanIdentity(files){
  if(!validWanFiles(files))throw Error('ชื่อไฟล์ Wan ไม่ถูกต้อง')
  const roots=new Set([locations().comfy])
  if(managed)roots.add(join(portable,'ComfyUI','models'))
  const result=[]
  for(const [i,name] of files.entries()){
    const candidates=[]
    for(const root of roots){
      try{
        const data=await sample(root,directories[i],name)
        if(data&&!candidates.some(c=>c.revision===data.revision))candidates.push(data)
      }catch(e){
        if(!['ENOENT','ENOTDIR'].includes(e.code))throw Error('ตรวจไฟล์ Wan ไม่สำเร็จ · '+name)
      }
    }
    result.push({directory:directories[i],name,candidates})
  }
  return result
}
export async function assertWanIdentity(input){
  if(!input.wanIdentity)return
  const actual=await wanIdentity(input.wanFiles)
  const changed=actual.find((file,i)=>JSON.stringify(file)!==JSON.stringify(input.wanIdentity[i]))
  if(changed)throw Error('ไฟล์โมเดลเปลี่ยนหรือหายไป · '+changed.name+' · กรุณาตรวจโฟลเดอร์แล้วส่งงานใหม่')
}
