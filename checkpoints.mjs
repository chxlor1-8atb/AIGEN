import {assertWanIdentity} from './wan-identity.mjs'
import {renderWan,releaseWan} from './comfy.mjs'
import {preparePipeline,waitForGpu} from './pipeline.mjs'
import {createHash} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {appendFile,mkdir,readdir,readFile,rename,rm,stat,statfs,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {checkSource,execute,finishEpisode,renderTela} from './render.mjs'
import {modelStatus} from './models.mjs'
import {releaseWriter} from './writer.mjs'
import {chooseBudget,fallbackBudget,hostBudget,shotBatch} from './memory.mjs'

const ffmpeg=(args,signal)=>execute('ffmpeg',['-nostdin','-v','error','-threads','2',...args],signal,()=>{})
const clean=path=>rm(path,{force:true,recursive:true,maxRetries:3})

export async function hashClip(path,signal){
  const hash=createHash('sha256')
  for await(const block of createReadStream(path,{signal}))hash.update(block)
  return hash.digest('hex')
}

async function guardSpace(dir){
  const {bavail,bsize}=await statfs(dir)
  if(bavail*bsize<1024**3)throw Error('พื้นที่ว่างเหลือน้อยกว่า 1 GiB กรุณาเพิ่มพื้นที่แล้วทำต่อ')
}

async function frame(clip,index,target,signal){
  await ffmpeg(['-i',clip,'-vf','select=eq(n\\,'+index+')','-frames:v','1','-threads','1',target],signal)
}

// Read just the final native shot. The 17k+5 grid can include unused frames
// after the visible cut, so use the original timeline before 60 fps processing.
export async function copyEnding(parentDir,parent,dir,signal){
  const {total,hashes,endingFrame}=parent
  const hash=hashes.at(-1)
  if(!hash||hashes.length!==total||!Number.isInteger(endingFrame)||endingFrame<0)
    throw Error('ไม่พบช็อตปิดของตอนก่อนหน้า')
  const clip=join(parentDir,'clips',(total-1)+'-'+hash+'.mp4')
  if(await hashClip(clip,signal)!==hash)throw Error('ช็อตท้ายของตอนก่อนหน้าเสียหาย')
  const temp=join(dir,'ending.tmp.png')
  await clean(temp)
  try{
    await frame(clip,endingFrame,temp,signal)
    const image=await readFile(temp)
    if(image.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('อ่านภาพท้ายตอนก่อนหน้าไม่ได้')
    await rename(temp,join(dir,'continuation.png'))
    return image
  }finally{await clean(temp)}
}

// Render one storyboard shot as bounded 24 fps chunks. Reuse the last frame
// for conditioning, excluding the repeated anchor from the next clip.
async function wanShot({dir,plan,board,image,signal,report,wanFiles}){
  const total=board.schedule.shots[0].frames
  const seed=board.shotSeeds?.[0]??board.seed
  const files=[]
  let anchor=image?await readFile(join(dir,'source.png')):undefined
  let compact=false
  for(let offset=0;offset<total;){
    const limit=compact?32:80
    signal.throwIfAborted()
    const frames=Math.min(limit,total-offset)
    const skip=anchor?1:0
    const sourceFrames=Math.max(5,4*Math.ceil((frames+skip-1)/4)+1)
    try{
      await renderWan({dir,compact,wanFiles,onPressure:()=>{compact=true},plan:{...plan,frames,sourceFrames,fps:24,engine:'wan'},
      signal,text:board.prompts[0],image:anchor,seed:(seed+offset)%2000000001,skip,
      report:e=>report({label:'เฟรม '+(offset+1)+'–'+(offset+frames)+' / '+total+' · '+e.label})})
    }catch(err){
      if(signal.aborted||err.code!=='GPU_OOM'||frames<=32)throw err
      compact=true
      report({label:'ลดช่วง Wan เหลือ 32 เฟรม โดยเก็บช่วงที่สำเร็จไว้'})
      continue
    }
    offset+=frames
    const file='wan-'+files.length+'.mp4'
    const path=join(dir,file)
    await rename(join(dir,'video.mp4'),path)
    const stream=await checkSource(path,frames,frames/24,false,signal)
    if(Number(stream.nb_frames)!==frames||stream.width!==plan.width||stream.height!==plan.height)
      throw Error('จำนวนเฟรมหรือขนาดจาก ComfyUI ไม่ตรงกับแผน')
    files.push(file)
    if(offset<total){
      const png=join(dir,'anchor-'+offset+'.png')
      await frame(path,frames-1,png,signal)
      anchor=await readFile(png)
    }
  }
  const result=join(dir,'video.mp4')
  if(files.length===1)return rename(join(dir,files[0]),result)
  const list=join(dir,'wan.ffconcat')
  await writeFile(list,files.map(name=>'file '+name).join('\n')+'\n')
  await ffmpeg(['-f','concat','-safe','1','-i',list,'-map','0:v:0','-c:v','copy',result],signal)
}

// Each native shot starts with its own keyframe. Reject non-aligned groups
// instead of re-encoding them or publishing an incorrect checkpoint.
async function split(work,shots,plan,audio,signal){
  const source=join(work,'video.mp4')
  if(shots.length===1)await rename(source,join(work,'clip0.mp4'))
  else{
    const offsets=shots.slice(1).map(s=>s.start-shots[0].start)
    await ffmpeg(['-i',source,'-map','0:v:0','-c','copy','-avoid_negative_ts','disabled',
      '-f','segment','-segment_format_options','avoid_negative_ts=disabled',
      '-segment_frames',offsets.join(','),'-reset_timestamps','1',join(work,'clip%d.mp4')],signal)
  }
  const parts=[]
  for(const [i,{frames}] of shots.entries()){
    const path=join(work,'clip'+i+'.mp4')
    const video=await checkSource(path,frames,frames/24,audio,signal)
    if(Number(video.nb_frames)!==frames||plan.width!==video.width||plan.height!==video.height)
      throw Error('ขนาดหรือจำนวนเฟรมของช็อตไม่ตรงแผน')
    parts.push({path,hash:await hashClip(path,signal)})
  }
  return parts
}

export async function processEpisode({job,dir,input,signal,commit,progress,cool=async()=>{}},{render=renderTela,inspect=modelStatus}={}){
  const {board,plan,format}=input
  const wan=board.generator==='wan'
  const identity=board.generator==='identity'
  const profile=async()=>{
    const current=await inspect()
    if(!identity)return current
    if(!current.ref)throw Error(current.telaIssue||'ไม่พบ Ref2VA')
    return {...current.ref,telaEngine:current.telaEngine}
  }
  const {schedule,picture}=board
  const shots=schedule.shots
  const work=join(dir,'work')
  const clipName=(i,hash=job.hashes[i])=>i+'-'+hash+'.mp4'
  const clip=(i,hash)=>join(dir,'clips',clipName(i,hash))
  await mkdir(join(dir,'clips'),{recursive:true})
  const clearPipelineScratch=async()=>{
    if(!board.pipeline)return
    // Never remove the committed scaled.mp4, synced clips or voice track.
    for(const file of ['sync-in.mp4','sync-out.mp4','sync-temp.mp4','line.wav','silent.mp4','scaled-next.mp4','sync.ffconcat'])
      await rm(join(dir,file),{force:true})
  }
  await clean(work)
  await clean(join(dir,'video.mp4'))
  await clearPipelineScratch()
  await guardSpace(dir)
  progress('ตรวจช็อตที่บันทึกไว้')
  for(let i=0;i<job.hashes.length;i++){
    const digest=await hashClip(clip(i),signal).catch(err=>{
      if(err.code!=='ENOENT')throw err
    })
    if(digest!==job.hashes[i]){
      if(job.repair!==null)throw Error('ไฟล์เดิมไม่ครบ ไม่สามารถซ่อมโดยอ้างอิงช็อตข้างเคียงได้')
      // Rebuild the dependent suffix. Never join an old tail to a changed scene.
      await commit({hashes:job.hashes.slice(0,i)})
      break
    }
  }

  // Remove orphaned clip versions left by an interrupted commit or a bad suffix.
  const keep=new Set(job.hashes.map((hash,i)=>clipName(i,hash)))
  for(const name of await readdir(join(dir,'clips'))){
    if(/^\d+-[0-9a-f]{64}\.mp4$/.test(name)&&!keep.has(name))await clean(join(dir,'clips',name))
  }
  const batch=job.batch
  let repair=job.repair!==null&&!job.repaired
  let adaptiveCap=job.adaptiveCap
  try{
    if(!wan||board.pipeline)await releaseWan()
    const finishPipeline=board.pipeline?await preparePipeline({dir,job,input,signal,commit,progress,cool},hashClip):null
    while(repair||job.hashes.length<shots.length){
      signal.throwIfAborted()
      const start=repair?job.repair:job.hashes.length
      await clean(work)
      await guardSpace(dir)
      await mkdir(work)
      if(identity)await writeFile(join(work,'identity.png'),input.identity)
      if(start)await frame(clip(start-1),shots[start-1].frames-1,join(work,'source.png'),signal)
      else if(input.image&&(!identity||job.previousId))await writeFile(join(work,'source.png'),input.image)
      await releaseWriter()
      await cool()
      if(wan)await assertWanIdentity(input)
      const info=wan?{formats:[format]}:board.pipeline?await waitForGpu(signal,profile):await profile()
      if(info.telaIssue||!info.formats.includes(format)||(picture.audio&&!info.audioVae))
        throw Error(info.telaIssue||'ตรวจโมเดลและ GPU ด้วย tela doctor แล้วทำต่อ')
      const count=wan||identity||repair||picture.audio||board.pipeline?1:
        batch==='auto'?shotBatch(info,shots,start,adaptiveCap):batch
      const end=Math.min(start+count,shots.length)
      const group=shots.slice(start,end)
      const lastFrame=!identity&&!wan&&repair&&end<shots.length
      if(lastFrame)await frame(clip(end),0,join(work,'end.png'),signal)
      let ram=hostBudget(plan.ram,info)
      let budget=chooseBudget(input.budget,info)
      if(adaptiveCap&&(budget==='auto'||parseInt(budget)>parseInt(adaptiveCap)))budget=adaptiveCap
      const seedOffset=repair?job.version*5000000:0
      const shotSeeds=board.shotSeeds?.slice(start,end).map(seed=>(seed+seedOffset)%2000000001)
      const role=identity&&board.castRefs?.photos[board.castRefs.ids[start]]
      if(role)await writeFile(join(work,'support.jpg'),Buffer.from(role.split(',')[1],'base64'))
      const part={...board,support:!!role,seed:board.seed+start+seedOffset,shotSeeds,
        prompts:board.prompts.slice(start,end),schedule:{shots:group}}
      const label=(board.pipeline?(wan?'3/5 · Wan · ':'3/5 · Tela · '):'')+'ช็อต '+(start+1)+(end>start+1?'–'+end:'')+' / '+shots.length
      let promptHits=0
      const run=async()=>{
        promptHits=0
        progress(label,budget,wan?'wan':'tela')
        const report=e=>{
          if(e.promptHit)promptHits++
          progress(label+' · '+e.label,budget)
        }
        await (wan?wanShot:render)({dir:work,wanFiles:input.wanFiles,plan:{...plan,ram},signal,report,image:start>0||(identity?!!job.previousId:!!input.image),lastFrame,
          budget,format,compactAttention:!!adaptiveCap,board:part})
      }
      const started=performance.now()
      try{await run()}
      catch(err){
        const lower=fallbackBudget(budget)
        if(input.budget!=='adaptive'||err.code!=='GPU_OOM'||!lower||signal.aborted)throw err
        // Preserve the safe ceiling even if a second application just took the GPU.
        await commit({adaptiveCap:lower,oomCount:(job.oomCount||0)+1})
        signal.throwIfAborted()
        const fresh=board.pipeline?await waitForGpu(signal,profile):await profile()
        if(fresh.telaIssue||!fresh.formats.includes(format)||(picture.audio&&!fresh.audioVae))
          throw Error('โมเดลเดิมไม่พร้อม กรุณาตรวจ Tela ก่อนทำต่อ')
        ram=hostBudget(plan.ram,fresh)
        const available=chooseBudget('adaptive',fresh)
        budget=adaptiveCap=parseInt(available)<parseInt(lower)?available:lower
        // Persist before retry so a pause or second OOM cannot lose the cap.
        await commit({adaptiveCap,budget})
        progress(label+' · ลดงบ VRAM แล้วลองอีกครั้ง',budget)
        signal.throwIfAborted()
        await clean(join(work,'video.mp4'))
        await run()
      }
      const renderMs=Math.round(performance.now()-started)
      progress('ตรวจเฟรม · '+label,budget,'verify')
      let parts
      try{parts=await split(work,group,plan,picture.audio,signal)}
      catch(err){
        if(group.length>1&&!signal.aborted){
          // Do not silently spend a second GPU pass. Resume in single-shot mode.
          await commit({batch:1})
          throw Error('แยกช็อตไม่ได้ กดทำต่อเพื่อสร้างทีละช็อต')
        }
        throw err
      }
      signal.throwIfAborted()
      const previous=repair?clip(start):null
      const hashes=job.hashes.slice()
      for(const [offset,{path,hash}] of parts.entries()){
        await rename(path,clip(start+offset,hash))
        hashes[start+offset]=hash
      }
      const records=group.map((shot,k)=>({
        shot:start+k+1,revision:job.version+1,repair,frames:shot.frames,seed:shotSeeds?.[k]??part.seed+k,
        clip:hashes[start+k],promptHash:createHash('sha256').update(part.prompts[k]).digest('hex'),
        inputHash:job.key,format,budget,span:plan.span,ram,tela:info.telaEngine?.version,
        gpu:info.gpu,driver:info.driver,batchStart:start+1,batchSize:group.length,compactAttention:!!adaptiveCap,batchPromptHits:promptHits,batchRenderMs:renderMs,
        time:new Date().toISOString()
      }))
      await appendFile(join(dir,'history.jsonl'),'\n'+records.map(r=>JSON.stringify(r)).join('\n'),{flush:true})
      await commit({hashes,budget,adaptiveCap,repaired:repair,promptHits:(job.promptHits||0)+promptHits})
      if(previous&&previous!==clip(start))await clean(previous)
      repair=false
    }
    signal.throwIfAborted()
    await clean(work)
    await guardSpace(dir)
    const playlist=shots.map(({frames},i)=>'file clips/'+clipName(i)+'\nduration '+(frames/24).toFixed(9)+'\n').join('')
    if(!finishPipeline)await writeFile(join(dir,'shots.ffconcat'),'ffconcat version 1.0\n'+playlist)
    // Decode the playlist as one stream. Interpolate and encode exactly once.
    if(wan)await releaseWan()
    if(finishPipeline)await finishPipeline()
    progress('ส่งออก 60 fps',job.budget,'export')
    await finishEpisode(dir,schedule,board.smoothing,signal,
      n=>progress('ส่งออก 60 fps · '+Math.floor(n*100)+'%',job.budget),finishPipeline?{...picture,audio:true,voiceTrack:true}:picture,undefined,!finishPipeline)
    signal.throwIfAborted()
    const {size:outputBytes}=await stat(join(dir,'video.mp4'))
    await rename(join(dir,'video.mp4'),join(dir,'episode.mp4'))
    return {outputBytes}
  }finally{
    await clean(work)
    await clean(join(dir,'video.mp4'))
    await clean(join(dir,'shots.ffconcat'))
    await clearPipelineScratch()
  }
}
