import {statfs} from 'node:fs/promises'
import {execFile} from 'node:child_process'
import {totalmem,freemem} from 'node:os'

// Host-wide samples include other applications. Never substitute zero for unavailable telemetry.
export function monitor(previous={},dir,onLowSpace){
  const stats=structuredClone(previous)
  let current,started=performance.now(),busy=false,closed=false,missing=false
  let checking=false
  async function disk(row){
    if(!dir||checking)return
    checking=true
    try{
      const {bavail,bsize}=await statfs(dir)
      if(closed)return
      const free=Math.floor(bavail*bsize/1048576)
      row.minFreeMiB=Math.min(row.minFreeMiB??Infinity,free)
      if(free<1024)onLowSpace()
    }catch{}finally{checking=false}
  }
  function sample(){
    const row=current
    void disk(row)
    row.ramMiB=Math.max(row.ramMiB||0,Math.round((totalmem()-freemem())/1048576))
    if(busy||missing||closed)return
    busy=true
    execFile('nvidia-smi',['--query-gpu=memory.used','--format=csv,noheader,nounits'],{timeout:2000,windowsHide:true},(err,out)=>{
      busy=false
      if(err?.code==='ENOENT')missing=true
      if(err||closed||current!==row)return
      const values=out.trim().split(/\r?\n/)
      if(values.length!==1||!/^\d+$/.test(values[0]))return
      row.vramMiB=Math.max(row.vramMiB||0,Number(values[0]))
      row.samples++
    })
  }
  function record(){
    const now=performance.now()
    if(current)current.ms+=Math.round(now-started)
    started=now
  }
  function stage(name){
    if(!name||current===stats[name])return
    record()
    current=stats[name]??={ms:0,samples:0,vramMiB:null}
    sample()
  }
  stage('prepare')
  const timer=setInterval(sample,3000)
  timer.unref()
  return {stage,snapshot(){record();return structuredClone(stats)},stop(){
    closed=true
    clearInterval(timer)
    return this.snapshot()
  }}
}
