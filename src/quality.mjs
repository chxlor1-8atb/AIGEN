import {spawn} from 'node:child_process'

// Compare decoded luma at presentation rate. Keep two thumbnails and bounded findings.
export async function inspectEpisode(path,schedule,signal,progress){
  signal.throwIfAborted()
  const {shots,outputFrames,outputFps:fps}=schedule
  const starts=shots.map(s=>Math.round(s.start*fps/24))
  const size=64*36
  let frame=Buffer.alloc(size),previous=Buffer.alloc(size)
  let n=0,offset=0,shot=0,still=0,lastMean=0,lastDelta=0,lastUpdate=0
  const counts={freeze:0,flash:0,cut:0,jump:0}
  const findings=[]
  let pulse=-fps
  function flag(kind,at,strength){
    counts[kind]++
    if(findings.length>=300)return
    const index=at<starts[shot]?Math.max(0,shot-1):shot
    findings.push({kind,frame:at,shot:index+1,seconds:at/fps,strength:Math.round(strength)})
  }
  function analyze(){
    if(n>=outputFrames)throw Error('จำนวนเฟรมเกินแผน')
    const boundary=n===starts[shot+1]
    if(boundary){shot++;still=0}
    let sum=0,difference=0
    for(let i=0;i<size;i++){
      sum+=frame[i]
      difference+=Math.abs(frame[i]-previous[i])
    }
    const mean=sum/size,delta=mean-lastMean,diff=difference/size
    if(n){
      if(boundary&&diff>=36)flag('cut',n,diff)
      if(!boundary&&diff>=55&&n-starts[shot]>2&&starts[shot+1]!==n+1)flag('jump',n,diff)
      if(n-starts[shot]>=2&&Math.abs(delta)>=26&&delta*lastDelta<0&&
         Math.abs(delta+lastDelta)<15&&n-pulse>fps/4){
        flag('flash',n-1,Math.abs(lastDelta))
        pulse=n
      }
      still=!boundary&&diff<0.65?still+1:0
      if(still===fps)flag('freeze',n-still,still)
    }
    lastDelta=delta
    lastMean=mean
    const swap=previous
    previous=frame
    frame=swap
    n++
    if(Date.now()-lastUpdate>750){progress(n/outputFrames);lastUpdate=Date.now()}
  }
  const child=spawn('ffmpeg',['-nostdin','-v','error','-threads','1','-filter_threads','1',
    '-i',path,'-map','0:v:0','-an','-vf','scale=64:36:flags=area,format=gray',
    '-fps_mode','passthrough','-threads','1','-f','rawvideo','pipe:1'],
    {windowsHide:true,stdio:['ignore','pipe','ignore']})
  const closed=new Promise(resolve=>{
    child.once('error',()=>resolve(-1))
    child.once('close',resolve)
  })
  const stop=()=>child.kill('SIGKILL')
  signal.addEventListener('abort',stop,{once:true})
  try{
    for await(const data of child.stdout){
      signal.throwIfAborted()
      for(let pos=0;pos<data.length;){
        const take=Math.min(size-offset,data.length-pos)
        data.copy(frame,offset,pos,pos+take)
        pos+=take
        offset+=take
        if(offset===size){analyze();offset=0}
      }
    }
    if(await closed!==0||offset||n!==outputFrames)throw Error('อ่านภาพจาก FFmpeg ไม่ครบ')
    return {frames:n,counts,findings}
  }finally{
    signal.removeEventListener('abort',stop)
    if(child.exitCode===null)stop()
    await closed
  }
}
