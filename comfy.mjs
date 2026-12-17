import {selectedComfy} from './model-location.mjs'
import {writeFile} from 'node:fs/promises'
// Only a fixed local ComfyUI workflow is accepted. Never accept graphs or URLs from the UI.
import {randomUUID,randomInt} from 'node:crypto'
import {join} from 'node:path'
import {createWriteStream} from 'node:fs'
import {pipeline} from 'node:stream/promises'
import {setTimeout as wait} from 'node:timers/promises'

import {spawn} from 'node:child_process'
import {managed,portable} from './local-runtime.mjs'

const local=managed?'http://127.0.0.1:8199':'http://127.0.0.1:8188'
let child,starting,idle,users=0
function expire(){
  clearTimeout(idle)
  if(!users&&child)idle=setTimeout(()=>{if(!users)child?.kill()},45000).unref()
}
process.once('exit',()=>child?.kill())
// Never unload an external server or interrupt an active workflow.
export async function releaseWan(){
  const proc=child
  if(!managed||!proc||users||starting)return
  const queue=await call('/queue',AbortSignal.timeout(2000)).catch(()=>null)
  if(queue?.queue_running?.length!==0||queue?.queue_pending?.length!==0||
     users||starting||child!==proc)return
  clearTimeout(idle)
  if(proc.kill()){
    child=null
    await new Promise(resolve=>{
      const timeout=setTimeout(resolve,5000)
      proc.once('close',()=>{clearTimeout(timeout);resolve()})
    })
  }else expire()
}
async function boot(){
  if(!child){
    const extra=[]
    if(selectedComfy){
      // JSON is a YAML subset. Restrict additions to weight directories.
      const config=join(portable,'aigen-paths.yaml')
      await writeFile(config,JSON.stringify({aigen:{base_path:selectedComfy,is_default:true,
        diffusion_models:'diffusion_models',text_encoders:'text_encoders',vae:'vae'}}))
      extra.push('--extra-model-paths-config',config)
    }
    const proc=spawn(join(portable,'python_embeded','python.exe'),[
      '-s','ComfyUI/main.py','--windows-standalone-build','--listen','127.0.0.1','--port','8199',
      '--lowvram','--disable-smart-memory','--cache-none','--disable-auto-launch',...extra
    ],{cwd:portable,windowsHide:true,stdio:'ignore'})
    child=proc
    proc.once('error',()=>{if(child===proc)child=null})
    proc.once('close',()=>{if(child===proc)child=null})
  }
  for(let i=0;i<120;i++){
    if(!child)throw Error('เปิด ComfyUI ที่ติดตั้งพร้อมแอปไม่ได้ ตรวจไดรเวอร์ NVIDIA และพอร์ต 8199')
    try{await call('/system_stats',AbortSignal.timeout(1500));return}catch{}
    await wait(1000)
  }
  throw Error('ComfyUI ยังไม่พร้อม กรุณาลองอีกครั้ง')
}
async function withComfy(fn){
  if(!managed)return fn()
  users++
  clearTimeout(idle)
  try{
    starting??=boot().finally(()=>{starting=null})
    await starting
    return await fn()
  }finally{users--;expire()}
}
const weights=[
 ['UNETLoader','unet_name',['wan2.2_ti2v_5B_fp16.safetensors']],
 ['CLIPLoader','clip_name',['umt5_xxl_fp8_e4m3fn_scaled.safetensors','umt5_xxl_fp16.safetensors']],
 ['VAELoader','vae_name',['wan2.2_vae.safetensors']]
]
async function call(path,signal,body){
 const upload=body instanceof FormData
 const res=await fetch(local+path,{
   signal:AbortSignal.any([signal,AbortSignal.timeout(30000)]),redirect:'error',
   ...(body?{method:'POST',headers:upload?{}:{'Content-Type':'application/json'},body:upload?body:JSON.stringify(body)}:{})
 })
 if(!res.ok)throw Error('ComfyUI HTTP '+res.status+' · '+path.split('/')[1])
 return res.json()
}
function allowedFile(name,names){
 if(typeof name!=='string'||name.length>1024||/[:\x00-\x1f]/.test(name))return false
 const parts=name.split(/[\\/]/)
 return parts.every(p=>p&&p!=='.'&&p!=='..')&&names.includes(parts.at(-1).toLowerCase())
}
export function validWanFiles(files){
 return Array.isArray(files)&&files.length===weights.length&&
   weights.every(([, ,names],i)=>allowedFile(files[i],names))
}
async function inspect(signal,pinned){
 const types=[...weights.map(w=>w[0]),'Wan22ImageToVideoLatent','CreateVideo','SaveVideo','RIFE VFI']
 const info=Object.assign({},...await Promise.all(types.map(t=>call('/object_info/'+encodeURIComponent(t),signal))))
 const missing=types.slice(3,-1).filter(t=>!info[t])
 const options=weights.map(([type,key,names])=>{
   const spec=info[type]?.input?.required?.[key]
   const choices=Array.isArray(spec?.[0])?spec[0]:spec?.[1]?.options||[]
   return [...new Set(names.flatMap(name=>choices.filter(f=>allowedFile(f,[name]))))]
 })
 const files=options.map((choices,i)=>{
   const wanted=pinned?.[i]??choices[0]
   if(wanted&&choices.includes(wanted))return wanted
   missing.push(wanted||weights[i][2][0])
 })
 return {files,options,missing,rife:info['RIFE VFI']?.input?.required,
   dynamic:info.SaveVideo?.input?.required?.format?.[0]==='COMFY_DYNAMICCOMBO_V3'}
}
export async function resolveWanFiles(signal){
 return withComfy(async()=>{
   const {files,missing}=await inspect(signal)
   if(missing.length)throw Error('ComfyUI ยังขาด '+missing.join(', '))
   return files
 })
}
export async function comfyStatus(){
 try{
   const {files,options,missing,rife}=await withComfy(()=>inspect(AbortSignal.timeout(10000)))
   return {missing,rife:!!rife,selected:files.map((name,i)=>({loader:weights[i][0],name:name||null,choices:options[i]}))}
 }catch{return {missing:[managed?'ตรวจ ComfyUI ที่ติดตั้งพร้อมแอปและพอร์ต 8199':'เปิด ComfyUI ในเครื่องที่พอร์ต 8188'],rife:false}}
}
export function renderWan(options){
 options.report({label:'กำลังเตรียม ComfyUI ในเครื่อง'})
 return withComfy(async()=>{
   const {signal,report}=options
   const seed=options.seed??randomInt(2000000000)
   const stats=await call('/system_stats',signal).catch(()=>null)
   const gpu=stats?.devices?.find(d=>d.type==='cuda')
   const mib=1024*1024
   const low=gpu&&(gpu.vram_total<=8192*mib||gpu.vram_free<5120*mib)
   const level=options.compact?2:low?1:0
   try{
     await runWan({...options,seed,level})
   }catch(err){
     if(signal.aborted||err.code!=='GPU_OOM'||level===2)throw err
     options.onPressure?.()
     report({label:'VRAM ไม่พอ · ลดขนาดไทล์และย้ายตัวเข้ารหัสข้อความไป CPU แล้วลองใหม่'})
     await runWan({...options,seed,level:2})
   }
 })
}
async function runWan({dir,plan,text,image,signal,report,seed,level,wanFiles,skip=0}){
 const {width,height,frames,fps,engine}=plan
 const {files:[unet,clip,vae],missing,rife,dynamic}=await inspect(signal,wanFiles)
 if(missing.length)throw Error('ComfyUI ยังขาด '+missing.join(', '))
 const interpolate=engine==='wan-rife'
 if(interpolate&&!rife)throw Error('ติดตั้ง ComfyUI-Frame-Interpolation ใน ComfyUI แล้วเปิดใหม่')
 const tag='AIGEN_'+randomUUID()
 const graph={}
 function node(id,class_type,inputs){
   graph[id]={class_type,inputs}
   return [String(id),0]
 }
 const model=node(1,'UNETLoader',{unet_name:unet,weight_dtype:'default'})
 const encoder=node(2,'CLIPLoader',{clip_name:clip,type:'wan',device:level===2?'cpu':'default'})
 const decoder=node(3,'VAELoader',{vae_name:vae})
 let start_image
 if(image){
   const data=new FormData()
   data.append('image',new Blob([image],{type:'image/png'}),tag+'.png')
   const saved=await call('/upload/image',signal,data)
   if(saved.name!==tag+'.png')throw Error('ComfyUI รับภาพเปิดไม่สำเร็จ')
   start_image=node(4,'LoadImage',{image:saved.name})
 }
 const positive=node(5,'CLIPTextEncode',{clip:encoder,text})
 const negative=node(6,'CLIPTextEncode',{clip:encoder,text:'blurry, static frame, watermark, distorted hands'})
 const latent_image=node(7,'Wan22ImageToVideoLatent',{vae:decoder,width,height,length:plan.sourceFrames,batch_size:1,start_image})
 const shifted=node(8,'ModelSamplingSD3',{model,shift:8})
 const samples=node(9,'KSampler',{model:shifted,positive,negative,latent_image,seed,
   steps:20,cfg:5,sampler_name:'uni_pc',scheduler:'simple',denoise:1})
 let images=node(10,'VAEDecodeTiled',{samples,vae:decoder,tile_size:[256,192,128][level],overlap:[64,48,32][level],temporal_size:[32,16,8][level],temporal_overlap:4})
 if(interpolate){
   const args={frames:images,ckpt_name:'rife49.pth',multiplier:3,clear_cache_after_n_frames:[4,2,1][level],fast_mode:true,ensemble:false,scale_factor:1}
   for(const [key,spec] of Object.entries(rife)){
     if(!(key in args)&&spec[1]?.default!==undefined)args[key]=spec[1].default
   }
   images=node(11,'RIFE VFI',args)
 }
 images=node(12,'ImageFromBatch',{image:images,batch_index:skip,length:frames})
 const video=node(13,'CreateVideo',{images,fps})
 node(14,'SaveVideo',{video,filename_prefix:tag,format:'mp4',...(dynamic?{'format.codec':'auto'}:{codec:'h264'})})
 report({label:'ส่งงาน Wan 2.2 5B เข้า ComfyUI'})
 const {prompt_id:id}=await call('/prompt',signal,{prompt:graph,client_id:tag})
 if(!id)throw Error('ComfyUI ไม่รับงาน')
 try{
   const started=Date.now()
   let file
   while(!file){
     await wait(2000,null,{signal})
     const elapsed=Math.round((Date.now()-started)/1000)
     if(elapsed>14400)throw Error('รอ ComfyUI เกิน 4 ชั่วโมง')
     const job=(await call('/history/'+encodeURIComponent(id),signal))[id]
     if(!job){report({label:'รอผล ComfyUI · '+elapsed+' วินาที'});continue}
     if(job.status?.status_str==='error'){
       const failure=job.status.messages?.find(m=>m[0]==='execution_error')?.[1]
       if(/OutOfMemoryError|CUDA out of memory|CUDA_ERROR_OUT_OF_MEMORY|Allocation on device/i.test(
         String(failure?.exception_type)+' '+String(failure?.exception_message)))
         throw Object.assign(Error('VRAM ไม่พอสำหรับ Wan ลองลดความยาวช็อตหรือปิดงาน GPU อื่น'),{code:'GPU_OOM'})
       throw Error('เรนเดอร์ไม่สำเร็จ ตรวจหน่วยความจำและโหนดใน ComfyUI')
     }
     file=Object.values(job.outputs?.['14']||{}).flat().find(f=>f?.filename?.startsWith(tag)&&f.filename.endsWith('.mp4'))
     if(!file)throw Error('ComfyUI ไม่มีผลลัพธ์ MP4')
   }
   const params=new URLSearchParams({filename:file.filename,subfolder:file.subfolder||'',type:'output'})
   const res=await fetch(local+'/view?'+params,{signal,redirect:'error'})
   if(!res.ok)throw Error('รับ MP4 ไม่สำเร็จ')
   await pipeline(res.body,createWriteStream(join(dir,'video.mp4'),{flags:'wx'}),{signal})
 }catch(err){
   // Never interrupt unrelated workflows on older ComfyUI servers.
   await call('/queue',AbortSignal.timeout(3000),{delete:[id]}).catch(()=>{})
   throw err
 }
}
