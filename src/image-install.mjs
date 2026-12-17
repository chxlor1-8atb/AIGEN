import {blockIndex,maintain} from './model-integrity.mjs'
import {fileURLToPath} from 'node:url'
import {homedir} from 'node:os'
import {join,isAbsolute} from 'node:path'
import {createHash} from 'node:crypto'
import {createReadStream,createWriteStream} from 'node:fs'
import {opendir,mkdir,lstat,statfs,link,unlink} from 'node:fs/promises'
import {pipeline} from 'node:stream/promises'
import {checkWeights,imageCheckpoint,variants,refVariants} from './models.mjs'

const base='Comfy-Org/MiniMax-H3'
const catalog=[
 ['Comfy-Org/MiniMax-H3-Image','diffusion_models',imageCheckpoint,'nativeImage'],
 ['Comfy-Org/MiniMax-H3','text_encoders','qwen3vl_32b_minimax_h3_int8_convrot.safetensors','textEncoder'],
 ['ostris/ostris_h3_image_vae','vae','ostris_h3_image_vae_fp16.safetensors','imageVae']
]
const videoVae=[base,'vae','minimax_h3_video_vae_int8_convrot.safetensors','videoVae']
const wanRepo='Comfy-Org/Wan_2.2_ComfyUI_Repackaged'
const packs=new Map([
 ['wan',[
   [wanRepo,'diffusion_models','wan2.2_ti2v_5B_fp16.safetensors'],
   ['Comfy-Org/Wan_2.1_ComfyUI_repackaged','text_encoders','umt5_xxl_fp8_e4m3fn_scaled.safetensors'],
   [wanRepo,'vae','wan2.2_vae.safetensors']
 ]],
 ['image',catalog],
 ['fl',[[base,'diffusion_models',variants.int8.file,'checkpoint'],catalog[1],videoVae]],
 ['ref',[[base,'diffusion_models',refVariants.int8.file,'checkpoint'],catalog[1],videoVae]],
 ['audio',[[base,'vae','minimax_h3_audio_vae_fp32.safetensors','audioVae']]]
])
async function entry(path){
 try{return await lstat(path)}catch(e){if(e.code!=='ENOENT')throw e}
}
// Match ComfyUI's nested model directories without walking junctions.
async function* wanFiles(folder,names,signal){
 const pending=[folder]
 const allowed=new Set(names.map(n=>n.toLowerCase()))
 while(pending.length){
   signal.throwIfAborted()
   const current=pending.pop()
   if(!(await entry(current))?.isDirectory())continue
   for await(const item of await opendir(current)){
     signal.throwIfAborted()
     if(item.isSymbolicLink())continue
     const path=join(current,item.name)
     if(item.isDirectory())pending.push(path)
     else if(item.isFile()&&allowed.has(item.name.toLowerCase()))yield path
   }
 }
}
async function hasWanFile(folder,names,signal){
 for await(const path of wanFiles(folder,names,signal)){
   if((await entry(path))?.size>0)return true
 }
 return false
}
async function describe([repo,dir,name,remote],root,signal,metadata=new Map()){
 const path=dir==='assets'?remote:repo.startsWith('ostris/')?name:(repo.startsWith('Comfy-Org/Wan_')?'split_files/':'')+dir+'/'+name
 if(!metadata.has(repo)){
 const response=await fetch('https://huggingface.co/api/models/'+repo+'?blobs=true',
   {signal:AbortSignal.any([signal,AbortSignal.timeout(30000)])})
 if(!response.ok)throw Error('Hugging Face '+response.status+' · '+repo)
 metadata.set(repo,await response.json())
 }
 const {sha,siblings}=metadata.get(repo)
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
 const index=blockIndex()
 const hash=createHash('sha256')
 let bytes=0,last=0
 // Hash a previously saved prefix once, then continue from the network stream.
 if(offset){
   report({label:'ตรวจส่วนที่ดาวน์โหลดแล้ว · '+name})
   for await(const chunk of createReadStream(part,{signal,highWaterMark:1024*1024})){
     hash.update(chunk);index.add(chunk)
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
       hash.update(chunk);index.add(chunk)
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
 if(f.dir!=='assets')await index.save(f)
}
export async function installImages(status,limit,signal,report,pack='image',source='',confirmation){
 if(pack==='span'||pack==='lora'){
   const match=/^https:\/\/huggingface\.co\/([a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]+)\/(?:blob|resolve)\/main\/([a-zA-Z0-9_.\/-]+)$/.exec(source)
   const name=pack==='span'?'span.onnx':'style.safetensors'
   if(!match||source.includes('..')||!match[2].endsWith(pack==='span'?'.onnx':'.safetensors'))
     throw Error('ใช้ลิงก์ไฟล์ Hugging Face สาธารณะจากสาขา main ให้ตรงกับชนิดที่เลือก')
   const root=fileURLToPath(new URL('../runtime/',import.meta.url))
   if(await entry(join(root,'assets',name)))throw Error('มีไฟล์ '+name+' แล้ว หากต้องการเปลี่ยน ให้ย้ายไฟล์เดิมออกจาก runtime/assets ก่อน')
   const file=await describe([match[1],'assets',name,match[2]],root,signal)
   if(file.size>4*1024**3)throw Error('ไฟล์เสริมใหญ่เกิน 4 GiB')
   return transfer(root,[file],limit,signal,report)
 }
 const repair=pack==='repair-h3'||pack==='repair-wan'
 if(repair)pack=pack==='repair-h3'?'studio':'wan'
 const selected=pack==='series'?['fl','ref','audio']:pack==='studio'?['fl','ref','audio','image']:[pack]
 if(selected.some(key=>!packs.has(key)))throw Error('ไม่พบชุดโมเดล')
 const p=pack==='fl'?status:status.ref
 const wan=pack==='wan'
 if(!repair&&!wan&&!p?.gpu)throw Error(p?.telaIssue||status.telaIssue||'ตรวจ Tela และ CUDA ก่อนติดตั้ง')
 const root=wan?(process.env.COMFYUI_MODELS||join(homedir(),'ComfyUI','models')):
   process.env.TELA_MODELS||join(homedir(),'.tela','models')
 if(wan&&(!isAbsolute(root)||!(await entry(root))?.isDirectory()))
   throw Error('ไม่พบโฟลเดอร์ ComfyUI/models ในโฮม ให้ตั้ง COMFYUI_MODELS เป็นพาธเต็มของโฟลเดอร์ models แล้วเปิด AIGEN ใหม่')
 const files=[],needed=new Map(),metadata=new Map()
 for(const key of selected){
   const profile=key==='fl'?status:status.ref
   for(const item of packs.get(key)){
     const feature=item[3]
     if(!repair&&!wan&&(feature==='checkpoint'?profile?.formats?.length:
       profile?.[feature]||(feature==='nativeImage'&&
         (profile?.formats?.length||selected.includes('ref')))))continue
     needed.set(item[1]+'/'+item[2],item)
   }
 }
 if(repair)return maintain(root,needed.values(),limit,signal,report,confirmation)
 for(const item of needed.values()){
   if(wan){
     const names=[item[2]]
     if(item[1]==='text_encoders')names.push('umt5_xxl_fp16.safetensors')
     if(await hasWanFile(join(root,item[1]),names,signal))continue
   }
   files.push(await describe(item,root,signal,metadata))
 }
 return transfer(root,files,limit,signal,report)
}
async function transfer(root,files,limit,signal,report){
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

// Inspect known asset names locally. Existence does not establish compatibility.
export async function modelChecklist(tela,comfy,signal){
 const result=[],checked=new Map()
 async function header(path,warnings){
   if(!checked.has(path)){
     signal.throwIfAborted()
     try{checked.set(path,await checkWeights(path))}
     catch(e){checked.set(path,{error:e.code||'HEADER'})}
   }
   const data=checked.get(path)
   if(data.error==='TENSOR_SIZE')warnings.push('ขนาดเทนเซอร์ไม่ตรงกับชนิดข้อมูลหรือมิติ · '+path)
   if(data.unknown?.length)warnings.push('ตรวจได้เฉพาะช่วงข้อมูลสำหรับ '+data.unknown.join(', ')+' · '+path)
   return !data.error
 }
 for(const [pack,entries] of packs){
   const files=[]
   for(const [,dir,name] of entries){
     signal.throwIfAborted()
     const names=[name]
     if(pack==='image'&&dir==='vae')names.push('minimax_h3_image_vae_fp16.safetensors')
     if(pack==='wan'&&dir==='text_encoders')names.push('umt5_xxl_fp16.safetensors')
     if((pack==='fl'||pack==='ref')&&dir==='diffusion_models'){
       const variantsForPack=pack==='fl'?variants:refVariants
       names.push(variantsForPack.int4.file,variantsForPack.nvfp4.file)
     }
     let found='',unreadable=false
     const invalid=[],warnings=[],matches=[]
     try{
       if(pack==='wan'){
         for await(const path of wanFiles(join(comfy,dir),names,signal)){
           if(await header(path,warnings))matches.push(path)
           else invalid.push(path)
         }
         matches.sort()
         if(matches.length)found='ผ่านการตรวจส่วนหัว '+matches.length+' ไฟล์'
         if(matches.length+invalid.length>1)warnings.push('พบหลายไฟล์ในกลุ่มเดียวกัน กดตรวจ ComfyUI เพื่อดูชื่อที่ระบบเลือก')
       }else{
         for(const [root,label] of [[tela,'Tela'],[comfy,'ComfyUI']]){
           if(!(await entry(join(root,dir)))?.isDirectory())continue
           for(const file of names){
             const info=await entry(join(root,dir,file))
             if(info?.isFile()){
               if(await header(join(root,dir,file),warnings))found||=label+' · '+file
               else invalid.push(label+' · '+file)
             }
           }
           if(found)break
         }
       }
     }catch{signal.throwIfAborted();unreadable=true}
     files.push({dir,names,found,unreadable,invalid,warnings,matches})
   }
   result.push({pack,files})
 }
 return result
}
