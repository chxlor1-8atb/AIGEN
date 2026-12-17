import {spawn} from 'node:child_process'
import {stat,statfs} from 'node:fs/promises'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const runtime=join(root,'runtime')
const packages=new Map([
  ['tela',['tela-0.5.22/bin/tela.exe']],
  ['ffmpeg',['ffmpeg/bin/ffmpeg.exe','ffmpeg/bin/ffprobe.exe']],
  ['ollama',[join(process.env.LOCALAPPDATA||root,'Programs','Ollama','ollama.exe')]],
  ['comfy',['comfy/ComfyUI/main.py','comfy/python_embeded/python.exe']],
  ...['image','voice','sync','scale'].map(id=>[id,[id+'/settings.json',id+'/env/Scripts/python.exe']])
])
let running=false,changed=false
const results=new Map()
const listeners=new Set()
function notify(id,state){
  if(id)results.set(id,state)
  for(const res of listeners)res.write('data: '+JSON.stringify({id,state,running,changed})+'\n\n')
}
export function watch(res){
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'})
  listeners.add(res)
  res.once('close',()=>listeners.delete(res))
  res.write('data: '+JSON.stringify({items:Object.fromEntries(results),running,changed})+'\n\n')
}
async function installed(id){
  for(const file of packages.get(id)){
    const info=await stat(id==='ollama'?file:join(runtime,file)).catch(()=>null)
    if(!info?.isFile()||!info.size)return false
  }
  return true
}
export async function inventory(){
  const items={}
  for(const id of packages.keys()){
    const state=results.get(id)
    items[id]=state||{status:await installed(id)?'installed':'available'}
  }
  const disk=await statfs(runtime)
  return {items,running,changed,free:Math.floor(disk.bavail*disk.bsize/1024**3)}
}
function execute(id){
  const args=id==='tela'?['install-tela.mjs']:['install-extras.mjs',id]
  return new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,args,{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe']})
    let reason='ติดตั้งไม่สำเร็จ ตรวจพื้นที่ อินเทอร์เน็ต และไฟล์เดิม'
    const lines=createInterface({input:child.stdout})
    lines.on('line',line=>{
      const m=/^([\w.-]+) (\d{1,3})%$/.exec(line)
      if(m)notify(id,{status:'running',file:m[1],percent:Number(m[2])})
      else if(line.startsWith('Installing '))notify(id,{status:'running',step:'กำลังเตรียม Python และโมเดล'})
    })
    child.stderr.on('data',data=>{
      const text=data.toString()
      if(/disk space|ENOSPC/i.test(text))reason='พื้นที่ว่างไม่พอ'
      else if(/SHA-?256|unexpected size/i.test(text))reason='ไฟล์ดาวน์โหลดไม่ตรงกับข้อมูลยืนยัน'
      else if(/HTTP \d{3}/.test(text))reason='ดาวน์โหลดไม่ได้ · '+text.match(/HTTP \d{3}/)[0]
      else if(/EACCES|EPERM/.test(text))reason='ตรวจสิทธิ์เขียนโฟลเดอร์โปรแกรม'
    })
    child.once('error',()=>reject(Error('เปิดตัวติดตั้งไม่ได้')))
    child.once('close',code=>code===0?resolve():reject(Error(reason)))
  })
}
export function start(ids,release){
  if(running||!ids.length||ids.length>packages.size||new Set(ids).size!==ids.length||ids.some(id=>!packages.has(id)))return false
  running=true
  for(const id of ids)notify(id,{status:'queued'})
  async function install(){
    for(const id of ids){
      try{
        if(!await installed(id)){
          notify(id,{status:'running'})
          await execute(id)
          if(!await installed(id)&&id!=='ollama')throw Error('ไม่พบไฟล์หลังติดตั้ง ตรวจโฟลเดอร์ runtime')
          changed=true
        }
        notify(id,{status:'installed'})
      }catch(error){notify(id,{status:'failed',reason:error.message})}
    }
  }
  void install().finally(()=>{running=false;release();notify()})
  return true
}
