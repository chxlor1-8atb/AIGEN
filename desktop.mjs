import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {existsSync} from 'node:fs'

const url='http://127.0.0.1:3000/'
const identity='AIGEN Studio desktop v1'
const windows=new Set()
let deadline=0
export const singleWindow=()=>windows.size===1

export function desktopRequest(req,res){
  if(req.url==='/api/desktop'){
    res.end(identity)
    return true
  }
  if(req.url!=='/api/desktop/window')return false
  if(req.method!=='GET'||req.headers['sec-fetch-site']!=='same-origin'||req.headers.accept!=='text/event-stream'){
    res.writeHead(403).end()
    return true
  }
  // The browser closes the stream on navigation or window close.
  windows.add(res)
  res.on('close',()=>{
    windows.delete(res)
    deadline=Date.now()+15000
  })
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'})
  res.write('data: ready\n\n')
  return true
}

async function openWindow(){
  const native=join(process.cwd(),'runtime','AigenWindow.exe')
  if(!process.argv.includes('--browser')&&existsSync(native)){
    const launched=await new Promise(resolve=>{
      const child=spawn(native,[],{stdio:'ignore',detached:true})
      child.once('error',()=>resolve(false))
      child.once('spawn',()=>{
        child.once('exit',code=>{if(code===20)void openBrowser()})
        resolve(true)
      })
    })
    if(launched)return true
  }
  return openBrowser()
}

async function openBrowser(){
  for(const browser of ['Microsoft/Edge/Application/msedge.exe','Google/Chrome/Application/chrome.exe']){
    for(const root of [process.env['ProgramFiles(x86)'],process.env.ProgramFiles,process.env.LOCALAPPDATA]){
      if(!root)continue
      const file=join(root,browser)
      if(!existsSync(file))continue
      const opened=await new Promise(resolve=>{
        const child=spawn(file,['--no-first-run','--no-default-browser-check','--app='+url],{detached:true,stdio:'ignore'})
        child.once('error',()=>resolve(false))
        child.once('spawn',()=>{child.unref();resolve(true)})
      })
      if(opened)return true
    }
  }
  process.exitCode=2
  return false
}

export async function reopen(){
  try{
    const response=await fetch(url+'api/desktop',{redirect:'error',signal:AbortSignal.timeout(2500)})
    if(response.ok&&await response.text()===identity)return openWindow()
  }catch{}
  process.exitCode=3
}

export async function startDesktop(server,isBusy,cleanup){
  if(!await openWindow())return server.close(cleanup)
  deadline=Date.now()+90000
  const timer=setInterval(()=>{
    if(isBusy())deadline=Date.now()+15000
    if(windows.size||Date.now()<deadline)return
    clearInterval(timer)
    server.close(cleanup)
  },2000)
  timer.unref()
}
