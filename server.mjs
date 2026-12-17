import './src/local-runtime.mjs'
import {installedBuild,cleanupUpdates,updateRequest,restarting} from './src/update.mjs'
import {singleWindow,desktopRequest,reopen,startDesktop} from './src/desktop.mjs'
const desktop=process.argv.includes('--desktop')
import {execFile} from 'node:child_process'
import {totalmem,arch} from 'node:os'
import {comfyStatus} from './src/comfy.mjs'
import {componentStatus,pipelineStatus,voiceAvailability} from './src/pipeline.mjs'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {installAddons,busy,engines,videoRequest,closeVideoFiles,safeToRestart} from './src/video-api.mjs'
import {writer} from './src/writer.mjs'
const types=new Map([['/jobs.js','text/javascript'],['/storage.js','text/javascript'],['/h3.html','text/html'],['/h3.js','text/javascript'],['/series.html','text/html'],['/series.css','text/css'],['/series.js','text/javascript'],
  ['/story.js','text/javascript'],['/shot-timing.js','text/javascript'],['/models.js','text/javascript'],['/plan.js','text/javascript'],['/video.js','text/javascript'],['/index.html','text/html'],['/studio.css','text/css'],['/studio.js','text/javascript'],['/art.js','text/javascript']])
types.set('/shot-strip.js','text/javascript')
types.set('/manuscript.js','text/javascript')
types.set('/continuity.js','text/javascript')
types.set('/workspace.css','text/css')
types.set('/library.html','text/html')
types.set('/library.js','text/javascript')
types.set('/errors.js','text/javascript')
types.set('/screening.js','text/javascript')
types.set('/credits.html','text/html')
const machine=new Promise(resolve=>execFile('nvidia-smi',['--query-gpu=driver_version','--format=csv,noheader'],{timeout:4000,windowsHide:true},(err,out)=>{
  const driver=out?.split('\n')[0].trim()
  resolve({driver:!err&&/^[0-9.]+$/.test(driver)?driver:null,ram:Math.round(totalmem()/1073741824),arch:arch()})
}))
const key=process.env.OPENAI_API_KEY
const licenses=new Set(['Lucide.txt','Tela-BUSL-1.1.txt','Tela-Studio-MIT.txt','THIRD_PARTY_NOTICES.txt','Apache-2.0.txt','LGPL-2.1.txt'].map(file=>'/LICENSES/'+file))
const build=desktop?await installedBuild():0
if(build)await cleanupUpdates(build)
let requests=0
const packaged=desktop&&process.platform==='win32'&&!!await readFile(new URL('./runtime/build.txt',import.meta.url),'utf8').catch(()=>null)
types.set('/addons.js','text/javascript')
types.set('/update.js','text/javascript')
export const server=createServer(async(req,res)=>{
 const send=(code,type,data)=>{res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store'});res.end(data)}
 const path=req.url==='/'?'/series.html':req.url
 try{
  if(restarting)return send(503,'text/plain','Restarting')
  if(desktop&&desktopRequest(req,res))return
  if(packaged&&path==='/api/addons'){
    if(req.headers['sec-fetch-site']!=='same-origin')return send(403,'text/plain','Forbidden')
    const addons=await import('./src/addons.mjs')
    if(req.method==='GET'&&req.headers.accept==='text/event-stream')return addons.watch(res)
    if(req.method==='POST'){
      if(req.headers.origin!=='http://127.0.0.1:3000'||!req.headers['x-aigen-install'])return send(403,'text/plain','Forbidden')
      if(restarting||!installAddons(addons.start,req.headers['x-aigen-install'].split(',')))return send(409,'text/plain','Busy')
    }else if(req.method!=='GET')return send(405,'text/plain','Method')
    return send(200,'application/json',JSON.stringify(await addons.inventory()))
  }
  if(desktop&&path.startsWith('/api/update/')){
    await updateRequest(req,res,build,()=>singleWindow()&&safeToRestart()&&!requests)
    if(restarting)setTimeout(shutdown,1800).unref()
    return
  }
  if(path.startsWith('/api/')){
    requests++
    res.once('close',()=>{requests--})
  }
  if(desktop&&types.get(path)==='text/html'){
    const html=await readFile(new URL('./public'+path,import.meta.url),'utf8')
    return send(200,'text/html; charset=utf-8',html+'<script>window.desktopSession=new EventSource("/api/desktop/window");window.packaged='+packaged+';window.installedBuild='+build+'</script><script type="module" src="/update.js"></script>')
  }
  if(licenses.has(path))return send(200,'text/plain; charset=utf-8',await readFile(new URL('.'+path,import.meta.url)))
  if(types.has(path))return send(200,types.get(path)+'; charset=utf-8',await readFile(new URL('./public'+path,import.meta.url)))
  if(path==='/api/comfy'&&req.headers['sec-fetch-site']==='same-origin')return send(200,'application/json',JSON.stringify(await comfyStatus()))
  if(path==='/api/series-assets')return send(200,'application/json',JSON.stringify({groups:await componentStatus(),voices:await voiceAvailability()}))
  if(path==='/api/components')return send(200,'application/json',JSON.stringify(await componentStatus()))
  if(path==='/api/status')return send(200,'application/json',JSON.stringify({enabled:!!key,writer:!!writer,machine:await machine,pipeline:await pipelineStatus(),...await engines}))
  if(['/api/image-models','/api/writer-models','/api/convert','/api/convert-ref','/api/h3-prompt','/api/draft','/api/release-writer','/api/video','/api/jobs'].includes(path)||path.startsWith('/api/jobs/')||path.startsWith('/api/video/')||path.startsWith('/api/source/'))return await videoRequest(req,res)
  if(path!=='/api/image'||!key)return send(404,'text/plain','Unavailable')
  if(req.method!=='POST'||req.headers['content-type']!=='application/json'||req.headers['sec-fetch-site']!=='same-origin')return send(403,'text/plain','Forbidden')
  let body=''
  req.setEncoding('utf8')
  for await(const part of req){
   body+=part
   if(body.length>12000)return send(413,'text/plain','Too large')
  }
  const {text,ratio}=JSON.parse(body)
  if(typeof text!=='string'||!text.trim()||text.length>1500||![0,1,2].includes(ratio))return send(400,'text/plain','Invalid input')
  const response=await fetch('https://api.openai.com/v1/images/generations',{
   method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
   body:JSON.stringify({model:'gpt-image-1',prompt:text,size:['1536x1024','1024x1024','1024x1536'][ratio],quality:'medium'}),
   signal:AbortSignal.timeout(180000)
  })
  if(!response.ok)return send(response.status,'text/plain','Generation failed')
  send(200,'image/png',Buffer.from((await response.json()).data[0].b64_json,'base64'))
 }catch{send(502,'text/plain','Request failed')}
})
server.once('error',err=>{
  if(desktop&&err.code==='EADDRINUSE')return reopen()
  console.error(err.code==='EADDRINUSE'?'Port 3000 is in use. If AIGEN is already running, open http://127.0.0.1:3000/':err.message)
  process.exitCode=1
})
if(desktop)server.once('listening',()=>startDesktop(server,()=>busy,closeVideoFiles))
server.listen(3000,'127.0.0.1')

function shutdown(){
  server.close(closeVideoFiles)
  server.closeAllConnections()
}
process.once('SIGINT',shutdown)
process.once('SIGTERM',shutdown)
