import {writerIdentity} from './writer.mjs'
import {resolveWanFiles} from './comfy.mjs'
import {storedModels,stageIdentity,wanIdentity,telaIdentity,currentIdentity,assertModelIdentity,fullModelHashes} from './model-identity.mjs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {episodeSize} from '../public/plan.js'
import {setTimeout as delay} from 'node:timers/promises'
import {planVoices} from './pipeline.mjs'
import {inspectEpisode} from './quality.mjs'
import {monitor,endSnapshot,waitForCooling} from './resources.mjs'
import {errorCode,errorSite} from './diagnostics.mjs'
import {createHash,randomUUID} from 'node:crypto'
import {finishEpisode} from './render.mjs'
import {mkdtemp,rmdir,statfs,mkdir,open,stat,readFile,readdir,rename,rm,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {pipeline} from 'node:stream/promises'
import {rangeFor} from './episode-files.mjs'
import {processEpisode,copyEnding} from './checkpoints.mjs'

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const digest=(text,image)=>createHash('sha256').update(text).update(image||'').digest('hex')
const failure=(message,status=409)=>Object.assign(Error(message),{status})

async function save(dir,job){
  const temp=join(dir,'state.tmp')
  await writeFile(temp,JSON.stringify(job),{flush:true})
  await rename(temp,join(dir,'state.json'))
}

const needsOpening=job=>job.previousId&&!job.openingHash

// One active worker shares the existing renderer lock with direct requests.
// Only current settings and hashes live in RAM. Images and prompts stay on disk
// until their job reaches the front of the queue.
export function createQueue({root=resolve(process.env.AIGEN_QUEUE_DIR||'.aigen-queue'),
    worker=processEpisode,publish,acquire=()=>true,release=()=>{}}={}){
  const jobs=new Map(),readers=new Map()
  const folder=id=>join(root,id)
  function parentOf(job){
    const parent=jobs.get(job.previousId)
    if(parent&&parent.owner===job.owner&&parent.episode===job.episode-1&&parent.ratio===job.ratio&&
      parent.series===job.series&&parent.seriesSeed===job.seriesSeed)return parent
  }
  function details(job){
    const {id,episode,created,status,total,seconds,batch,budget,version,repair,format,ratio,previousId}=job
    const parent=needsOpening(job)&&parentOf(job)
    let message=job.message
    if(status==='queued'&&needsOpening(job)&&parent?.status!=='done'){
      message=parent?'รอตอน '+parent.episode+' ส่งภาพท้ายตอน'+
        (['paused','failed'].includes(parent.status)?' · กดทำต่อที่ตอนนั้น':''):'ไม่พบตอนก่อนหน้า กรุณาลบงานนี้แล้วเข้าคิวใหม่'
    }
    return {imageRevision:job.imageRevision,dialogueWriter:job.dialogueWriter,hashMismatch:job.hashMismatch,hashDate:job.fullHashes?.time,modelRevision:job.modelRevision||job.wanRevision,modelFiles:storedModels(job)?.map(f=>({directory:f.directory,name:f.name,count:f.candidates.length})),episodeRest:job.episodeRest,heatLimit:job.heatLimit,outputBytes:job.outputBytes,profile:job.profile,live:active?.job===job?active.meter?.live():undefined,generator:job.generator,subtitles:!!job.cues,promptHits:job.promptHits,end:job.end,previousMs:job.previousMs,oomCount:job.oomCount,adaptiveCap:job.adaptiveCap,span:job.span,windows:job.windows,windowGroup:job.windowGroup,comparison:job.comparison,resources:job.resources,failureSite:job.failureSite,failureCode:job.failureCode,failedAt:job.failedAt,id,episode,created,status,total,seconds,batch,budget,message,version,repair,format,ratio,
      series:job.series,seriesSeed:job.seriesSeed,previousId,previousVersion:job.previousVersion,
      reference:!!(job.hasImage||job.openingHash||job['scene.png']),hasOpening:!!job.openingHash,done:job.hashes.length}
  }
  let lastFinished=-Infinity
  let scan,active,closed=false,ready,pending=Promise.resolve()
  async function load(){
    await mkdir(root,{recursive:true,mode:0o700})
    for(const entry of await readdir(root,{withFileTypes:true})){
      if(entry.isDirectory()&&/^aigen-export-[a-zA-Z0-9]{6}$/.test(entry.name)){
        // A stopped process cannot serve its in-memory download tokens.
        const dir=folder(entry.name)
        const names=await readdir(dir).catch(()=>null)
        const last=await stat(dir).catch(()=>null)
        if(last&&Date.now()-last.mtimeMs>86400000&&names?.every(n=>n==='video.mp4')){
          await rm(join(dir,'video.mp4'),{force:true}).catch(()=>{})
          await rmdir(dir).catch(()=>{})
        }
      }
      if(!entry.isDirectory()||!uuid.test(entry.name))continue
      const dir=folder(entry.name)
      try{
        const job=JSON.parse(await readFile(join(dir,'state.json'),'utf8'))
        if(job.id!==entry.name||!Array.isArray(job.hashes)||job.hashes.some(h=>!/^[0-9a-f]{64}$/.test(h)))throw Error('Invalid state')
        if(['running','queued'].includes(job.status)){
          job.status='paused'
          job.message='เซิร์ฟเวอร์เริ่มใหม่ กดทำต่อเมื่อพร้อม'
        }
        if(job.version&&job.outputBytes){
          const media=await stat(join(dir,'episode.mp4')).catch(()=>null)
          if(media?.size!==job.outputBytes){
            job.status='failed'
            job.version=0
            job.repair=null
            job.failureCode='MEDIA'
            job.failedAt=Date.now()
            job.message='ไฟล์ส่งออกหายหรือขนาดเปลี่ยน กดทำต่อเพื่อสร้างจากช็อตที่ตรวจแล้ว'
          }
        }
        jobs.set(job.id,job)
      }catch(err){console.error('Cannot load queue job',entry.name,err.code)}
    }
  }
  // Serialize admission and button clicks, not the long-running render.
  function change(fn){
    const result=pending.then(async()=>{
      await (ready??=load())
      return fn()
    })
    pending=result.catch(()=>{})
    return result
  }
  // Between queue transitions only the running job changes. Scope cursors to
  // this process and owner so a restart or account switch forces a snapshot.
  let revision=randomUUID()
  const snapshot=owner=>[...jobs.values()].filter(j=>j.owner===owner)
    .sort((a,b)=>a.created-b.created).map(details)
  const list=owner=>change(()=>snapshot(owner))
  function poll(owner,cursor){
    return change(()=>{
      const key=digest(owner+revision)
      if(cursor===key&&active?.job.owner===owner)
        return {cursor:key,running:details(active.job)}
      return {cursor:key,items:snapshot(owner)}
    })
  }
  function kick(){
    if(!closed&&!active&&ready)setImmediate(()=>void change(start).catch(e=>console.error('Queue unavailable',e.code)))
  }
  function start(){
    if(active||closed)return
    const job=[...jobs.values()].filter(j=>j.status==='queued'&&
      (!needsOpening(j)||parentOf(j)?.status==='done')).sort((a,b)=>a.order-b.order)[0]
    if(!job||!acquire())return
    const controller=new AbortController()
    active={job,controller}
    revision=randomUUID()
    job.status='running'
    job.message='กำลังเปิดงาน'
    void run(job,controller.signal)
  }
  async function run(job,signal){
    const dir=folder(job.id)
    let diskLow=false
    const meter=monitor(job.resources,dir,()=>{
      if(active?.job===job&&!signal.aborted){
        diskLow=true
        active.controller.abort()
      }
    })
    active.meter=meter
    const commit=async patch=>{
      const next={...job,resources:meter.snapshot(),...patch}
      await save(dir,next)
      Object.assign(job,next)
    }
    const progress=(message,budget,stage)=>{
      meter.stage(stage)
      job.message=message
      if(budget)job.budget=budget
    }
    let patch
    try{
      await save(dir,job)
      if([30,60,180].includes(job.episodeRest)){
        const until=lastFinished+job.episodeRest*1000
        for(let remaining=until-performance.now();remaining>0;remaining=until-performance.now()){
          progress('พักระหว่างงาน · เหลือ '+Math.ceil(remaining/1000)+' วินาที',undefined,'rest')
          await delay(Math.min(remaining,2000),undefined,{signal})
        }
      }
      const text=await readFile(join(dir,'input.json'),'utf8')
      const image=job.hasImage?await readFile(join(dir,'opening.png')):undefined
      if(digest(text,image)!==job.key)throw Error('ข้อมูลตั้งต้นเสียหาย กรุณาสร้างงานใหม่')
      const input={...JSON.parse(text),image}
      await assertModelIdentity(input,true)
      if(input.musicDigest&&digest(await readFile(join(dir,'music.mp3')))!==input.musicDigest)
        throw Error('เพลงในคิวเสียหาย กรุณาสร้างงานใหม่')
      if(input.board.generator==='identity')input.identity=image
      if(input.board.previousId!==job.previousId)throw Error('ข้อมูลตอนก่อนหน้าไม่ตรงกัน')
      if(job.openingHash){
        input.image=await readFile(join(dir,'continuation.png'))
        if(digest(input.image)!==job.openingHash)throw Error('ภาพต่อเนื่องเสียหาย กรุณาสร้างงานใหม่')
      }else if(job.previousId){
        const parent=parentOf(job)
        if(parent?.status!=='done')throw Error('รอตอนก่อนหน้าให้เสร็จก่อน')
        progress('กำลังรับภาพท้ายตอน '+parent.episode)
        input.image=await copyEnding(folder(parent.id),parent,dir,signal)
        // From this commit onward retries and repairs use their own snapshot.
        await commit({openingHash:digest(input.image),previousVersion:parent.version})
      }
      const cool=()=>waitForCooling(job.heatLimit,signal,progress)
      const result=await worker({job,dir,input,signal,commit,progress,cool})
      const outputBytes=result?.outputBytes
      patch={status:'done',outputBytes,message:'พร้อมดาวน์โหลด',version:job.version+1,repair:null,repaired:false}
    }catch(err){
      if(!signal.aborted)console.error('Queue render failed',err.message)
      const message=/[ก-๙]/.test(err.message)?err.message:'ตรวจ Tela, FFmpeg และพื้นที่ดิสก์ แล้วกดทำต่อ'
      patch=signal.aborted?{status:'paused',message:diskLow?'พื้นที่คิวเหลือน้อยกว่า 1 GiB เพิ่มพื้นที่ก่อนทำต่อ':'พักงานแล้ว'}:{status:'failed',message,failureSite:errorSite(err),failureCode:errorCode(err),failedAt:Date.now()}
    }
    if(patch.status==='done')lastFinished=performance.now()
    patch.resources=meter.stop()
    if(!closed)patch.end=await endSnapshot(dir,patch.status==='done').catch(()=>null)
    try{await commit(patch)}
    catch(err){
      Object.assign(job,{status:'failed',failureSite:errorSite(err),failureCode:errorCode(err),failedAt:Date.now(),message:'บันทึกสถานะไม่สำเร็จ ตรวจพื้นที่ดิสก์'})
      console.error('Cannot save queue state',err.code)
    }finally{
      active=null
      revision=randomUUID()
      release()
      kick()
    }
  }
  function checkCapacity(owner){
    let pending=0
    for(const j of jobs.values())if(j.owner===owner&&j.status!=='done')pending++
    if(pending>=12)throw failure('มีงานที่ยังไม่เสร็จครบ 12 งานแล้ว รอให้เสร็จหรือจัดการงานที่พักไว้',429)
  }
  async function add(owner,options,signal=AbortSignal.timeout(150000)){
    const {image,music,reuseDone,episodeRest,heatLimit,expectedRevision,expectedImage,expectedWriter,...input}=options
    if(music)input.musicDigest=digest(music)
    const {board,format,budget}=input
    if(board.generator==='wan'){
      try{
        input.wanFiles??=await resolveWanFiles(signal)
        input.wanIdentity=await wanIdentity(input.wanFiles)
        signal.throwIfAborted()
      }catch(err){throw failure(/[ก-๙]/.test(err.message)?err.message:'ตรวจการเชื่อมต่อ ComfyUI และโมเดล Wan ก่อนเข้าคิว')}
    }
    if(board.generator!=='wan'){
      try{input.telaIdentity=await telaIdentity(format,board.generator==='identity',board.picture.audio)}
      catch(err){throw failure(err.message)}
    }
    if(board.pipeline){
      if(!board.dialogue?.every(line=>line.zh&&line.th)){
        try{input.dialogueWriter=await writerIdentity(signal)}
        catch(err){throw failure(err.message,400)}
      }
      input.trackImage=!image&&!previousId
      try{input.stageIdentity=await stageIdentity(undefined,undefined,input.trackImage)}
      catch(err){throw failure(err.code?'ตรวจไฟล์ SDXL, LoRA, CosyVoice, LatentSync และโมเดลอัปสเกลในหน้าโมเดล':err.message,400)}
    }
    // A chained episode consumes its parent's frame instead of running SDXL.
    // The optional opening stage belongs to the job key, not the common range.
    const modelRevision=digest(JSON.stringify(storedModels(input).filter(f=>f.directory!=='image')))
    const imageRevision=input.trackImage?digest(JSON.stringify(input.stageIdentity.filter(f=>f.directory==='image'))):undefined
    if(expectedImage&&imageRevision&&expectedImage!==imageRevision)
      throw failure('ชุดภาพเปิด SDXL หรือ LoRA เปลี่ยนระหว่างส่งช่วงนี้')
    if(expectedWriter&&input.dialogueWriter&&expectedWriter!==input.dialogueWriter.digest)
      throw failure('รุ่น Ollama สำหรับบทพูดเปลี่ยนระหว่างส่งช่วงนี้')
    if(expectedRevision&&expectedRevision!==modelRevision)
      throw failure('ชุดโมเดลเปลี่ยนหลังเริ่มส่งช่วงนี้ ตรวจไฟล์หรือเริ่มช่วงใหม่ด้วยโมเดลที่ต้องการ')
    const {episode,schedule,picture,previousId,series}=board
    const seriesSeed=series?board.seed-(episode-1)*10000:undefined
    let samples
    if(board.pipeline){
      try{
        samples=await planVoices(board,signal)
        input.voices=samples.voices
      }
      catch(err){throw failure(err.message,400)}
    }
    const text=JSON.stringify(input),key=digest(text,image)
    return change(async()=>{
      signal.throwIfAborted()
      if(previousId!==undefined){
        const parent=parentOf({owner,episode,ratio:picture.ratio,previousId,series,seriesSeed})
        if(!uuid.test(previousId)||(image&&board.generator!=='identity')||!parent||!Number.isInteger(parent.endingFrame))
          throw failure('เลือกงานของตอนก่อนหน้าจากคิวนี้ที่มีสัดส่วนภาพเดียวกัน')
      }
      const existing=[...jobs.values()].find(j=>j.owner===owner&&j.key===key&&j.status!=='done')
      if(existing)return details(existing)
      if(reuseDone&&storedModels(input).every(f=>f.candidates.length===1)){
        const done=[...jobs.values()].reverse().find(j=>j.owner===owner&&j.key===key&&!j.hashMismatch&&j.status==='done'&&
          (!previousId||(parentOf(j)?.status==='done'&&j.previousVersion===parentOf(j).version)))
        if(done)return details(done)
      }
      checkCapacity(owner)
      const disk=await statfs(root)
      if(disk.bavail*disk.bsize<1024**3+Buffer.byteLength(text)+(image?.length||0)+(music?.length||0)+(samples?.bytes||0))
        throw failure('พื้นที่คิวเหลือน้อย ต้องเหลืออย่างน้อย 1 GiB หลังบันทึกข้อมูลตอน',507)
      const id=randomUUID(),dir=folder(id),created=Date.now()
      const comparison=digest(JSON.stringify({...input,format:null}),image)
      const windowGroup=digest(JSON.stringify({...input,plan:{...input.plan,span:null,count:null}}),image)
      const profile={requestedBudget:budget,resolution:picture.resolution,smoothing:board.smoothing,pipeline:!!board.pipeline,audio:picture.audio}
      const job={imageRevision,dialogueWriter:input.dialogueWriter,trackImage:input.trackImage,stageIdentity:input.stageIdentity,telaIdentity:input.telaIdentity,modelRevision,wanIdentity:input.wanIdentity,profile,episodeRest,heatLimit,generator:board.generator,windowGroup,span:input.plan?.span,windows:input.plan?.count,comparison,id,owner,episode,key,created,order:created,format,budget,hasImage:!!image,seconds:schedule.seconds,
        total:schedule.shots.length,batch:picture.audio?1:board.batch,version:0,repair:null,
        previousId,series,seriesSeed,ratio:picture.ratio,endingFrame:schedule.target-schedule.shots.at(-1).start-1,
        status:'queued',message:'รอเครื่องว่าง',hashes:[]}
      await mkdir(dir,{mode:0o700})
      try{
        if(music)await writeFile(join(dir,'music.mp3'),music,{mode:0o600})
        if(samples)await samples.snapshot(dir)
        await writeFile(join(dir,'input.json'),text,{flush:true})
        if(image)await writeFile(join(dir,'opening.png'),image,{flush:true})
        await save(dir,job)
      }catch(err){await rm(dir,{recursive:true,force:true});throw err}
      jobs.set(id,job)
      revision=randomUUID()
      kick()
      return details(job)
    })
  }

  function control(owner,id,action,index,limits){
    return change(async()=>{
      const job=jobs.get(id)
      if(!job||job.owner!==owner)throw failure('ไม่พบงาน',404)
      if(action==='pause'&&active?.job===job){
        active.controller.abort()
        return details(job)
      }
      if(scan?.id===id)throw failure('หยุดตรวจภาพก่อนแก้ไขงาน')
      if(action==='repair'&&job.hashMismatch)throw failure('ผลตรวจ SHA-256 ไม่ตรง กรุณาตรวจไฟล์อีกครั้งก่อนซ่อม')
      if(job.status==='running')throw failure('กรุณาพักงานก่อน')
      if((action==='remove'||(action==='repair'&&job.status==='done'))&&
        [...jobs.values()].some(j=>j.previousId===id&&needsOpening(j)))
        throw failure('ตอนถัดไปยังรอภาพจากงานนี้ ให้รอจนรับภาพแล้ว หรือลบงานที่รอจากตอนสุดท้ายย้อนกลับมา')
      if(action==='remove'){
        if(readers.has(id))throw failure('รอให้ดาวน์โหลดเสร็จก่อนลบ')
        await rm(folder(id),{recursive:true,force:true,maxRetries:3})
        jobs.delete(id)
        revision=randomUUID()
        return {}
      }
      let patch
      if(action==='pause'&&job.status==='queued')patch={status:'paused',message:'พักงานแล้ว'}
      else if(action==='resume'&&['paused','failed'].includes(job.status))
        patch={status:'queued',message:'รอทำต่อ',order:Date.now(),...limits}
      else if(action==='repair'&&job.status==='done'&&Number.isInteger(index)&&index>=0&&index<job.total)
        patch={status:'queued',message:'รอซ่อมช็อต '+(index+1),order:Date.now(),repair:index,repaired:false,resources:{},
          previousMs:(job.previousMs||0)+Object.values(job.resources||{}).reduce((n,r)=>n+r.ms,0)}}
      else throw failure('สถานะงานหรือหมายเลขช็อตไม่ถูกต้อง')
      if(job.status==='done'&&patch.status==='queued')checkCapacity(owner)
      await save(folder(id),{...job,...patch})
      Object.assign(job,patch)
      revision=randomUUID()
      kick()
      return details(job)
    })
  }
  async function download(id,req,res){
    const path=join(folder(id),'episode.mp4')
    await change(()=>{
      if(!jobs.get(id)?.version)throw failure('ยังไม่มีไฟล์',404)
      readers.set(id,(readers.get(id)||0)+1)
    })
    let file
    try{
      file=await open(path)
      const {size}=await file.stat()
      const range=rangeFor(req.headers.range,size)
      if(!range)return res.writeHead(416,{'Content-Range':'bytes */'+size}).end()
      const {start,end}=range
      const headers={'Content-Type':'video/mp4','Content-Length':end-start+1,
        'Accept-Ranges':'bytes','Cache-Control':'private, no-store'}
      if(req.headers.range)headers['Content-Range']='bytes '+start+'-'+end+'/'+size
      res.writeHead(req.headers.range?206:200,headers)
      if(req.method==='HEAD')return res.end()
      await pipeline(file.createReadStream({start,end}),res)
    }finally{
      await file?.close()
      if(readers.get(id)===1)readers.delete(id)
      else readers.set(id,readers.get(id)-1)
    }
  }
  async function compareFrame(dir,job,board,index,position,signal){
    const {shots,target}=board.schedule
    const shot=shots[index]
    if(!Number.isInteger(index)||index<0||!shot)throw failure('เลือกหมายเลขช็อตก่อน',400)
    const hash=job.hashes[index]
    if(!/^[a-f0-9]{64}$/.test(hash))throw failure('ต้นฉบับช็อตไม่ครบ')
    const file=index+'-'+hash+'.mp4'
    if(board.pipeline&&job.sync?.[index]!==file)throw failure('ไม่พบช็อตหลังซิงก์ปาก')
    const source=join(dir,board.pipeline?'synced':'clips',file)
    const {width,height}=episodeSize(board.picture.ratio,board.picture.resolution)
    // Seek to the closest output frame without crossing the last source frame.
    if(!Number.isInteger(position)||position<0||position>100)throw failure('ตำแหน่งภาพไม่ถูกต้อง',400)
    const last=Math.min(shot.frames,target-shot.start)-1
    const offset=Math.min(last,Math.max(0,Math.round(last*position/100)))
    const output=Math.round((shot.start+offset)*board.schedule.outputFps/24)/board.schedule.outputFps
    const take=(path,seconds)=>['-threads','1','-ss',String(Math.floor(seconds*1000000)/1000000),'-i',path]
    const scale='scale='+width+':'+height+':flags=bicubic,setsar=1,format=rgb24'
    const {stdout}=await promisify(execFile)('ffmpeg',['-nostdin','-v','error','-filter_complex_threads','1',
      ...take(source,offset/24),...take(join(dir,'episode.mp4'),output),
      '-filter_complex','[0:v]'+scale+'[a];[1:v]'+scale+'[b];[a][b]hstack=inputs=2:shortest=1',
      '-frames:v','1','-threads','1','-c:v','png','-f','image2pipe','pipe:1'],
      {encoding:'buffer',windowsHide:true,maxBuffer:20*1024**2,timeout:30000,signal})
    if(!stdout.length)throw failure('อ่านภาพช็อตนี้ไม่ได้')
    return stdout
  }
  async function variant(dir,job,board,resolution,signal,progress){
    if(!publish||!['native','hd','fullhd'].includes(resolution))throw failure('ตรวจขนาดที่เลือก')
    const disk=await statfs(root)
    if(disk.bavail*disk.bsize<1024**3+job.outputBytes)throw failure('พื้นที่ไม่พอสำหรับไฟล์ส่งออก')
    const list=join(dir,'shots.ffconcat')
    const file=join(dir,'video.mp4')
    const temp=await mkdtemp(join(root,'aigen-export-'))
    let published=false,checking=false
    const space=new AbortController()
    signal=AbortSignal.any([signal,space.signal])
    const check=setInterval(async()=>{
      if(checking)return
      checking=true
      try{
        const disk=await statfs(root)
        if(disk.bavail*disk.bsize<1024**3)space.abort(failure('เหลือพื้นที่ดิสก์ต่ำกว่า 1 GiB'))
      }catch{}finally{checking=false}
    },3000)
    check.unref()
    try{
      if(!board.pipeline){
        const entries=board.schedule.shots.map(({frames},i)=>{
          const hash=job.hashes[i]
          if(!/^[a-f0-9]{64}$/.test(hash))throw failure('ต้นฉบับช็อตไม่ครบ')
          return 'file clips/'+i+'-'+hash+'.mp4\nduration '+(frames/24).toFixed(9)+'\n'
        })
        await writeFile(list,'ffconcat version 1.0\n'+entries.join(''))
      }
      const picture={...board.picture,resolution,...(board.pipeline?{voiceTrack:true,audio:true}:{})}
      await finishEpisode(dir,board.schedule,board.smoothing,signal,progress,picture,undefined,!board.pipeline)
      signal.throwIfAborted()
      const {size}=await stat(file)
      await rename(file,join(temp,'video.mp4'))
      const path=publish(temp,size)
      published=true
      return path
    }finally{
      clearInterval(check)
      if(!published)await rm(temp,{recursive:true,force:true})
      await rm(file,{force:true})
      await rm(list,{force:true})
    }
  }
  async function request(req,res,readOptions){
    const reply=(code,value)=>res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(value))
    try{
      if(req.method==='GET'&&req.url==='/api/jobs/pending'){
        const token=req.headers['x-aigen-queue']
        if(!uuid.test(token))throw failure('ไม่พบกุญแจคิว',403)
        const owner=digest(token)
        return reply(200,await change(()=>[...jobs.values()]
          .filter(j=>j.owner===owner&&j.status!=='done')
          .map(({episode,status})=>({episode,status}))))
      }
      const [,api,jobsPath,id,action,...extra]=req.url.split('/')
      if(api!=='api'||jobsPath!=='jobs'||extra.length||(id!==undefined&&!uuid.test(id)))throw failure('ไม่พบงาน',404)
      if(action==='video'&&id&&['GET','HEAD'].includes(req.method))return await download(id,req,res)
      const token=req.headers['x-aigen-queue']
      if(!uuid.test(token))throw failure('ไม่พบกุญแจคิว',403)
      const owner=digest(token)
      if(id&&action==='hash-history'&&req.method==='GET'){
        const history=await change(()=>{
          const job=jobs.get(id)
          if(!job||job.owner!==owner)throw failure('ไม่พบงาน',404)
          return {baseline:job.fullHashes,checks:job.hashChecks||[]}
        })
        return reply(200,history)
      }
      if(id&&action==='models'&&req.method==='POST'){
        const record=await change(()=>{
          const job=jobs.get(id)
          if(!job||job.owner!==owner||!(job.wanIdentity||job.telaIdentity))throw failure('ไม่พบข้อมูลโมเดล',404)
          return job
        })
        const original=storedModels(record)
        const actual=await currentIdentity(record).catch(()=>{throw failure('ตรวจสิทธิ์อ่านไฟล์โมเดล')})
        const key=f=>f.directory+'/'+f.name
        const changed=[...new Set([...original,...actual].filter(f=>{
          const name=key(f)
          return JSON.stringify(original.find(a=>key(a)===name))!==JSON.stringify(actual.find(a=>key(a)===name))
        }).map(key))]
        return reply(200,{changed,uncertain:actual.some(f=>f.candidates.length!==1)})
      }
      if(id&&action==='status'&&req.method==='GET'){
        return reply(200,await change(()=>{
          const job=jobs.get(id)
          if(!job||job.owner!==owner)throw failure('ไม่พบงาน',404)
          return {status:job.status,version:job.version,message:details(job).message,previousId:needsOpening(job)?job.previousId:undefined}
        }))
      }
      if(id&&['quality','variant','compare','hashes'].includes(action)&&req.method==='POST'){
        const controller=new AbortController()
        const version=await change(()=>{
          const job=jobs.get(id)
          if(!job||job.owner!==owner)throw failure('ไม่พบงาน',404)
          if(closed||scan||active||job.status!=='done'||!acquire())throw failure('รอให้เครื่องว่างและงานเสร็จก่อนตรวจ')
          scan={id,controller}
          return job.version
        })
        const send=data=>{if(!res.destroyed)res.write(JSON.stringify(data)+'\n')}
        try{
          res.once('close',()=>controller.abort())
          if(res.destroyed)return
          const dir=folder(id)
          const {board}=JSON.parse(await readFile(join(dir,'input.json'),'utf8'))
          if(action==='compare'){
            if(Number(req.headers['x-aigen-version'])!==version)throw failure('รุ่นเปลี่ยนแล้ว กดรีเฟรชคิว')
            const png=await compareFrame(dir,jobs.get(id),board,Number(req.headers['x-aigen-shot'])-1,Number(req.headers['x-aigen-position']??50),controller.signal)
            res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store'})
            res.write(png)
            return
          }
          res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store'})
          if(action==='hashes'){
            const job=jobs.get(id)
            try{
              const files=await fullModelHashes(job,controller.signal,send)
              const first=!job.fullHashes
              const baseline=job.fullHashes||{time:Date.now(),files}
              const differences=files.filter((f,i)=>f.sha256!==baseline.files[i]?.sha256)
              const changed=differences.map(f=>f.directory+'/'+f.name)
              const entry={time:Date.now(),version,first,differences}
              const hashChecks=[...(job.hashChecks||[]),entry].slice(-10)
              const patch={fullHashes:baseline,hashChecks,hashMismatch:changed.length>0}
              controller.signal.throwIfAborted()
              await save(dir,{...job,...patch})
              Object.assign(job,patch)
              revision=randomUUID()
              send({first,changed,files,baseline:baseline.time})
            }catch(err){
              if(!controller.signal.aborted)send({error:/[ก-๙]/.test(err.message)?err.message:'บันทึกผลตรวจไม่ได้'})
            }
            return
          }
          if(action==='variant'){
            const url=await variant(dir,jobs.get(id),board,req.headers['x-aigen-resolution'],
              controller.signal,progress=>send({progress}))
            send({url,version})
            return
          }
          const report=await inspectEpisode(join(dir,'episode.mp4'),board.schedule,
            controller.signal,progress=>send({progress}))
          send({report,version})
        }catch(err){
          if(!res.headersSent)return reply(err.status||500,{error:err.status?err.message:'อ่านต้นฉบับไม่ได้ ตรวจ FFmpeg และไฟล์ช็อต'})
          send({error:err.status?err.message:action==='variant'?'ส่งออกไม่สำเร็จ ตรวจคลิปต้นทาง พื้นที่ดิสก์ และ FFmpeg':'ตรวจภาพไม่สำเร็จ ตรวจ FFmpeg และไฟล์ MP4'})}
        finally{scan=null;release();kick();if(!res.writableEnded)res.end()}
        return
      }
      if(id&&action==='subtitles'&&req.method==='GET'){
        const job=jobs.get(id)
        if(!job||job.owner!==owner||!job.version||!job.cues)throw failure('ไม่พบซับ',404)
        const raw=await readFile(join(folder(id),'cues.json'))
        if(digest(raw)!==job.cues)throw failure('ไฟล์เวลาซับเสียหาย')
        const stamp=ms=>new Date(ms).toISOString().slice(11,23).replace('.',',')
        const clean=s=>s.replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim()
        const srt=JSON.parse(raw).map(({start,end,zh,th},i)=>
          [i+1,stamp(start)+' --> '+stamp(Math.max(end,start+1)),clean(zh),clean(th)].join('\r\n')).join('\r\n\r\n')
        return reply(200,{srt})
      }
      if(id&&action==='reference'&&req.method==='GET'){
        const image=await change(async()=>{
          const job=jobs.get(id)
          if(!job||job.owner!==owner)throw failure('ไม่พบงาน',404)
          const file=job.hasImage?'opening.png':job.openingHash?'continuation.png':job['scene.png']?'scene.png':null
          if(!file)throw failure('ไม่มีภาพเปิด',404)
          return readFile(join(folder(id),file))
        })
        return res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store'}).end(image)
      }
      if(id&&action==='history'&&req.method==='GET'){
        const report=await change(async()=>{
          const job=jobs.get(id)
          if(!job||job.owner!==owner)throw failure('ไม่พบงาน',404)
          if(job.status==='running')throw failure('พักงานก่อนดาวน์โหลดประวัติ')
          const log=await readFile(join(folder(id),'history.jsonl'),'utf8').catch(err=>{
            if(err.code==='ENOENT')return ''
            throw err
          })
          const shots=[]
          for(const line of log.split('\n')){
            if(!line)continue
            try{
              const row=JSON.parse(line)
              shots.push({...row,matchesCurrentClip:job.hashes[row.shot-1]===row.clip})
            }catch{ /* Ignore a partial record from a hard stop. */ }
          }
          return {episode:job.episode,version:job.version,dialogueWriter:job.dialogueWriter,hashChecks:job.hashChecks,stageIdentity:job.stageIdentity,fullHashes:job.fullHashes,hashMismatch:job.hashMismatch,telaIdentity:job.telaIdentity,wanIdentity:job.wanIdentity,resources:job.resources,shots}
        })
        return reply(200,report)
      }
      if(!id&&req.method==='GET'){
        const cursor=req.headers['x-aigen-cursor']
        return reply(200,cursor?await poll(owner,cursor):await list(owner))
      }
      if(!id&&req.method==='POST'){
        const options=await readOptions(req).catch(()=>null)
        if(!options?.board||options.board.sourceId)throw failure('ตรวจโมเดลและข้อมูลตอนก่อนเข้าคิว',400)
        const stop=new AbortController()
        res.once('close',()=>stop.abort())
        if(res.destroyed)return
        return reply(202,await add(owner,options,stop.signal))
      }
      if(id&&req.method==='DELETE'&&!action)return reply(200,await control(owner,id,'remove'))
      if(id&&req.method==='POST'&&['pause','resume','repair'].includes(action)){
        if(action==='resume'&&req.headers['x-aigen-cooling']){
          const [heatLimit,episodeRest]=req.headers['x-aigen-cooling'].split(',').map(Number)
          if(![0,75,80,85].includes(heatLimit)||![0,30,60,180].includes(episodeRest))
            throw failure('ตั้งค่าพักงานไม่ถูกต้อง',400)
          return reply(200,await control(owner,id,action,undefined,{heatLimit,episodeRest}))
        }
        const shot=req.headers['x-aigen-shot']
        return reply(200,await control(owner,id,action,Number(shot)-1))
      }
      throw failure('ไม่พบคำสั่ง',404)
    }catch(err){
      if(res.headersSent)return res.destroy()
      reply(err.status||500,{error:err.status?err.message:'เปิดคิวไม่ได้ ตรวจพื้นที่และสิทธิ์เขียนไฟล์'})
    }
  }
  return {add,control,list,kick,request,
    hasWork:()=>!!active||!!scan||[...jobs.values()].some(j=>j.status==='queued'),
    close(){closed=true;scan?.controller.abort();active?.controller.abort()}}
}
