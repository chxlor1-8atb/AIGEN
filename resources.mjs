import {setTimeout as delay} from 'node:timers/promises'
import {promisify} from 'node:util'
import {join} from 'node:path'
import {statfs,opendir,lstat} from 'node:fs/promises'
import {execFile} from 'node:child_process'
import {cpus,totalmem,freemem} from 'node:os'

// Host-wide samples include other applications. Never substitute zero for unavailable telemetry.
export function monitor(previous={},dir,onLowSpace){
  const stats=structuredClone(previous)
  let current,started=performance.now(),busy=false,closed=false,missing=false
  let checking=false,lastCpu,lastPower,epoch=0
  const live={}
  function cpuUsage(){
    const totals=cpus().reduce((sum,{times})=>{
      sum.idle+=times.idle
      sum.all+=Object.values(times).reduce((a,b)=>a+b,0)
      return sum
    },{idle:0,all:0})
    if(lastCpu&&totals.all>lastCpu.all)
      live.cpu=Math.round(100*(1-(totals.idle-lastCpu.idle)/(totals.all-lastCpu.all)))
    lastCpu=totals
  }
  async function disk(row){
    if(!dir||checking)return
    checking=true
    try{
      const {bavail,bsize}=await statfs(dir)
      if(closed)return
      const free=Math.floor(bavail*bsize/1048576)
      live.disk=free
      row.minFreeMiB=Math.min(row.minFreeMiB??Infinity,free)
      if(free<1024)onLowSpace()
    }catch{}finally{checking=false}
  }
  function sample(){
    const row=current
    void disk(row)
    cpuUsage()
    live.ram=Math.round((totalmem()-freemem())/1048576)
    live.total=Math.round(totalmem()/1048576)
    row.ramMiB=Math.max(row.ramMiB||0,live.ram)
    if(busy||missing||closed)return
    busy=true
    const generation=epoch
    execFile('nvidia-smi',['--query-gpu=memory.used,memory.total,utilization.gpu,temperature.gpu,power.draw','--format=csv,noheader,nounits'],{timeout:2000,windowsHide:true},(err,out)=>{
      busy=false
      if(err?.code==='ENOENT')missing=true
      if(closed||generation!==epoch)return
      const prior=lastPower
      lastPower=undefined
      live.gpu=null
      if(err||out.trim().includes('\n'))return
      const [used,total,load,temp]=out.trim().split(/,\s*/).map(x=>/^\d+$/.test(x)?Number(x):null)
      if(used==null)return
      const watts=Number(out.trim().split(',')[4]?.trim()||NaN)
      live.gpu={used,total,load,temp,watts:Number.isFinite(watts)?watts:null}
      if(temp!=null)row.peakC=Math.max(row.peakC??0,temp)
      if(Number.isFinite(watts)&&watts>=0){
        const at=performance.now()
        row.peakWatts=Math.max(row.peakWatts??0,watts)
        // Integrate adjacent samples only. Never extrapolate across missing
        // telemetry, long sleeps, stage transitions or process restarts.
        if(prior&&at-prior.at<=5000){
          const elapsed=at-prior.at
          row.powerMs=(row.powerMs||0)+elapsed
          row.energyWh=(row.energyWh||0)+(prior.watts+watts)*elapsed/7200000
        }
        lastPower={at,watts}
      }
      row.vramMiB=Math.max(row.vramMiB||0,used)
      row.samples++
    })
  }
  function record(){
    const now=performance.now()
    if(current)current.ms+=Math.round(now-started)
    started=now
  }
  function stage(name){
    if(!name||(current&&current===stats[name]))return
    record()
    epoch++
    lastPower=undefined
    current=stats[name]??={ms:0,samples:0,vramMiB:null}
    sample()
  }
  stage('prepare')
  const timer=setInterval(sample,3000)
  timer.unref()
  return {stage,live:()=>structuredClone(live),snapshot(){record();return structuredClone(stats)},stop(){
    closed=true
    clearInterval(timer)
    return this.snapshot()
  }}
}

// Stream directory entries once per completed render, never during UI polling.
async function retainedBytes(dir){
  let bytes=0
  for await(const entry of await opendir(dir)){
    const path=join(dir,entry.name)
    if(entry.isDirectory())bytes+=await retainedBytes(path)
    else if(entry.isFile())bytes+=(await lstat(path)).size
  }
  return bytes
}

// Snapshot after the native worker exits. Only count actual descriptors on Linux.
export async function endSnapshot(dir,completed=false){
  const row={time:Date.now(),rssMiB:Math.round(process.memoryUsage().rss/1048576),
    ramMiB:Math.round((totalmem()-freemem())/1048576),vramMiB:null,openFiles:null}
  if(completed)row.retainedBytes=await retainedBytes(dir).catch(()=>null)
  const disk=await statfs(dir).catch(()=>null)
  if(disk)row.diskFreeMiB=Math.floor(disk.bavail*disk.bsize/1048576)
  if(process.platform==='linux'){
    const {readdir}=await import('node:fs/promises')
    row.openFiles=await readdir('/proc/self/fd').then(files=>files.length,()=>null)
  }
  row.vramMiB=await new Promise(resolve=>execFile('nvidia-smi',['--query-gpu=memory.used','--format=csv,noheader,nounits'],
    {timeout:2000,windowsHide:true},(err,out)=>resolve(!err&&/^\d+$/.test(out.trim())?Number(out.trim()):null)))
  return row
}

// Read all visible NVIDIA cards. The busiest card need not be device zero.
const query=promisify(execFile)
export async function waitForCooling(limit,signal,progress){
  if(![75,80,85].includes(limit))return
  let cooling=false,misses=0
  for(;;){
    signal.throwIfAborted()
    let readings=[]
    try{
      const {stdout}=await query('nvidia-smi',['--query-gpu=temperature.gpu','--format=csv,noheader,nounits'],
        {windowsHide:true,timeout:3000,signal})
      readings=stdout.trim().split(/\s+/).map(n=>/^\d+$/.test(n)?Number(n):NaN)
    }catch{signal.throwIfAborted()}
    if(!readings.length||readings.some(n=>!Number.isFinite(n))){
      if(++misses>=3)throw Error('อ่านอุณหภูมิ GPU ไม่ได้ ตรวจ nvidia-smi แล้วกดทำต่อ')
      progress('รอข้อมูลอุณหภูมิ GPU · '+misses+' / 3',undefined,'cooldown')
    }else{
      misses=0
      const hottest=Math.max(...readings)
      if(cooling?hottest<=limit-5:hottest<limit)return
      cooling=true
      progress('พักระบายความร้อน · GPU '+hottest+' °C · ทำต่อที่ '+(limit-5)+' °C',undefined,'cooldown')
    }
    await delay(5000,undefined,{signal})
  }
}
