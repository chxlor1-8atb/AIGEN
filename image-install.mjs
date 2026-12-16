import {homedir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {createReadStream,createWriteStream} from 'node:fs'
import {mkdir,lstat,statfs,link,unlink} from 'node:fs/promises'
import {pipeline} from 'node:stream/promises'
import {imageCheckpoint,variants,refVariants} from './models.mjs'

const base='Comfy-Org/MiniMax-H3'
const catalog=[
 ['Comfy-Org/MiniMax-H3-Image','diffusion_models',imageCheckpoint,'nativeImage'],
 ['Comfy-Org/MiniMax-H3','text_encoders','qwen3vl_32b_minimax_h3_int8_convrot.safetensors','textEncoder'],
 ['ostris/ostris_h3_image_vae','vae','ostris_h3_image_vae_fp16.safetensors','imageVae']
]
const videoVae=[base,'vae','minimax_h3_video_vae_int8_convrot.safetensors','videoVae']
const packs=new Map([
 ['image',catalog],
 ['fl',[[base,'diffusion_models',variants.int8.file,'checkpoint'],catalog[1],videoVae]],
 ['ref',[[base,'diffusion_models',refVariants.int8.file,'checkpoint'],catalog[1],videoVae]],
 ['audio',[[base,'vae','minimax_h3_audio_vae_fp32.safetensors','audioVae']]]
])
async function entry(path){
 try{return await lstat(path)}catch(e){if(e.code!=='ENOENT')throw e}
}
async function describe([repo,dir,name],root,signal){
 const path=repo.startsWith('ostris/')?name:dir+'/'+name
 const response=await fetch('https://huggingface.co/api/models/'+repo+'?blobs=true',
   {signal:AbortSignal.any([signal,AbortSignal.timeout(30000)])})
 if(!response.ok)throw Error('Hugging Face '+response.status+' · '+repo)
 const {sha,siblings}=await response.json()
 const file=siblings?.find(x=>x.rfilename===path)
 const digest=file?.lfs?.sha256,size=file?.size
 if(!/^[a-f0-9]{40}$/.test(sha)||!/^[a-f0-9]{64}$/.test(digest)||!Number.isSafeInteger(size)||size<1||size>60e9)
   throw Error('ตรวจข้อมูลไฟล์ไม่ได้ · '+name)
 const dest=join(root,dir,name),part=dest+'.'+digest+'.part'
 if(await entry(dest))throw Error('มีไฟล์ที่ Tela อ่านไม่ได้ · '+name)
 const prev=await entry(part)
 if(prev&&(!prev.isFile()||prev.nlink!==1||prev.size>size))throw Error('ตรวจไฟล์ค้าง · '+name)
 return {url:'https://huggingface.co/'+repo+'/resolve/'+sha+'/'+path,name,size,digest,dest,part,offset:prev?.size||0,dir}
}

async function download(f,signal,report){
 const {part,dest,name,size,digest,url,offset}=f
 const hash=createHash('sha256')
 let bytes=0,last=0
 // Hash a previously saved prefix once, then continue from the network stream.
 if(offset){
   report({label:'ตรวจส่วนที่ดาวน์โหลดแล้ว · '+name})
   for await(const chunk of createReadStream(part,{signal,highWaterMark:1024*1024})){
     hash.update(chunk)
     bytes+=chunk.length
   }
   if(bytes!==offset)throw Error('ไฟล์ดาวน์โหลดเปลี่ยนระหว่างตรวจ กรุณาลองใหม่')
 }
 if(offset<size){
   report({label:name,bytes,size})
   const response=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(86400000)]),headers:offset?{Range:'bytes='+offset+'-'}:{}})
   if(!response.ok)throw Error('Hugging Face '+response.status+' · '+name)
   if(offset&&(response.status!==206||!response.headers.get('content-range')?.startsWith('bytes '+offset+'-')))
     throw Error('ดาวน์โหลดต่อไม่ได้ · '+name)
   await pipeline(response.body,async function*(chunks){
     for await(const chunk of chunks){
       bytes+=chunk.length
       if(bytes>size)throw Error('ขนาดเกินกำหนด')
       if(Date.now()-last>500){report({label:name,bytes,size});last=Date.now()}
       hash.update(chunk)
       yield chunk
     }
   },createWriteStream(part,{flags:offset?'a':'wx'}),{signal})
 }
 if(bytes!==size)throw Error('ดาวน์โหลดไม่ครบ กดติดตั้งอีกครั้งเพื่อทำต่อ')
 report({label:'ตรวจ SHA-256 · '+name})
 if((await lstat(part)).size!==size)throw Error('ขนาดไฟล์บนดิสก์ไม่ตรง')
 if(hash.digest('hex')!==digest){
   await unlink(part)
   throw Error('SHA-256 ไม่ตรง กรุณาดาวน์โหลดใหม่ · '+name)
 }
 await link(part,dest)
 await unlink(part)
}
export async function installImages(status,limit,signal,report,pack='image'){
 if(!packs.has(pack))throw Error('ไม่พบชุดโมเดล')
 const p=pack==='fl'?status:status.ref
 if(!p?.gpu)throw Error(p?.telaIssue||status.telaIssue||'ตรวจ Tela และ CUDA ก่อนติดตั้ง')
 const root=process.env.TELA_MODELS||join(homedir(),'.tela','models')
 const files=[]
 for(const item of packs.get(pack)){
   if((item[3]==='checkpoint'&&p.formats.length)||p[item[3]]||(item[3]==='nativeImage'&&p.formats.length))continue
   files.push(await describe(item,root,signal))
 }
 const total=files.reduce((n,f)=>n+f.size-f.offset,0)
 if(!files.length)return
 await mkdir(root,{recursive:true})
 const fs=await statfs(root),free=fs.bavail*fs.bsize
 if(limit===null||limit!==total||free<total+1073741824){
   report({plan:files.map(f=>f.name),total,free,space:free>=total+1073741824})
   return
 }
 for(const f of files){
   await mkdir(join(root,f.dir),{recursive:true})
   await download(f,signal,report)
 }
}
