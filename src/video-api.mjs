import {locations,selectRoot} from './model-location.mjs'
import {inspectStorage} from './model-storage.mjs'
import {voiceReference} from './local-assets.mjs'
import {renderWan,releaseWan,validWanFiles} from './comfy.mjs'
import {installImages,modelChecklist} from './image-install.mjs'
import {errorCode,errorSite} from './diagnostics.mjs'
import {pipelineStatus,standaloneImage} from './pipeline.mjs'
import {mkdtemp,rm,stat,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createReadStream} from 'node:fs'
import {pipeline} from 'node:stream/promises'
import {planVideo,episodePlan,episodeSize,windowCount} from '../public/plan.js'
import {renderZoom,renderTela,capabilities,execute,finishEpisode} from './render.mjs'

import {h3Options,renderH3,makePrompt} from './h3.mjs'
import {convertModel,modelStatus} from './models.mjs'
import {writerSetup,writer,draftShots,releaseWriter,writerIdentity,assertWriter} from './writer.mjs'

import {recommendedFormat} from '../public/models.js'
import {createQueue} from './queue.mjs'
import {chooseBudget,fallbackBudget,hostBudget} from './memory.mjs'
import {sourceCache,episodeFiles} from './episode-files.mjs'
const originals=sourceCache({maxMiB:Number(process.env.AIGEN_SOURCE_MIB??1024)})
const episodes=episodeFiles()
const limits = 18 * 1024 * 1024
export let engines = capabilities()
export let busy = false
const pending = new Map()
const queue=createQueue({
  publish:(dir,size)=>episodes.add(dir,size),
  acquire(){
    if(busy)return false
    busy=true
    return true
  },
  release(){busy=false}
})

