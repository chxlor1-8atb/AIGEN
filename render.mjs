import {spawn, execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {writeFile, unlink} from 'node:fs/promises'
import {join} from 'node:path'
import {createInterface} from 'node:readline'

const run = promisify(execFile)
const tela = process.env.TELA_BIN || 'tela'
const checkpoint = 'minimax_h3_fl2va_pruned_int8_convrot.safetensors'

async function checkTela() {
  try {
    const {stdout} = await run(tela, ['doctor','--json'], {timeout:20000, windowsHide:true})
    const {gpu, media, models} = JSON.parse(stdout)
    if (!gpu.ok || !media.ffmpeg) return 'ตรวจสอบ CUDA และ FFmpeg ด้วย tela doctor'
    if (!models.checkpoints.some(c => c.name === checkpoint) ||
        !models.text_encoders.includes('qwen3vl_32b_minimax_h3_int8_convrot.safetensors') ||
        !models.vaes.includes('minimax_h3_video_vae_int8_convrot.safetensors')) {
      return 'ต้องติดตั้งชุดโมเดล MiniMax-H3 FL2VA INT8 ตาม README'
    }
    return ''
  } catch (err) {
    return err.code === 'ENOENT' ? 'ต้องติดตั้ง Tela และใช้ GPU NVIDIA' : 'ตรวจสอบการติดตั้งด้วย tela doctor'
  }
}

export async function capabilities() {
  const [mp4,telaIssue] = await Promise.all([
    run('ffmpeg',['-hide_banner','-encoders'],{timeout:5000,windowsHide:true})
      .then(({stdout}) => /\blibx264\b/.test(stdout)).catch(() => false),
    checkTela()
  ])
  return {mp4,telaIssue}
}

// Wait for close even on cancellation so the next job cannot overlap this process.
function execute(cmd, args, signal, line) {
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

export function telaArguments(dir,plan,image,budget) {
  const {width,height,frames,span,overlap} = plan
  return [
    'render','--checkpoint',checkpoint,'--quant','dit=int8','--quant','text=int8',
    '--lora','none','--sampler','euler','--cfg','1.0','--shift','6/3','--steps','30',
    '--size',width+'x'+height,'--frames',String(frames),'--audio','none','--crf','14',
    '--window-frames',String(span),'--window-overlap',String(overlap),'--window-blend','pin',
    ...(budget === 'auto' ? [] : ['--vram-budget',budget]),
    ...(image ? ['--first-frame',join(dir,'source.png')] : []),
    '--preview','off','--prompt','@'+join(dir,'prompt.txt'),'-o',join(dir,'video.mp4')
  ]
}

export async function renderTela({dir,plan,signal,report,image,text,budget}) {
  await writeFile(join(dir,'prompt.txt'),text)
  report({label:'กำลังโหลด MiniMax-H3'})
  await execute(tela,telaArguments(dir,plan,image,budget),signal,line => {
    // Tela emits one-based sequential window_step events when using pin.
    const match = /phase=seq window=(\d+)\/(\d+) step=(\d+)\/(\d+)/.exec(line)
    if (!match) return
    const [,index,count,step,steps] = match.map(Number)
    report({index:index-1,label:'ช่วง '+index+' / '+count+' · ขั้น '+step+' / '+steps,
            fraction:(index-1+step/steps)/count})
  })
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
