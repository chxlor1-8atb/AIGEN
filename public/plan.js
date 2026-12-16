// Shared by the renderers and the UI. All positions are frame counts, never wall time.
export const sizes = [[1280,720],[1024,1024],[720,1280]]
const h3Sizes = [[1024,576],[768,768],[576,1024]]
// Square presets have the same pixel budget as the corresponding 16:9 output.
const episodeSizes = {
  native:h3Sizes,
  hd:[[1280,720],[960,960],[720,1280]],
  fullhd:[[1920,1080],[1440,1440],[1080,1920]]
}

export function episodeSize(ratio, resolution) {
  if (![0,1,2].includes(ratio) || typeof resolution!=='string' || !Object.hasOwn(episodeSizes,resolution))
    throw Error('Invalid episode resolution')
  const [width,height]=episodeSizes[resolution][ratio]
  return {width,height}
}

export const durations = [4,8,15,30,60]

export function planVideo(engine, seconds, ratio) {
  if(engine==='wan'||engine==='wan-rife'){
    if(![2,4].includes(seconds)||![0,1,2].includes(ratio))throw Error('Invalid Wan clip')
    const [width,height]=[[768,448],[576,576],[448,768]][ratio]
    const fps=engine==='wan'?20:60,frames=seconds*fps
    return {engine,width,height,fps,frames,sourceFrames:seconds*20+1,span:frames,count:1,overlap:0}
  }
  if (!['mp4','tela'].includes(engine) || !durations.includes(seconds) ||
      ![0,1,2].includes(ratio)) throw Error('Invalid video options')
  const fps = 24
  const ai = engine === 'tela'
  // H3 uses a 17k + 5 frame grid. Each 90-frame window advances 68 frames.
  const frames = ai ? 17 * Math.round((seconds * fps - 5) / 17) + 5 : seconds * fps
  const span = ai ? 90 : 4 * fps
  const overlap = ai ? 22 : 0
  const count = 1 + Math.max(0, Math.ceil((frames - span) / (span - overlap)))
  const [width,height] = (ai ? h3Sizes : sizes)[ratio]
  return {engine, frames, fps, width, height, span, overlap, count}
}

// Keep H3 timing, shot JSON and SRT on the original clock. Only the final MP4
// uses the presentation clock, including for projects saved before 60 fps.
export const episodeFps = 60

// Keep individual shots short. H3 renders 17k+5 frames per shot.
// Near the preferred cadence, choose the count with the least excess.
// Rounding up (never down) lets FFmpeg trim the tail to exact duration.
export function episodePlan(seconds, cadence=8) {
  if (!Number.isInteger(seconds)||seconds<5||seconds>10800||![4,8,15].includes(cadence))
    throw Error('กำหนดความยาวตั้งแต่ 5 วินาทีถึง 180 นาที')
  const target=24*seconds
  const preferred=Math.max(3,Math.ceil(target/362),Math.round(seconds/cadence))
  const radius=Math.min(9,Math.floor(preferred/4))
  let count=preferred,trim=Infinity
  for(let delta=0;delta<=radius;delta++){
    for(const n of [preferred+delta,preferred-delta]){
      if(n<3||n*39>target||n*362<target)continue
      const extra=(5*n-target%17+17)%17
      if(extra<trim){count=n;trim=extra}
    }
  }
  const blocks=(target+trim-count*5)/17
  const shots=Array.from({length:count},(_,i)=>{
    const portion=k=>Math.floor(k*blocks/count)
    const frames=5+17*(portion(i+1)-portion(i))
    return {part:Math.floor(i*3/count),start:5*i+17*portion(i),frames}
  })
  return {seconds,cadence,shots,trim,target,outputFps:episodeFps,outputFrames:seconds*episodeFps}
}

export function timecode(seconds){
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
}

// A continuous shot needs enough frames to trim, even when nearest-grid rounding falls short.
export function longTake(seconds,ratio) {
  if (!Number.isInteger(seconds) || seconds<20 || seconds>60) throw Error('Expected 20–60 seconds')
  const plan=planVideo('tela',8,ratio)
  const target=seconds*plan.fps
  const frames=5+17*Math.ceil((target-5)/17)
  const count=1+Math.ceil((frames-plan.span)/(plan.span-plan.overlap))
  return {...plan,frames,count,target,seconds,outputFrames:seconds*episodeFps,outputFps:episodeFps}
}

// Counts padded windows, not elapsed time. Larger windows can cost more VRAM.
export function windowCount(schedule,span=90){
  if(![73,90,107].includes(span))throw Error('Unsupported window size')
  return schedule.shots.reduce((n,{frames})=>n+1+Math.max(0,Math.ceil((frames-span)/(span-22))),0)
}