async function readOptions(req) {
  const headers = {'Content-Type':req.headers['content-type']}
  if (!headers['Content-Type']?.startsWith('multipart/form-data;')) throw Error()
  const parts = []
  let size = 0
  for await (const part of req) {
    size += part.length
    if (size > limits) throw Error()
    parts.push(part)
  }
  const form = await new Response(Buffer.concat(parts),{headers}).formData()
  if (form.has('mode')){
    if(req.url==='/api/jobs')throw Error()
    if(form.get('mode')==='sdxl'){
      const prompt=form.get('text'),seed=Number(form.get('seed')),ratio=Number(form.get('ratio'))
      if(typeof prompt!=='string'||!prompt.trim()||prompt.length>1500||!Number.isInteger(seed)||seed<0||seed>2e9||![0,1,2].includes(ratio))throw Error()
      return {mode:'sdxl',prompt,seed,ratio,output:'image.png'}
    }
    return h3Options(form,await engines)
  }
  const ratio = Number(form.get('ratio'))
  const plan = planVideo(form.get('engine'), Number(form.get('seconds')), ratio)
  const text = form.get('text')
  const budget = form.get('budget')
  const image = form.get('image')
  const status = await engines
  const adaptive=budget==='adaptive'&&form.has('board')
  if ((!adaptive&&!['auto','8gb','12gb','14gb'].includes(budget))||!form.has('ratio')) throw Error()
  let format = form.get('format') || 'int8'
  let board,music
  if (form.has('board')) {
    const {prompts,seed,shotSeeds,seconds,cadence,smoothing='light',resolution='native',clarity=false,normalize=false,musicLevel=0,deflicker=false,denoise=false,audio=false,
      generator='tela',castRefs,speakers,dialogue,span=90,ram='auto',retain=false,sourceId=null,episode,batch=3,previousId,series,pipeline} = JSON.parse(form.get('board'))
    episodeSize(ratio,resolution)
    if(typeof normalize!=='boolean'||(normalize&&!status.normalize)||![0,-30,-24,-18].includes(musicLevel))throw Error()
    if(musicLevel){
      const track=form.get('music')
      if(!pipeline||!status.musicMix||!track?.size||track.size>8*1024**2)throw Error()
      music=Buffer.from(await track.arrayBuffer())
      if(music.toString('ascii',0,3)!=='ID3'&&!(music[0]===255&&(music[1]&224)===224))throw Error()
    }
    if(typeof deflicker!=='boolean'||typeof denoise!=='boolean'||
       (deflicker&&!status.deflicker)||(denoise&&!status.denoise))throw Error()
    if(typeof audio!=='boolean'||(audio&&(!status.audioVae||!status.audioExport)))throw Error()
    if ((resolution!=='native' && !status.upscale) || typeof clarity!=='boolean' || (clarity && !status.clarity)) throw Error()
    const schedule=episodePlan(seconds,cadence)
    if (!status.smoothModes.includes(smoothing) || plan.engine!=='tela' || cadence!==Number(form.get('seconds')) ||
        !Number.isInteger(seed) || seed<0 || seed>2000000000 ||
        (shotSeeds!==undefined&&(!Array.isArray(shotSeeds)||shotSeeds.length!==schedule.shots.length||
          shotSeeds.some(value=>!Number.isInteger(value)||value<0||value>2000000000)))||
        !Array.isArray(prompts) || prompts.length!==schedule.shots.length ||
        prompts.some(p=>typeof p!=='string'||!p.trim()||p.length>1500||p.trimStart().startsWith('@')||p.includes('|'))) throw Error()
    if(typeof retain!=='boolean'||!['auto','16gb','24gb','32gb','48gb'].includes(ram)||
       (sourceId!==null&&(typeof sourceId!=='string'||!/^[a-f0-9-]{36}$/.test(sourceId))))throw Error()
    if(req.url==='/api/jobs'&&(!Number.isInteger(episode)||episode<1||episode>500||![1,3,6,'auto'].includes(batch)))throw Error()
    if(previousId!==undefined&&(req.url!=='/api/jobs'||typeof previousId!=='string'||(image&&generator!=='identity')))throw Error()
    if(series!==undefined&&(typeof series!=='string'||!series.trim()||series.length>300))throw Error()
    if(dialogue!==undefined&&(!pipeline||!Array.isArray(dialogue)||dialogue.length!==schedule.shots.length||
      dialogue.some(line=>(line?.delivery!==undefined&&!['neutral','calm','joy','sad','angry','tense'].includes(line.delivery))||typeof line?.zh!=='string'||line.zh.length>120||typeof line.th!=='string'||line.th.length>300)))throw Error()
    if(speakers!==undefined&&(!pipeline||!Array.isArray(speakers)||speakers.length!==schedule.shots.length||
      speakers.some(n=>!Number.isInteger(n)||n<0||n>6)))throw Error()
    if(pipeline!==undefined){
      if(pipeline!==true||req.url!=='/api/jobs'||audio||!status.audioExport)throw Error()
      const setup=await pipelineStatus(!!image||!!previousId,!!dialogue?.every(line=>line.zh.trim()&&line.th.trim()))
      if(!setup.configured||setup.imageIssue)throw Error()
      batch=1
    }
    if(!['tela','wan','identity'].includes(generator))throw Error()
    if(castRefs!==undefined){
      if(generator!=='identity'||!castRefs||!Array.isArray(castRefs.photos)||
        !castRefs.photos.length||castRefs.photos.length>6||
        castRefs.photos.some(s=>typeof s!=='string'||s.length>400000||
          !/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/=]+$/.test(s))||
        !Array.isArray(castRefs.ids)||castRefs.ids.length!==schedule.shots.length||
        castRefs.ids.some(id=>!Number.isInteger(id)||id< -1||id>=castRefs.photos.length))throw Error()
    }
    if(generator==='identity'){
      if(req.url!=='/api/jobs'||!image||audio||sourceId||!status.ref||status.ref.telaIssue)throw Error()
      format=recommendedFormat(status.ref)
      if(!format)throw Error()
      batch=1
    }
    if(generator==='wan'){
      if(req.url!=='/api/jobs'||audio||sourceId||!status.mp4)throw Error()
      batch=1
      format='wan-5b'
    }
    plan.span=span
    plan.ram=ram
    plan.count=windowCount(schedule,span)
    board={...(dialogue?{dialogue:dialogue.map(({zh,th,delivery='neutral'})=>({zh:zh.trim(),th:th.trim(),delivery}))}:{}),...(speakers?{speakers}:{}),...(castRefs?{castRefs:{photos:castRefs.photos,ids:castRefs.ids}}:{}),...(generator!=='tela'?{generator}:{}),prompts,seed,...(shotSeeds?{shotSeeds}:{}),schedule,smoothing,retain,sourceId,episode,batch,previousId,series,pipeline,picture:{ratio,resolution,clarity,deflicker,denoise,audio,normalize,musicLevel}}
  }
  if (plan.engine === 'tela' && !board?.generator) {
    if (!status.formats.includes(format) || status.telaIssue || (!board && (typeof text !== 'string' || !text.trim() || text.length > 1500))) throw Error()
  } else if(plan.engine.startsWith('wan')){
    if(board||req.url!=='/api/video'||typeof text!=='string'||!text.trim()||text.length>1500)throw Error()
  } else if (board?.generator!=='wan'&&(!status.mp4 || !image)) throw Error()
  let png
  if (image) {
    png = Buffer.from(await image.arrayBuffer())
    if (png.subarray(0,8).toString('hex') !== '89504e470d0a1a0a' ||
        png.toString('ascii',12,16) !== 'IHDR' || png.readUInt32BE(16) !== plan.width ||
        png.readUInt32BE(20) !== plan.height) throw Error()
  }
  let wanFiles
  if(form.has('wanFiles')){
    if(!(plan.engine.startsWith('wan')||board?.generator==='wan'))throw Error()
    wanFiles=JSON.parse(form.get('wanFiles'))
    if(!validWanFiles(wanFiles))throw Error()
  }
  const expectedRevision=form.get('expectedRevision')
  const expectedImage=form.get('expectedImage'),expectedWriter=form.get('expectedWriter')
  for(const revision of [expectedRevision,expectedImage,expectedWriter]){
    if(revision!==null&&(!board||typeof revision!=='string'||!/^[a-f0-9]{64}$/.test(revision)))throw Error()
  }
  const episodeRest=Number(form.get('episodeRest')||0)
  if(![0,30,60,180].includes(episodeRest))throw Error()
  const heatLimit=Number(form.get('heatLimit')||0)
  if(![0,75,80,85].includes(heatLimit))throw Error()
  return {plan,text,budget,image:png,wanFiles,expectedRevision,expectedImage,expectedWriter,format,board,music,episodeRest,heatLimit,reuseDone:req.url==='/api/jobs'&&form.get('reuseDone')==='1'}
}

