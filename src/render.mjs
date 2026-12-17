import {freemem} from 'node:os'
import {spawn, execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {writeFile, unlink, rename} from 'node:fs/promises'
import {join} from 'node:path'
import {createInterface} from 'node:readline'

import {variants,refVariants,modelStatus} from './models.mjs'
import {telaCommand} from './tela-engine.mjs'
import {episodeSize} from '../public/plan.js'

const run = promisify(execFile)

export async function capabilities() {
  const [encoders,models,filters,probe] = await Promise.all([
    run('ffmpeg',['-hide_banner','-encoders'],{timeout:5000,windowsHide:true})
      .then(({stdout}) => stdout).catch(() => ''),
    modelStatus(),
    run('ffmpeg',['-hide_banner','-filters'],{timeout:5000,windowsHide:true})
      .then(({stdout})=>stdout).catch(()=>''),
    run('ffprobe',['-version'],{timeout:5000,windowsHide:true}).then(()=>true).catch(()=>false)
  ])
  // Match filter names, not descriptions such as "Force constant framerate".
  const names = new Set(filters.split('\n').map(row=>row.trim().split(/\s+/)[1]))
  const mp4=/\blibx264\b/.test(encoders)
  const audioExport=/\baac\b/.test(encoders) && ['apad','atrim','asetpts'].every(name=>names.has(name))
  const available = mp4 && probe && ['tpad','trim','setpts','settb'].every(name=>names.has(name))
  const smoothModes = []
  if (available && names.has('framerate')) smoothModes.push('light')
  if (available && names.has('minterpolate')) smoothModes.push('motion')
  const upscale=available && names.has('scale') && names.has('setsar')
  const clarity=available && names.has('cas')
  const deflicker=available&&names.has('deflicker')
  const denoise=available&&names.has('hqdn3d')
  const normalize=audioExport&&names.has('loudnorm')&&names.has('aresample')
  const musicMix=normalize&&['amix','afade','volume','alimiter'].every(name=>names.has(name))
  return {mp4,audioExport,normalize,musicMix,smoothModes,upscale,clarity,deflicker,denoise,...models}
}

// Wait for close even on cancellation so the next job cannot overlap this process.
export function execute(cmd, args, signal, line) {
  signal.throwIfAborted()
  return new Promise((resolve,reject) => {
    const child = spawn(cmd,args,{windowsHide:true,stdio:['ignore','pipe','pipe']})
    const stop = () => child.kill('SIGKILL')
    signal.addEventListener('abort',stop,{once:true})
    let failure,oom=false
    child.once('error', err => { failure = err })
    for (const stream of [child.stdout,child.stderr]) {
      createInterface({input:stream}).on('line',text=>{
        if(/cuda(?: error)?.{0,60}out of memory|cudaErrorMemoryAllocation|CUDA_ERROR_OUT_OF_MEMORY|VRAM budget exceeded/i.test(text))oom=true
        line(text)
      })
    }
    child.once('close',code => {
      signal.removeEventListener('abort',stop)
      if (signal.aborted) reject(signal.reason)
      else if(code!==0 && oom)reject(Object.assign(Error('VRAM ไม่พอ'),{code:'GPU_OOM'}))
      else if (failure || code !== 0) reject(failure || Error('Render exited with '+code))
      else resolve()
    })
  })
}

export function telaArguments(dir,plan,image,budget,format='int8',board=false,audio=false,files=variants) {
  const {width,height,frames,span,overlap} = plan
  return [
    'render','--checkpoint',files[format].file,'--quant','dit='+files[format].dit,'--quant','text=int8',
    '--lora','none','--sampler','euler','--cfg','1.0','--shift','6/3','--steps','30',
    '--size',width+'x'+height,'--frames',String(frames),'--audio',audio?'generate':'none','--crf','14',
    '--window-frames',String(span),'--window-overlap',String(overlap),'--window-blend','pin',
    ...(budget === 'auto' ? [] : ['--vram-budget',budget]),
    ...(plan.ram && plan.ram!=='auto'?['--ram-budget',plan.ram]:[]),
    ...(image ? ['--first-frame',join(dir,'source.png')] : []),
    '--preview','off',...(board ? ['--shots','@'+join(dir,'shots.json')] : ['--prompt','@'+join(dir,'prompt.txt')]),'-o',join(dir,'video.mp4')
  ]
}

export async function renderTela({dir,plan,compactAttention=false,signal,report,image,text,budget,format,board,lastFrame=false}) {
  const identity=board?.generator==='identity'
  if(identity){
    const guide='Preserve the face, hairstyle and costume of the main character in <Picture 1>. '
    const support=board.support?'Use <Picture 2> for the supporting character only. Keep the two identities distinct. ':''
    const continuity=image?'Continue the scene and action from <Picture '+(board.support?3:2)+'>. ':''
    await writeFile(join(dir,'prompt.txt'),guide+support+continuity+board.prompts[0])
    plan={...plan,frames:board.schedule.shots[0].frames}
  }else if (board) {
    const shots = board.prompts.map((prompt,i)=>({
      prompt,frames:board.schedule.shots[i].frames,seed:board.shotSeeds?.[i]??board.seed+i,chain:i>0
    }))
    await writeFile(join(dir,'shots.json'),JSON.stringify({shots}))
  } else await writeFile(join(dir,'prompt.txt'),text)
  report({label:'กำลังโหลด MiniMax-H3'})
  let shot=0
  const total=board ? board.prompts.length : 1
  // Keep progress monotonic while reserving a separate stage for post-processing.
  const share=board ? 0.85 : 1
  const renderProgress = fraction=>({fraction:share*fraction,renderFraction:fraction})
  const args=telaArguments(dir,plan,image&&!identity,budget,format,!!board&&!identity,board?.picture?.audio,identity?refVariants:variants)
  if(identity){
    args.push('--seed',String(board.shotSeeds?.[0]??board.seed),'--ref',join(dir,'identity.png'))
    if(board.support)args.push('--ref',join(dir,'support.jpg'))
    if(image)args.push('--ref',join(dir,'source.png'))
  }
  if(compactAttention)args.push('--qkv-chunk','2048')
  if(lastFrame)args.push('--last-frame',join(dir,'end.png'))
  await execute(telaCommand(),args,signal,line => {
    if(/\bprompt_cache=hit\b/.test(line))report({promptHit:true,label:'ใช้แคชพรอมต์ของ Tela'})
    const finished = /^shot i=(\d+)\//.exec(line)
    if (board && finished) {
      shot=Number(finished[1])
      report({label:'สร้างฉากแล้ว '+shot+' / '+total,...renderProgress(shot/total)})
      return
    }
    const match = /phase=seq window=(\d+)\/(\d+) step=(\d+)\/(\d+)/.exec(line)
    if (!match) return
    const [,index,count,step,steps] = match.map(Number)
    const prefix = board ? 'ฉาก '+(shot+1)+' / '+total+' · ' : ''
    report({index:index-1,label:prefix+'ช่วง '+index+' / '+count+' · ขั้น '+step+' / '+steps,
            ...renderProgress((shot+(index-1+step/steps)/count)/total)})
  })
}

const interpolation = {
  light:'framerate=flags=scd',
  motion:'minterpolate=mi_mode=mci:mc_mode=obmc:me_mode=bilat:me=ds:mb_size=16:search_param=8:scd=fdiff'
}

async function mediaInfo(path,signal) {
  const {stdout}=await run('ffprobe',['-v','error','-show_entries',
    'stream=codec_type,width,height,nb_frames,avg_frame_rate,duration,start_time','-of','json',path],
    {signal,timeout:30000,windowsHide:true})
  const {streams}=JSON.parse(stdout)
  return {video:streams.find(s=>s.codec_type==='video'),audio:streams.find(s=>s.codec_type==='audio')}
}

function checkAudio(audio,seconds,output=false) {
  if (!audio || !(Math.abs(Number(audio.start_time))<0.045) ||
      !(Number(audio.duration)>=seconds-0.045) || (output && Number(audio.duration)>seconds+0.045))
    throw Error('Missing or mistimed audio')
}

export async function checkSource(result,target,seconds,audio,signal) {
  const {video:source,audio:sourceAudio}=await mediaInfo(result,signal)
  if (!(Number(source?.nb_frames)>=target)) throw Error('Incomplete source episode')
  const [rate,scale]=source.avg_frame_rate.split('/').map(Number)
  if (rate/scale!==24 || !(Math.abs(Number(source.start_time))<1/48))
    throw Error('Expected source at 24 fps starting at zero')
  if (audio) checkAudio(sourceAudio,seconds)
  return source
}

export async function finishEpisode(dir,schedule,smoothing,signal,progress=()=>{},picture,onValidated,playlist=false){
  const {target,outputFrames,outputFps,seconds}=schedule
  if (!Object.hasOwn(interpolation,smoothing)) throw Error('Unsupported interpolation mode')
  const result=join(dir,'video.mp4')
  const voiceTrack=picture?.voiceTrack===true
  const raw=join(dir,voiceTrack?'scaled.mp4':playlist?'shots.ffconcat':'source-24.mp4')
  const audio=!!picture?.audio
  // Queued clips have each passed checkSource before being committed.
  const source=playlist?episodeSize(picture.ratio,'native'):await checkSource(voiceTrack?raw:result,target,seconds,audio&&!voiceTrack,signal)
  const size=picture ? episodeSize(picture.ratio,picture.resolution) : source
  const resize=!!picture&&source.width!==size.width
  if (source.width*size.height!==source.height*size.width) throw Error('Unexpected source aspect ratio')
  if (!resize && source.width!==size.width) throw Error('Unexpected native episode size')
  if(!playlist&&!voiceTrack)await rename(result,raw)
  progress(0)
  // Both interpolators need future frames. Pad only the end of the trimmed input,
  // then stop exactly at the requested frame count. No second encode for trimming.
  // Sharpen only the luma of source frames. Keep motion analysis at native
  // resolution so its frame buffers do not grow with the requested output.
  const filters=['trim=end_frame='+target,'settb=1/24','setpts=N']
  // Stabilize at source cadence, before sharpening or synthesizing more frames.
  if(picture?.deflicker)filters.push('deflicker=size=3:mode=median')
  if(picture?.denoise)filters.push('hqdn3d=0.25:0.25:2:1.5')
  if (picture?.clarity) filters.push('cas=strength=0.2:planes=1')
  filters.push('tpad=stop_mode=clone:stop=3',interpolation[smoothing]+':fps='+outputFps)
  // Drop the padded tail before allocating enlarged frames.
  filters.push('trim=end_frame='+outputFrames)
  if (resize) filters.push('scale='+size.width+':'+size.height+':flags=lanczos:param0=2','setsar=1')
  // Avoid -frames:v ending the mux before the last AAC packet.
  const music=voiceTrack&&[-30,-24,-18].includes(picture?.musicLevel)
  const filtersAudio=[
    ...(playlist?['aresample=async=1:first_pts=0']:[]),
    ...(picture?.normalize?['loudnorm=I=-16:LRA=11:TP=-1.5','aresample=48000']:[]),
    'atrim=duration='+seconds,'asetpts=PTS-STARTPTS','apad=pad_dur=0.05'
  ].join(',')
  const mix=music?'[2:a:0]volume='+picture.musicLevel+'dB,atrim=duration='+seconds+
    ',asetpts=PTS-STARTPTS,afade=t=out:st='+(seconds-1)+':d=1[bg];'+
    '[1:a:0][bg]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95:level=0:latency=1,'+filtersAudio+'[mix]':''
  const mapping=music?['-filter_complex_threads','1','-filter_complex',mix,'-map','[mix]']:
    ['-map',voiceTrack?'1:a:0':'0:a:0','-af',filtersAudio]
  const timing=audio?[...mapping,'-c:a','aac','-b:a','160k','-t',String(seconds)]:['-an','-frames:v',String(outputFrames)]
  // Bound decoder and encoder frame queues when host memory is tight.
  // The five-stage pipeline can supply a full-size upscaled input directly.
  const tight=freemem()<4*1024**3
  const threads=tight?'1':'2'
  const buffering=resize||tight||size.width*size.height>=1920*1080 ? 'rc-lookahead=2:sync-lookahead=0:bframes=2:ref=1' : 'rc-lookahead=5'
  await execute('ffmpeg',['-nostdin','-loglevel','error','-filter_threads','1','-threads',threads,
    ...(playlist?['-f','concat','-safe','1']:[]),'-i',raw,
    ...(voiceTrack?['-i',join(dir,'voice.wav')]:[]),
    ...(music?['-stream_loop','-1','-f','mp3','-i',join(dir,'music.mp3')]:[]),
    '-map','0:v:0',...timing,'-vf',filters.join(','),'-fps_mode','passthrough',
    '-c:v','libx264','-preset','veryfast','-crf','16','-pix_fmt','yuv420p','-threads',threads,
    '-x264-params',buffering,'-movflags','+faststart','-progress','pipe:1',result],signal,line=>{
    if(line.startsWith('frame='))progress(Math.min(.99,Number(line.slice(6))/outputFrames))
  })
  const {video:output,audio:outputAudio}=await mediaInfo(result,signal)
  if (output.width!==size.width || output.height!==size.height) throw Error('Unexpected episode size')
  const [num,den]=output.avg_frame_rate.split('/').map(Number)
  if (Number(output.nb_frames)!==outputFrames || num/den!==outputFps ||
      !(Math.abs(Number(output.duration)-seconds)<.001)) throw Error('Unexpected episode timing')
  if (audio) checkAudio(outputAudio,seconds,true)
  if(onValidated)await onValidated(raw)
  if(!voiceTrack)await unlink(raw)
  progress(1)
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
