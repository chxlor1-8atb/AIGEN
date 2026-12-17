import {createReadStream} from 'node:fs'
import {readFile,writeFile,rename,mkdir,rm,stat} from 'node:fs/promises'
import {join,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {execute,checkSource} from './render.mjs'
import {writer,releaseWriter,assertWriter} from './writer.mjs'
import {episodeSize} from '../public/plan.js'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {modelStatus} from './models.mjs'

import {stageConfig} from './stage-config.mjs'
import {assertStage} from './model-identity.mjs'
const driver=fileURLToPath(new URL('../tools/stage.py',import.meta.url))
const signature=bytes=>createHash('sha256').update(bytes).digest('hex')
// Read one authorized sample at a time. Bind the queue key to the same audio
// and transcript that will actually be used, even after replacing a library slot.
async function voiceSource(slot){
  const source=slot===0?await stageConfig():JSON.parse(await readFile(
    new URL('../runtime/reference/voice-'+slot+'.json',import.meta.url),'utf8'))
  const {voiceWav,voiceText}=source
  if(!isAbsolute(voiceWav)||!voiceText?.trim())throw Error('Missing voice')
  const info=await stat(voiceWav)
  if(!info.isFile()||!info.size||info.size>16*1024*1024)throw Error('Invalid sample')
  return {voiceWav,voiceText,size:info.size,stamp:[info.dev,info.ino,info.mtimeMs,info.ctimeMs].join("/")}
}
export async function voiceAvailability(){
  const available=[]
  for(let slot=0;slot<=6;slot++){
    try{await voiceSource(slot);available.push(slot)}catch{}
  }
  return available
}
// The queue key contains only {slot,voiceText,digest}. Keep sample bytes
// local to one admission, never serialize them or cache across owners.
async function voiceDigest(source,signal,target){
  const hash=createHash('sha256')
  let size=0
  async function* chunks(){
    for await(const chunk of createReadStream(source.voiceWav,{signal,end:source.size})){
      size+=chunk.length
      if(size>source.size)throw Error('ขนาดเสียงเปลี่ยนระหว่างอ่าน')
      hash.update(chunk)
      yield chunk
    }
  }
  if(target)await writeFile(target,chunks(),{flag:'wx',mode:0o600,signal})
  else for await(const chunk of chunks()){ /* hash only */ }
  if(size!==source.size)throw Error('อ่านเสียงอ้างอิงไม่ครบ')
  return hash.digest('hex')
}
export async function planVoices(board,signal){
  const samples=[],voices=[]
  let bytes=0,remaining=2*1024**2
  for(const slot of new Set(board.speakers||[0])){
    try{
      const source=await voiceSource(slot)
      const {size,voiceText}=source
      let data
      if(size<=remaining){
        data=await readFile(source.voiceWav,{signal})
        if(data.length!==size)throw Error('Changed sample')
        remaining-=size
      }
      const digest=data?signature(data):await voiceDigest(source,signal)
      voices.push({slot,voiceText,digest})
      samples.push({source,data,slot,digest})
      bytes+=size
    }catch{
      signal?.throwIfAborted()
      throw Error('ตรวจ WAV ไม่เกิน 16 MiB และข้อความของช่องเสียง '+slot+' ในคลังโมเดล')
    }
  }
  async function snapshot(dir){
    for(const {source,data,slot,digest} of samples){
      signal?.throwIfAborted()
      const current=await voiceSource(slot)
      const changed='เสียงเปลี่ยนไป กรุณาเข้าคิวใหม่'
      if(current.voiceText!==source.voiceText||current.voiceWav!==source.voiceWav||
         current.size!==source.size||current.stamp!==source.stamp)throw Error(changed)
      const target=join(dir,'reference-'+slot+'.wav')
      if(data)await writeFile(target,data,{flag:'wx',mode:0o600,signal})
      else if(await voiceDigest(source,signal,target)!==digest)throw Error(changed)
    }
  }
  return {voices,bytes,snapshot}
}
async function config(hasOpening=false,snapshot=false,manual=false){
  const c=await stageConfig()
  if(!manual&&!writer)throw Error('เลือกโมเดลเขียนบทในหน้าคลังโมเดลก่อน')
  const imageKeys=['imagePython','sdxl']
  const generateImage=!hasOpening&&imageKeys.some(key=>c[key])
  for(const key of [...(generateImage?imageKeys:[]),'voicePython','syncPython','scalePython','cosyRepo','cosyModel',...(snapshot?[]:['voiceWav']),'syncRepo','syncConfig','syncCheckpoint','upscaler']){
    if(!isAbsolute(c[key]||'')||!await stat(c[key]).catch(()=>null))throw Error('ตรวจพาธ '+key+' ใน pipeline.local.json')
  }
  if(!snapshot&&!c.voiceText?.trim())throw Error('ต้องมีข้อความถอดเสียง voiceText')
  return {...c,generateImage}
}
export async function pipelineStatus(hasOpening=false,manual=true){
  try{
    await config(true,false,manual)
    if(hasOpening)return {configured:true}
    try{return {configured:true,generateImage:(await config(false,false,manual)).generateImage}}
    catch{return {configured:true,imageIssue:true}}
  }
  catch(err){return {configured:false,issue:/[ก-๙]/.test(err.message)&&!err.code?err.message:'ตั้งค่า pipeline.local.json และโมเดลก่อน'}}
}
export async function waitForGpu(signal,inspect=modelStatus){
  for(let i=0;i<20;i++){
    signal.throwIfAborted()
    const info=await inspect()
    if(info.telaIssue)throw Error(info.telaIssue)
    if(Number.isFinite(info.vramFreeMiB)&&info.vramFreeMiB>=4096)return info
    await new Promise(r=>setTimeout(r,1000))
  }
  throw Error('VRAM ว่างไม่ถึง 4 GiB หรืออ่านค่าไม่ได้ พักโมเดลอื่นแล้วกดทำต่อ')
}

async function script(board,signal){
  const lines=[]
  try{
    for(let i=0;i<board.prompts.length;i+=4){
      const scenes=board.prompts.slice(i,i+4).map((prompt,k)=>{
        const s=board.schedule.shots[i+k]
        return {prompt,provided:board.dialogue?.[i+k],speaker:board.speakers?.[i+k]||0,maxChars:Math.floor(Math.min(s.frames,board.schedule.target-s.start)/8)}
      })
      if(scenes.every(s=>s.provided?.zh&&s.provided.th)){
        lines.push(...scenes.map(s=>s.provided))
        continue
      }
      const res=await fetch('http://127.0.0.1:11434/api/chat',{
        method:'POST',headers:{'content-type':'application/json'},signal:AbortSignal.any([signal,AbortSignal.timeout(240000)]),
        body:JSON.stringify({model:writer,...(writer.startsWith('qwen3:')?{think:false}:{}),stream:false,keep_alive:'15s',options:{num_ctx:4096,num_predict:900},
          format:{type:'object',properties:{lines:{type:'array',items:{type:'object',properties:{zh:{type:'string'},th:{type:'string'}},required:['zh','th']},minItems:scenes.length,maxItems:scenes.length}},required:['lines']},
          messages:[{role:'system',content:'เขียนบทพูดภาษาจีน zh และคำแปลไทย th ตามลำดับช็อต ช็อตละหนึ่งประโยค จีนไม่เกิน maxChars ห้ามเพิ่มเหตุการณ์ใหม่ ใช้ provided ตามเดิมและแปลเพื่อเติมช่องที่ว่าง รักษาบุคลิกตาม speaker ตอบ JSON lines'},
            {role:'user',content:JSON.stringify({previous:lines.at(-1),scenes})}]})
      })
      if(!res.ok)throw Error('Ollama สร้างบทไม่ได้')
      const batch=JSON.parse((await res.json()).message.content).lines
      if(!Array.isArray(batch)||batch.length!==scenes.length||batch.some(l=>!l.zh?.trim()||!l.th?.trim()||l.zh.length>120||l.th.length>300))throw Error('บทพูดไม่ครบตามจำนวนช็อต')
      for(const [k,line] of batch.entries()){
        const preset=scenes[k].provided
        lines.push({zh:preset?.zh||line.zh,th:preset?.th||line.th})
      }
    }
    return lines
  }finally{
    await releaseWriter(true)

  }
}

async function runStage(python,stage,dir,args,signal,notify){
  const command=[driver,stage,dir,...args]
  try{
    await execute(python,command,signal,()=>{})
  }catch(err){
    if(!['image','voice','sync'].includes(stage)||err.code!=='GPU_OOM'||signal.aborted)throw err
    if(stage==='sync')await rm(join(dir,'sync-out.mp4'),{force:true})
    notify({image:'SDXL · VRAM ไม่พอ ลองใหม่ด้วยไทล์เล็กและแบ่ง Attention',
      voice:'CosyVoice · VRAM ไม่พอ ลองใหม่โดยทยอยรับเสียง',
      sync:'LatentSync · VRAM ไม่พอ ลองใหม่โดยแบ่งภาพใน VAE'}[stage])
    signal.throwIfAborted()
    await execute(python,[...command,'--compact'],signal,()=>{})
  }
}

// Each Python invocation owns one model. execute resolves only after process close.
export async function preparePipeline({dir,job,input,signal,commit,progress,cool},hashFile){
  const c=await config(!!input.image||!!job['scene.png'],!!input.voices,!!job['dialogue.json']||!!input.board.dialogue?.every(line=>line.zh&&line.th)),{board,plan}=input
  const path=name=>join(dir,name)
  // Python stages only need CUDA memory, not an installed FL2VA checkpoint.
  const probe=async()=>{
    try{
      const {stdout}=await promisify(execFile)('nvidia-smi',['--query-gpu=memory.free','--format=csv,noheader,nounits','-i','0'],{windowsHide:true,timeout:2500,signal})
      const free=Number(stdout.trim())
      if(Number.isFinite(free))return {vramFreeMiB:free}
    }catch{signal.throwIfAborted()}
    const info=await modelStatus()
    return {vramFreeMiB:info.vramFreeMiB}
  }
  const run=async(stage,label,...args)=>{
    if(stage!=='scale')await cool()
    progress(label,undefined,stage)
    if(stage!=='scale')await waitForGpu(signal,probe)
    await assertStage(input,stage)
    try{await runStage(c[stage+'Python'],stage,dir,args,signal,msg=>progress(msg,undefined,stage))}
    catch(err){if(signal.aborted||err.code==='GPU_OOM')throw err;throw Error(label+' ไม่สำเร็จ ตรวจไฟล์ stage-error.log ในโฟลเดอร์งาน')}
    signal.throwIfAborted()
    await assertStage(input,stage)
  }
  const save=async(name,produce)=>{
    const file=path(name)
    if(job[name]){
      if(await hashFile(file,signal)!==job[name])throw Error('ไฟล์ขั้นตอนเสียหาย '+name)
      return
    }
    await produce(file)
    await commit({[name]:await hashFile(file,signal)})
  }
  await releaseWriter()
  await save('dialogue.json',async file=>{
    if(board.dialogue?.every(line=>line.zh&&line.th)){
      await writeFile(file,JSON.stringify(board.dialogue))
      return
    }
    await cool()
    progress('1/5 · เขียนบทจีนและไทย',undefined,'writer')
    await waitForGpu(signal,probe)
    await assertWriter(input.dialogueWriter,signal)
    const lines=await script(board,signal)
    await assertWriter(input.dialogueWriter,signal)
    await writeFile(file,JSON.stringify(lines))
  })
  if(!input.image&&(job['scene.png']||c.generateImage)){
    await save('scene.png',()=>run('image','2/5 · SDXL + Donghua LoRA'))
    input.image=await readFile(path('scene.png'))
  }
  return async()=>{
    const {schedule,picture}=board
    const ff=args=>execute('ffmpeg',['-nostdin','-y','-v','error','-threads','2',...args],signal,()=>{})
    await save('voice.wav',async()=>{
      for(const {slot,digest} of input.voices||[]){
        if(await hashFile(path('reference-'+slot+'.wav'),signal)!==digest)throw Error('เสียงอ้างอิงในคิวเสียหาย กรุณาสร้างงานใหม่')
      }
      await run('voice','4/5 · CosyVoice 3')
      await commit({cues:await hashFile(path('cues.json'),signal)})
    })
    // Only discard temporary line audio after the completed WAV is committed.
    await rm(path('voice-parts'),{recursive:true,force:true}).catch(()=>{})
    const parts=path('synced')
    await mkdir(parts,{recursive:true})
    const names=[]
    for(const [i,s] of schedule.shots.entries()){
      const n=Math.min(s.frames,schedule.target-s.start)
      const name=i+'-'+job.hashes[i]+'.mp4'
      names.push('file synced/'+name+'\nduration '+(n/24).toFixed(9)+'\n')
      const dest=join(parts,name)
      if(job.sync?.[i]===name&&await stat(dest).catch(()=>null))continue
      const old=job.sync?.[i]
      const raw=path('sync-out.mp4')
      await rm(raw,{force:true})
      await ff(['-i',join(dir,'clips',name),'-vf','fps=25','-an','-c:v','libx264','-crf','14','-threads','2',path('sync-in.mp4')])
      await ff(['-ss',String(s.start/24),'-i',path('voice.wav'),'-t',String(s.frames/24),'-ar','16000',path('line.wav')])
      await run('sync','4/5 · LatentSync ช็อต '+(i+1)+' / '+schedule.shots.length)
      const temp=path('sync-temp.mp4')
      await ff(['-i',raw,'-an','-vf','fps=24,tpad=stop_mode=clone:stop=2,scale='+plan.width+':'+plan.height,'-frames:v',String(n),'-c:v','libx264','-crf','14','-threads','2',temp])
      await checkSource(temp,n,n/24,false,signal)
      await rename(temp,dest)
      await commit({sync:{...job.sync,[i]:name}})
      if(old&&old!==name&&/^\d+-[a-f0-9]{64}\.mp4$/.test(old))await rm(join(parts,old),{force:true})
    }
    await writeFile(path('sync.ffconcat'),'ffconcat version 1.0\n'+names.join(''))
    const size=episodeSize(picture.ratio,picture.resolution)
    const key=signature(JSON.stringify(names))
    await Promise.all(['sync-in.mp4','sync-out.mp4','line.wav','silent.mp4'].map(name=>rm(path(name),{force:true})))
    const scaled=path('scaled.mp4')
    if(job.scaledKey!==key||!await stat(scaled).catch(()=>null)){
      await run('scale','5/5 · ขยายภาพแบบแบ่งไทล์',String(size.width),String(size.height))
      await checkSource(path('scaled-next.mp4'),schedule.target,schedule.seconds,false,signal)
      await rename(path('scaled-next.mp4'),scaled)
      await commit({scaledKey:key})
    }
    // The final encoder consumes scaled.mp4 and the original PCM track directly.
  }
}

export async function componentStatus(){
  const groups={
    'SDXL':['imagePython','sdxl'],
    'Donghua LoRA (เสริม)':['lora'],
    'CosyVoice 3':['voicePython','cosyRepo','cosyModel','voiceWav','voiceText'],
    'LatentSync':['syncPython','syncRepo','syncConfig','syncCheckpoint'],
    'SPAN ONNX':['scalePython','upscaler']
  }
  const c=await stageConfig().catch(()=>null)
  const result={}
  for(const [name,keys] of Object.entries(groups)){
    const missing=[]
    for(const key of keys){
      const value=c?.[key]
      if(typeof value!=='string'||!value.trim()||(key!=='voiceText'&&
        (!isAbsolute(value)||!await stat(value).catch(()=>null))))missing.push(key)
    }
    result[name]=missing
  }
  return result
}

export async function standaloneImage(dir,options,signal,report){
  const missing=(await componentStatus()).SDXL
  if(missing.length)throw Error('ตั้งค่า pipeline.local.json ให้ครบ · '+missing.join(', '))
  const cfg=await stageConfig()
  const [width,height]=[[1152,648],[1024,1024],[648,1152]][options.ratio]
  await writeFile(join(dir,'input.json'),JSON.stringify({
    plan:{width,height},board:{prompts:[options.prompt],seed:options.seed}
  }))
  try{
    report({label:cfg.lora?'กำลังสร้างภาพด้วย SDXL และ LoRA ในเครื่อง':'กำลังสร้างภาพด้วย SDXL ในเครื่อง'})
    await runStage(cfg.imagePython,'image',dir,[],signal,label=>report({label}))
    await rename(join(dir,'scene.png'),join(dir,'image.png'))
  }finally{
    await rm(join(dir,'input.json'),{force:true})
  }
}