const discard = dir => rm(dir,{recursive:true,force:true,maxRetries:3})
  .catch(err => console.error('Temporary video cleanup failed',err.code))

// Keep only the compressed output for a one-use, same-origin download.
function handOff(dir,size,output) {
  const path = '/api/video/'+crypto.randomUUID()
  const timer = setTimeout(() => {
    pending.delete(path)
    void discard(dir)
  },120000)
  timer.unref()
  pending.set(path,{dir,size,timer,output})
  return path
}

export function installAddons(start,ids){
  if(!safeToRestart())return false
  busy=true
  const release=()=>{busy=false;queue.kick()}
  if(start(ids,release))return true
  release()
  return false
}

export function safeToRestart(){return !busy&&!queue.hasWork()}

export function closeVideoFiles(){
  queue.close()
  episodes.clear()
  void originals.clear()
  for(const {timer,dir} of pending.values()){
    clearTimeout(timer)
    void discard(dir)
  }
  pending.clear()
}

export async function videoRequest(req,res) {
  const fail = (status,message) => {
    res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8'})
    res.end(message)
  }
  if (req.headers['sec-fetch-site'] !== 'same-origin') return fail(403,'Forbidden')
  if(req.url==='/api/jobs'||req.url.startsWith('/api/jobs/'))return queue.request(req,res,readOptions)
  if(req.method==='DELETE' && req.url.startsWith('/api/source/')){
    await originals.drop(req.url.slice('/api/source/'.length))
    res.writeHead(204).end()
    return
  }
  if(req.url.startsWith('/api/video/') && await episodes.serve(req,res))return
  if (req.method === 'GET' && pending.has(req.url)) {
    const {dir,size,timer,output} = pending.get(req.url)
    pending.delete(req.url)
    clearTimeout(timer)
    res.writeHead(200,{'Content-Type':output==='image.png'?'image/png':'video/mp4','Content-Length':size,'Cache-Control':'no-store'})
    try { await pipeline(createReadStream(join(dir,output)),res) }
    catch { res.destroy() }
    finally { await discard(dir) }
    return
  }
  const manage=req.url==='/api/image-models'||req.url==='/api/writer-models'
  const ref=req.url==='/api/convert-ref'
  const convert=ref||req.url==='/api/convert'
  const prompt=req.url==='/api/h3-prompt'&&writer
  const draft=req.url==='/api/draft' && writer
  const release=req.url==='/api/release-writer' && writer
  if (req.method !== 'POST' || !(manage || convert || prompt || draft || release || req.url==='/api/video')) return fail(404,'ไม่พบไฟล์วิดีโอ')
  if (busy || pending.size >= 3) return fail(409,'เครื่องกำลังประมวลผลงานอื่นอยู่ ลองอีกครั้งเมื่อเสร็จ')
  if (Number(req.headers['content-length']) > limits) return fail(413,'ไฟล์ภาพใหญ่เกินไป')
  busy = true
  const controller = new AbortController()
  res.on('close',() => controller.abort())
  let dir,heartbeat,source,stillRequest=false
  const report = data => {
    if (!res.destroyed) res.write(JSON.stringify(data)+'\n')
  }
  try {
    if ((convert||prompt||draft) && req.headers['content-type']!=='application/json') return fail(400,'Invalid request')
    if(manage){
      const limit=req.headers['x-aigen-bytes']
      if(limit!==undefined&&!/^\d{1,12}$/.test(limit))return fail(400,'Invalid size')
      res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store'})
      heartbeat=setInterval(()=>report({}),15000)
      try{
        if(req.url==='/api/image-models'&&req.headers['x-aigen-pack']==='location'){
          const mode=req.headers['x-aigen-mode']
          if(!['current','preview','save','reset'].includes(mode))throw Error('คำสั่งโฟลเดอร์ไม่ถูกต้อง')
          const type=req.headers['x-aigen-engine']||'tela'
          const path=mode==='current'?null:await selectRoot(decodeURIComponent(req.headers['x-aigen-folder']||''),mode,type)
          const location=locations()
          const checking=path||(type==='comfy'?location.comfy:location.active)
          const checklist=await modelChecklist(type==='tela'?checking:location.active,
            type==='comfy'?checking:location.comfy,controller.signal)
          report({location:{...location,checking,checklist}})
          return
        }
        if(req.url==='/api/image-models'&&req.headers['x-aigen-pack']==='storage'){
          await inspectStorage(controller.signal,report)
          return
        }
        if(req.headers['x-aigen-pack']==='voice-reference'){
          await voiceReference(req)
          report({saved:true})
          return
        }
        if(req.url==='/api/writer-models'){
          try{await writerSetup(req.headers['x-aigen-writer'],controller.signal,report)}
          catch(e){report({error:/[ก-๙]/.test(e.message)?e.message:'เปิด Ollama บนเครื่องก่อน แล้วลองใหม่'})}
          return
        }
        report({label:'ตรวจเครื่องและรายการไฟล์'})
        engines=capabilities()
        const before=await engines
        if(req.headers['x-aigen-scan']!=='1'){
          await installImages(before,limit===undefined?null:Number(limit),controller.signal,report,req.headers['x-aigen-pack'],req.headers['x-aigen-source'],req.headers['x-aigen-ticket'])
          if(limit!==undefined)engines=capabilities()
        }
        const status=await engines
        report({profile:status.ref||{telaIssue:status.telaIssue},status})
      }catch(e){
        report({error:e.code==='ENOSPC'?'พื้นที่จัดเก็บไม่พอ':e.code?'ตรวจสิทธิ์โฟลเดอร์โมเดลและการเชื่อมต่อ · '+e.code:
          e.message==='fetch failed'?'ติดต่อ Hugging Face ไม่สำเร็จ ลองใหม่เพื่อดาวน์โหลดต่อ':e.message})
      }
      return
    }
    if(release){
      await releaseWriter().catch(()=>{})
      res.writeHead(204).end()
      return
    }
    if(prompt){
      const text=await makePrompt(req,controller.signal).catch(()=>null)
      if(!text)return fail(502,'แปลงพรอมต์ไม่สำเร็จ ตรวจ Ollama และรูปแบบข้อความ')
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'})
      return res.end(JSON.stringify({text}))
    }
    if (draft) {
      try{
        const model=await writerIdentity(controller.signal)
        const previous=req.headers['x-aigen-writer-digest']
        if(previous&&previous!==model.digest)throw Error('รุ่น Ollama เปลี่ยนระหว่างร่างบท ตรวจโมเดลก่อนดำเนินการต่อ')
        const shots=await draftShots(req,controller.signal)
        await assertWriter(model,controller.signal)
        res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'})
        return res.end(JSON.stringify({shots,model}))
      }catch(err){
        await releaseWriter().catch(()=>{})
        return fail(502,/[ก-๙]/.test(err.message)?err.message:'ตรวจสอบ Ollama และจำนวนช็อตในคำตอบ แล้วลองอีกครั้ง')
      }
    }
    const options = convert ? {} : await readOptions(req).catch(() => null)
    stillRequest=options?.output==='image.png'
    if (!options) return fail(400,'ตรวจสอบภาพและเครื่องมือที่เลือก')
    res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store','X-Accel-Buffering':'no'})
    heartbeat = setInterval(()=>report({}),15000)
    const board=options.board
    if(!board?.sourceId && (convert||options.mode||options.plan?.engine?.startsWith('wan')||options.plan?.engine==='tela')){
      if(!options.plan?.engine?.startsWith('wan'))await releaseWan()
      try{await releaseWriter()}
      catch{return report({error:'Ollama ยังไม่คืนหน่วยความจำ โปรดลองอีกครั้งใน 15 วินาที'})}
    }
    if (convert) {
      report({label:'กำลังตรวจ GPU และไฟล์ต้นฉบับ'})
      const converted=await convertModel(execute,controller.signal,report,ref)
      engines=capabilities()
      const status=await engines
      if (!(ref?status.ref:status)?.formats.includes(converted)) throw Error('Tela did not detect the converted model')
      report({converted,status})
      return
    }
    dir = await mkdtemp(join(tmpdir(),'aigen-'))
    const signal=controller.signal
    const started=performance.now()
    if(options.plan?.engine?.startsWith('wan')){
      try{await renderWan({...options,dir,signal,report})}
      catch(err){
        if(!signal.aborted)report({error:/[ก-๙]|ComfyUI HTTP/.test(err.message)?err.message:'เปิด ComfyUI ที่ 127.0.0.1:8188 แล้วตรวจโมเดล Wan ในหน้าโมเดล'})
        return
      }
    }else if(options.mode==='sdxl'){
      try{await standaloneImage(dir,options,signal,report)}
      catch(err){
        if(!signal.aborted)report({code:errorCode(err),error:err.code==='GPU_OOM'?'VRAM ไม่พอสำหรับ SDXL':err.message.startsWith('ตั้งค่า')?err.message:'ตรวจ Python, PyTorch, diffusers และไฟล์ SDXL กับ LoRA ในเครื่อง'})
        return
      }
    }else if(board?.sourceId){
      const found=await originals.attach(board.sourceId,options,dir).catch(()=>false)
      if(!found)return report({error:'ต้นฉบับหมดอายุหรือข้อมูลการสร้างเปลี่ยนไป กรุณาสร้างตอนใหม่'})
    }else{
      let adaptive=false,ram='auto'
      const requestedRam=options.plan?.ram
      if(board||options.mode||options.plan?.engine==='tela'){
        report({label:'ตรวจโมเดลและหน่วยความจำก่อนเริ่มงาน'})
        const latest=await modelStatus()
        const info=options.mode&&options.mode!=='fl'?latest.ref:latest
        const still=options.output==='image.png'
        if(!(still&&options.format==='native'?info?.nativeImage:info?.formats.includes(options.format))||!info.textEncoder||
           !(still?info.imageVae:info.videoVae)||((board?.picture.audio||options.audio)&&!info.audioVae))
          return report({code:'MODEL',error:latest.telaIssue||'ตรวจโมเดลและ VAE ที่เลือกก่อนเริ่มงาน'})
        if(options.budget==='auto'&&Number.isFinite(info.vramFreeMiB)&&!process.env.TELA_VRAM_BUDGET&&!board)
          options.budget='adaptive'
        ram=hostBudget(requestedRam,info)
        adaptive=options.budget==='adaptive'
        try{options.budget=chooseBudget(options.budget,info)}
        catch(err){return report({site:errorSite(err),code:errorCode(err),error:err.message})}
        report({memory:{vram:info.vramFreeMiB,ram:info.ramAvailableMiB,ramLimit:ram,budget:options.budget}})
      }
      if (options.image) await writeFile(join(dir,'source.png'),options.image)
      const render = options.mode ? renderH3 : options.plan.engine === 'tela' ? renderTela : renderZoom
      const run=()=>render({...options,dir,signal,report,ram,
        plan:options.plan?{...options.plan,ram}:options.plan})
      try{await run()}
      catch(err){
        // Only retry a failed Tela process, never a cancelled or manually budgeted job.
        if(!adaptive||signal.aborted||err.code!=='GPU_OOM')throw err
        const lower=fallbackBudget(options.budget)
        if(!lower)throw err
        signal.throwIfAborted()
        const fresh=await modelStatus()
        const info=options.mode&&options.mode!=='fl'?fresh.ref:fresh
        if(!Number.isFinite(info?.vramFreeMiB))throw err
        ram=hostBudget(requestedRam,info)
        const available=chooseBudget('adaptive',info)
        options.compactAttention=true
        options.budget=parseInt(available,10)<parseInt(lower,10)?available:lower
        signal.throwIfAborted()
        await rm(join(dir,options.output||'video.mp4'),{force:true})
        report({label:'VRAM ไม่พอ · ลองอีกครั้งที่ '+options.budget,
          memory:{vram:info.vramFreeMiB,ram:info.ramAvailableMiB,ramLimit:ram,budget:options.budget}})
        signal.throwIfAborted()
        await run()
      }
    }
    if(board){
      const {picture,schedule,smoothing,sourceId,retain}=board
      const {width,height}=episodeSize(picture.ratio,picture.resolution)
      const share=sourceId?0:0.85
      const generated=performance.now()
      await finishEpisode(dir,schedule,smoothing,signal,progress=>{
        report({label:'ปรับภาพ '+width+' × '+height+' · 60 fps · '+Math.floor(progress*100)+'%',
          fraction:share+(1-share)*progress,renderFraction:1})
      },picture,async raw=>{
        signal.throwIfAborted()
        if(retain&&!sourceId)source=await originals.retain(raw,options).catch(()=>null)
      })
      report({metrics:{renderMs:sourceId?0:Math.round(generated-started),finishMs:Math.round(performance.now()-generated),
        reused:!!sourceId,windows:options.plan.count}})
    }
    const output=options.output||'video.mp4'
    const {size} = await stat(join(dir,output))
    if (!size) throw Error('Empty video')
    await Promise.all(['source.png','prompt.txt','shots.json','clips.txt','input.png','input.mp4','region.png','region.mp4'].map(name=>rm(join(dir,name),{force:true})))
    controller.signal.throwIfAborted()
    if(board)report({file:episodes.add(dir,size),source})
    else report({file:handOff(dir,size,output)})
    dir = undefined
  } catch (err) {
    if (!controller.signal.aborted) {
      console.error('Video render failed',err.message)
      report({site:errorSite(err),code:errorCode(err),error:stillRequest?(err.code==='GPU_OOM'?'VRAM ไม่พอสำหรับภาพนี้ ปิดงาน GPU อื่นแล้วลองอีกครั้ง':'Tela สร้าง PNG ไม่สำเร็จ ตรวจไฟล์ Ref2VA, Image VAE และพื้นที่ว่าง'):convert?'แปลงไม่สำเร็จ ตรวจพื้นที่ว่าง สิทธิ์เขียนไฟล์และผล tela doctor ก่อนลองใหม่':'สร้างวิดีโอไม่สำเร็จ ตรวจสอบ FFmpeg หรือรัน tela doctor สำหรับโหมด AI'})
    }
  } finally {
    clearInterval(heartbeat)
    if (dir && source)await originals.drop(source.id)
    if (dir) await discard(dir)
    busy = false
    queue.kick()
    res.end()
  }
}
