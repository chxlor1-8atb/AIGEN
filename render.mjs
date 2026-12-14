import {spawn, execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {writeFile, unlink,rename} from 'node:fs/promises'
import {join} from 'node:path'
import {createInterface} from 'node:readline'

import {tela,variants,modelStatus} from './models.mjs'

const run = promisify(execFile)

export async function capabilities() {
  const [mp4,models] = await Promise.all([
    run('ffmpeg',['-hide_banner','-encoders'],{timeout:5000,windowsHide:true})
      .then(({stdout}) => /\blibx264\b/.test(stdout)).catch(() => false),
    modelStatus()
  ])
  return {mp4,...models}
}

// Wait for close even on cancellation so the next job cannot overlap this process.
export function execute(cmd, args, signal, line) {
  signal.throwIfAborted()
  return new Promise((resolve,reject) => {
    const child = spawn(cmd,args,{windowsHide:true,stdio:['ignore','pipe','pipe']})
    const stop = () => child.kill('SIGKILL')
    signal.addEventListener('abort',stop,{once:true})
    let failure
    child.once('error', err => { failure = err })
    for (const stream of [child.stdout,child.stderr]) {
      createInterface({input:stream}).on('line',line)
    }
    child.once('close',code => {
      signal.removeEventListener('abort',stop)
      if (signal.aborted) reject(signal.reason)
      else if (failure || code !== 0) reject(failure || Error('Render exited with '+code))
      else resolve()
    })
  })
}

export function telaArguments(dir,plan,image,budget,format='int8',board=false) {
  const {width,height,frames,span,overlap} = plan
  return [
    'render','--checkpoint',variants[format].file,'--quant','dit='+variants[format].dit,'--quant','text=int8',
    '--lora','none','--sampler','euler','--cfg','1.0','--shift','6/3','--steps','30',
    '--size',width+'x'+height,'--frames',String(frames),'--audio','none','--crf','14',
    '--window-frames',String(span),'--window-overlap',String(overlap),'--window-blend','pin',
    ...(budget === 'auto' ? [] : ['--vram-budget',budget]),
    ...(image ? ['--first-frame',join(dir,'source.png')] : []),
    '--preview','off',...(board ? ['--shots','@'+join(dir,'shots.json')] : ['--prompt','@'+join(dir,'prompt.txt')]),'-o',join(dir,'video.mp4')
  ]
}

export async function renderTela({dir,plan,signal,report,image,text,budget,format,board}) {
  if (board) {
    const shots = board.prompts.map((prompt,i)=>({
      prompt,frames:board.schedule.shots[i].frames,seed:board.seed+i,chain:i>0
    }))
    await writeFile(join(dir,'shots.json'),JSON.stringify({shots}))
  } else await writeFile(join(dir,'prompt.txt'),text)
  report({label:'กำลังโหลด MiniMax-H3'})
  let shot=0
  const total=board ? board.prompts.length : 1
  await execute(tela,telaArguments(dir,plan,image,budget,format,!!board),signal,line => {
    const finished = /^shot i=(\d+)\//.exec(line)
    if (board && finished) {
      shot=Number(finished[1])
      report({label:'สร้างฉากแล้ว '+shot+' / '+total,fraction:shot/total})
      return
    }
    const match = /phase=seq window=(\d+)\/(\d+) step=(\d+)\/(\d+)/.exec(line)
    if (!match) return
    const [,index,count,step,steps] = match.map(Number)
    const prefix = board ? 'ฉาก '+(shot+1)+' / '+total+' · ' : ''
    report({index:index-1,label:prefix+'ช่วง '+index+' / '+count+' · ขั้น '+step+' / '+steps,
            fraction:(shot+(index-1+step/steps)/count)/total})
  })
  if (board?.schedule.trim) {
    report({label:'กำลังตัดเฟรมส่วนเกินให้ตรงเวลา',fraction:1})
    await finishDuration(dir,board.schedule.target,signal)
  }
}

export async function finishDuration(dir,frames,signal){
  const result=join(dir,'video.mp4')
  const raw=join(dir,'untrimmed.mp4')
  await rename(result,raw)
  await execute('ffmpeg',['-nostdin','-loglevel','error','-threads','2','-i',raw,
    '-an','-frames:v',String(frames),'-vf','settb=1/24,setpts=N','-r','24',
    '-c:v','libx264','-preset','veryfast','-crf','14','-pix_fmt','yuv420p','-threads','2',
    '-movflags','+faststart',result],signal,()=>{})
  await unlink(raw)
}

// Sample a continuous camera path at subpixel positions. Using absolute frame
// numbers avoids a jump or repeated acceleration when a new encoder starts.
function zoomFilter(start,n,total) {
  const margin = '0.04*(1-cos(PI*(on+'+start+')/'+(total-1)+'))'
  const x = 'W*'+margin, y = 'H*'+margin
  return 'format=yuv444p,loop=loop='+(n-1)+':size=1:start=0,setpts=N,'+
    'perspective=eval=frame:interpolation=cubic:x0='+x+':y0='+y+':x1=W-'+x+':y1='+y+
    ':x2='+x+':y2=H-'+y+':x3=W-'+x+':y3=H-'+y+',format=yuv420p'
}

export async function renderZoom({dir,plan,signal,report}) {
  const {frames,fps,span,count} = plan
  const base = ['-nostdin','-hide_banner','-loglevel','error']
  const files = []
  for (let start=0; start<frames; start+=span) {
    const name = 'part-'+files.length+'.mp4'
    const label = 'ช่วง '+(files.length+1)+' / '+count
    const n = Math.min(span,frames-start)
    report({index:files.length,label,fraction:start/frames})
    await execute('ffmpeg',[
      ...base,'-filter_threads','2','-threads','1','-framerate',String(fps),
      '-f','image2','-pattern_type','none','-c:v','png','-i',join(dir,'source.png'),
      '-vf',zoomFilter(start,n,frames),'-frames:v',String(n),'-r',String(fps),
      '-threads','2','-c:v','libx264','-preset','veryfast','-crf','15',
      '-x264-params','rc-lookahead=5','-progress','pipe:1',join(dir,name)
    ],signal,line => {
      if (line.startsWith('frame=')) report({index:files.length,label,fraction:(start+Number(line.slice(6)))/frames})
    })
    files.push(name)
  }
  report({label:'กำลังรวมเป็นไฟล์เดียว',fraction:1})
  await writeFile(join(dir,'clips.txt'),files.map(f => 'file '+f+'\n').join(''))
  await execute('ffmpeg',[...base,'-f','concat','-safe','1','-i',join(dir,'clips.txt'),
    '-c','copy','-movflags','+faststart',join(dir,'video.mp4')],signal,()=>{})
  for (const name of files) await unlink(join(dir,name))
}
