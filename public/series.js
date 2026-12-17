import {shotStrip} from './shot-strip.js'
import {splitBook} from './manuscript.js'
import {initContinuity} from './continuity.js'
import {openSeries} from './storage.js'
import {shotId,shotDirection,hasShotData,setShotDirection,previewTiming} from './shot-timing.js'
import {episodePlan,episodeSize,timecode,windowCount} from './plan.js'
import {memoryBefore,newProject,originalSeries,validateProject,endingFor,beats,boardFor,shotText,context,writerContext,assess,cueSheet} from './story.js'
import {engineSummary,fillFormats,readEvents,queueChoices} from './models.js'
import {renderVideo,openingPNG} from './video.js'
import {initQueue,enqueue,refresh,pendingJobs,reviewBeforeNext} from './jobs.js'

const $=id=>document.getElementById(id)
const key='aigen.series.v1'
const globalFields=['title','hero','style','rules','seed']
const episodeFields=['arc','place','event','fact','gain','advance','use','receive']
let project=newProject(), index=0, schedule, current, movie
let original,sourceTimer,renderedEpisode,timingUndo
let status={telaIssue:'กำลังตรวจสอบ Tela',formats:[]}
const ep=()=>project.episodes[index]
const locked=()=>index<project.approved
const names=['เปิดฉาก','จุดเปลี่ยน','ส่งต่อ']
const duration=()=>episodePlan(ep().seconds,ep().cadence)
let firstLoadError=false,library,saveSequence=0
let savedJobs=[]
try {
  library=await openSeries()
  $('previousBackup').hidden=!library.hasPrevious
  if(library.project){project=validateProject(library.project);library.project=null}
  else {
    const raw=localStorage.getItem(key)
    if(raw)project=validateProject(JSON.parse(raw))
  }
  index=Math.min(project.approved,project.episodes.length-1)
}catch(err){
  window.aigenError('เปิดฐานข้อมูล',err)
  firstLoadError=true
  $('stored').textContent='เปิดที่เก็บข้อมูลไม่ได้ โปรดสำรองก่อนแก้ไข'
}

async function persist(changed,replace=false){
  const seq=++saveSequence
  try {
    if(firstLoadError||!library)throw Error()
    if(changed===undefined)validateProject(project)
    else validateProject({...project,reference:'',approved:0,episodes:[project.episodes[changed]]})
    $('stored').textContent='กำลังบันทึก…'
    const owner=project
    await library.save(owner,changed,replace)
    if(changed===undefined)owner.episodes.forEach((e,i)=>{if(owner!==project||i!==index)library.release(e)})
    else if(owner===project && changed!==index)library.release(owner.episodes[changed])
    if(seq===saveSequence)$('stored').textContent='บันทึกในเบราว์เซอร์แล้ว'
    return seq===saveSequence
  }catch(err){
    window.aigenError('บันทึกบท',err)
    if(seq===saveSequence)$('stored').textContent='บันทึกไม่สำเร็จ ดาวน์โหลด JSON ก่อนโหลดหน้าใหม่'
  }
}
function feedback(label){
  $('notice').hidden=false
  $('phase').textContent=label
  $('progress').hidden=!current
  $('stop').textContent=current?'ยกเลิก':'ปิด'
}
function download(name,value){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(value instanceof Blob?value:typeof value==='string'?new Blob([value],{type:'application/x-subrip;charset=utf-8'}):new Blob([JSON.stringify(value,null,2)],{type:'application/json'}))
  link.download=name
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}

initContinuity(()=>project,async i=>{
  await openEpisode(i)
  if(index===i)$('episode').scrollIntoView()
},download)
function navigation(){
  const {episodes,approved}=project
  $('jumpNumber').max=episodes.length
  $('count').textContent=approved+' / '+episodes.length
  $('done').max=episodes.length
  $('done').value=approved
  const group=Math.floor(index/10)*10
  $('arcList').replaceChildren()
  for(let i=0;i<episodes.length;i+=10){
    $('arcList').add(new Option((i+1)+'–'+Math.min(i+10,episodes.length)+' · '+episodes[i].arc,i))
  }
  $('arcList').value=group
  $('episodes').replaceChildren()
  for(let i=group;i<Math.min(episodes.length,group+10);i++){
    const button=document.createElement('button')
    button.textContent=(i<approved?'✓ ':'')+(i+1)
    button.classList.toggle('active',i===index)
    button.classList.toggle('reviewed',i<approved)
    button.setAttribute('aria-label','ตอน '+(i+1)+(i<approved?' อนุมัติแล้ว':''))
    if(i===index)button.setAttribute('aria-current','true')
    button.onclick=()=>openEpisode(i)
    $('episodes').append(button)
  }
  $('prev').disabled=!index
  $('next').disabled=index+1===episodes.length
  $('append').disabled=episodes.length>=500
  $('resume').disabled=approved===episodes.length
}
$('jump').onsubmit=async event=>{
  event.preventDefault()
  const target=$('jumpNumber').valueAsNumber-1
  await openEpisode(target)
  if(index===target){
    $('jump').reset()
    $('episode').scrollIntoView()
  }
}
$('scrubber').oninput=()=>{
  $('shotList').selectedIndex=$('scrubber').valueAsNumber-1
  showShot()
}
$('memoryPanel').ontoggle=showMemory
$('memoryQuery').oninput=showMemory
function showMemory(){
  if(!$('memoryPanel').open)return
  const all=memoryBefore(project,index)
  const query=$('memoryQuery').value.trim().toLowerCase()
  const matches=query?all.filter(c=>c.key.toLowerCase().includes(query)||c.value.toLowerCase().includes(query)):all
  const before=matches.slice(0,80)
  $('memoryCount').textContent='แสดง '+before.length+' จาก '+matches.length+' หัวข้อที่พบ'
  const required=ep().requires||[]
  const options=before.filter(c=>!required.some(item=>item.key===c.key))
  $('requiredKey').replaceChildren(...options.map(c=>new Option(c.key+' · '+c.value,c.key)))
  $('pinFact').disabled=!options.length||required.length>=12
  $('requirements').replaceChildren()
  for(const {key,value} of required){
    const active=all.find(c=>c.key===key)
    const row=document.createElement('p')
    row.textContent=(active?.value===value?'✓ ':'⚠ ')+key+' · '+value+' '
    const remove=document.createElement('button')
    remove.type='button'
    remove.textContent='เลิกผูก'
    remove.onclick=()=>{
      if(locked())return
      ep().requires=required.filter(c=>c.key!==key)
      showMemory()
      record()
    }
    row.append(remove)
    $('requirements').append(row)
  }
  $('pastKeys').replaceChildren(...before.map(({key})=>new Option(key,key)))
  const changes=ep().memory||[]
  const box=$('memoryList')
  box.replaceChildren()
  const row=(text,remove)=>{
    const p=document.createElement('p')
    p.textContent=text
    if(remove){
      const b=document.createElement('button')
      b.type='button'
      b.textContent='ยกเลิกการเปลี่ยน'
      b.onclick=remove
      p.append(' ',b)
    }
    box.append(p)
  }
  for(const {key,value} of changes)row('จบตอนนี้ · '+key+' → '+(value||'เลิกใช้'),()=>{
    if(locked())return
    ep().memory=changes.filter(c=>c.key!==key)
    showMemory()
    record()
  })
  for(const {key,value,episode} of before)row('จากตอน '+episode+' · '+key+' — '+value)
  if(!before.length&&!changes.length)row('ยังไม่มีข้อมูลข้ามตอน')
}
$('pinFact').onclick=()=>{
  if(locked())return
  const selected=memoryBefore(project,index).find(c=>c.key===$('requiredKey').value)
  if(!selected)return
  const required=(ep().requires??=[])
  if(required.length>=12||required.some(c=>c.key===selected.key))return
  required.push({key:selected.key,value:selected.value})
  showMemory()
  record()
}
$('memorySave').onclick=()=>{
  if(locked())return
  const key=$('memoryKey').value.trim(),value=$('memoryValue').value.trim()
  const changes=(ep().memory||[]).filter(c=>c.key!==key)
  if(!key||key.includes('|')||value.includes('|')||changes.length>=12)
    return feedback('ใส่ชื่อหัวข้อ ไม่ใช้ | และบันทึกได้สูงสุด 12 หัวข้อต่อตอน')
  if(!value&&!memoryBefore(project,index).some(c=>c.key===key))
    return feedback('กรอกสถานะ หรือเลือกหัวข้อเดิมที่ต้องการเลิกใช้')
  ep().memory=[...changes,{key,value}]
  $('memoryKey').value=$('memoryValue').value=''
  showMemory()
  record()
}

const castKeys=['name','face','hair','outfit','body','history','relation']
const castInput=key=>$('cast'+key[0].toUpperCase()+key.slice(1))
let portrait=''
function editCast(){
  const entry=project.cast?.[Number($('castEdit').value)]
  for(const key of castKeys)castInput(key).value=entry?.[key]||''
  portrait=entry?.photo||''
  $('castPhoto').value=''
  $('castNotice').textContent=''
  showPortrait()
}
function showPortrait(){
  $('castThumb').hidden=$('castClear').hidden=!portrait
  if(portrait)$('castThumb').src=portrait
  else $('castThumb').removeAttribute('src')
}
function castMenu(selected=0){
  const list=project.cast||[]
  $('castCount').textContent=list.length+' / 6'
  $('castFields').disabled=project.approved>0
  const options=()=>list.map((c,i)=>new Option(c.name,i))
  $('castEdit').replaceChildren(...options())
  if(list.length<6&&!project.approved)$('castEdit').add(new Option('+ เพิ่มตัวละคร',list.length))
  $('castEdit').selectedIndex=Math.min(selected,$('castEdit').options.length-1)
  $('castShot').replaceChildren(new Option('เฉพาะตัวเอก',''),...options())
  $('castShot').disabled=locked()||!list.length
  editCast()
}
$('castEdit').onchange=editCast
$('castClear').onclick=()=>{portrait='';$('castPhoto').value='';showPortrait()}
$('castPhoto').onchange=async()=>{
  const file=$('castPhoto').files[0]
  if(!file)return
  try{
    const image=await createImageBitmap(file)
    const scale=Math.min(1,512/Math.max(image.width,image.height))
    const canvas=cover(image,Math.max(1,Math.round(image.width*scale)),Math.max(1,Math.round(image.height*scale)))
    image.close()
    if($('castPhoto').files[0]!==file)return
    const data=canvas.toDataURL('image/jpeg',.85)
    if(data.length>400000)throw Error()
    portrait=data
    showPortrait()
  }catch{$('castNotice').textContent='อ่านภาพไม่ได้ กรุณาเลือกไฟล์ที่เล็กลง'}
}
$('castSave').onclick=async()=>{
  if(project.approved)return
  const slot=$('castEdit').selectedIndex
  if(slot<0||slot>=6)return
  const cast=(project.cast||[]).slice()
  cast[slot]={...Object.fromEntries(castKeys.map(key=>[key,castInput(key).value.trim()])),photo:portrait}
  try{validateProject({...project,cast})}
  catch{$('castNotice').textContent='กรอกชื่อที่ไม่ซ้ำและหลีกเลี่ยงเครื่องหมาย |';return}
  project.cast=cast
  clearSource()
  castMenu(slot)
  showShot()
  update()
  $('castNotice').textContent='อัปเดตในเรื่องแล้ว เลือกตัวละครในช็อตที่ต้องการ'
  await persist()
}
$('castShot').onchange=()=>{
  if(locked())return
  const episode=ep(),key=shotId(episode,$('shotList').selectedIndex)
  episode.castIds??={}
  if($('castShot').value==='')delete episode.castIds[key]
  else episode.castIds[key]=Number($('castShot').value)
  record(true)
}

function writeSpeech(){
  if(locked())return
  const episode=ep(),key=shotId(episode,$('shotList').selectedIndex)
  const slot=Number($('shotSpeaker').value),zh=$('lineZh').value.trim(),th=$('lineTh').value.trim()
  episode.speech??={}
  const delivery=$('delivery').value
  if(slot||zh||th||delivery!=='neutral')episode.speech[key]={slot,zh,th,delivery}
  else delete episode.speech[key]
  record(true)
}
$('delivery').onchange=$('shotSpeaker').onchange=writeSpeech
$('lineZh').oninput=$('lineTh').oninput=writeSpeech
const strip=shotStrip(()=>({episode:ep(),shots:schedule?.shots,target:schedule?.target,
  cast:project.cast,reference:project.reference,k:$('shotList').selectedIndex,locked:locked()}),
  i=>{$('shotList').selectedIndex=i;showShot()},
  i=>{$('shotList').selectedIndex=i;showShot();record(true)})
function monitorShot(k,parts){
  const shot=schedule.shots[k]
  if(!shot)return
  const episode=ep(),slot=episode.castIds?.[shotId(episode,k)]
  const castPhoto=project.cast?.[slot]?.photo
  const photo=castPhoto||project.reference
  const img=$('shotPhoto')
  if(photo){
    if(img.getAttribute('src')!==photo)img.src=photo
  }else img.removeAttribute('src')
  img.hidden=!photo
  $('frameKind').textContent=castPhoto?'ภาพตัวละคร':photo?'ภาพเปิดเรื่อง':'ภาพประกอบ · ยังไม่มีภาพอ้างอิง'
  $('frameInfo').textContent='EP '+String(index+1).padStart(2,'0')+'  /  '+timecode(Math.floor(shot.start/24))
  $('frameIndex').textContent='ช็อต '+(k+1)+' / '+schedule.shots.length
  $('shotBack').disabled=k===0
  $('shotNext').disabled=k===schedule.shots.length-1
  $('playhead').style.width=100*Math.min(1,(shot.start+shot.frames)/schedule.target)+'%'
  $('frameStory').textContent=[names[shot.part],parts[shot.part],shotDirection(episode,k)].filter(Boolean).join(' · ')
}
for(const [id,step] of [['shotBack',-1],['shotNext',1]]){
  $(id).onclick=()=>{
    const next=$('shotList').selectedIndex+step
    if(!schedule.shots[next])return
    $('shotList').selectedIndex=next
    showShot()
    const player=$('result').querySelector('video')
    if(!$('result').hidden&&player.readyState>=1){
      player.pause()
      player.currentTime=schedule.shots[next].start/24
    }
  }
}
function showShot(){
  strip.render()
  const k=$('shotList').selectedIndex
  const size=schedule.shots.length
  $('scrubber').max=size
  $('scrubber').disabled=size<=1
  $('scrubber').value=k+1
  $('shotPosition').textContent='ช็อต '+(k+1)+' / '+size
  $('castShot').value=ep().castIds?.[shotId(ep(),k)]??''
  const speech=ep().speech?.[shotId(ep(),k)]
  $('speechFields').disabled=locked()
  $('shotSpeaker').value=speech?.slot??0
  $('delivery').value=speech?.delivery||'neutral'
  $('lineZh').value=speech?.zh||''
  $('lineTh').value=speech?.th||''
  const shot=schedule.shots[k]
  $('speechTip').textContent='แนะนำไม่เกิน '+Math.floor(Math.min(shot.frames,schedule.target-shot.start)/8)+' ตัวอักษรจีน · AI เติมช่องว่างให้ ตั้งค่าเสียงที่มีสิทธิ์ใช้ในคลังโมเดล'
  $('direction').value=shotDirection(ep(),k)||''
  showUnmatched()
  monitorShot(k,beats(project,index))
  $('prompts').textContent=shotText(project,index).prompt(schedule.shots[k],k)
}
function timeline(){
  schedule=duration()
  const {seconds,shots}=schedule
  const total=project.episodes.reduce((n,e)=>n+e.seconds,0)
  $('cutTime').textContent='EP '+String(index+1).padStart(2,'0')+'  /  '+timecode(seconds)
  $('timingInfo').textContent=timecode(seconds)+' · '+shots.length+' ช็อต · ทั้งเรื่อง '+timecode(total)
  showPicture()
  showWindows()
  const selected=Math.max(0,$('shotList').selectedIndex)
  $('shotList').replaceChildren(...shots.map(({start,part},i)=>
    new Option((i+1)+' · '+timecode(Math.floor(start/24))+' · '+names[part],i)))
  $('shotList').selectedIndex=Math.min(selected,shots.length-1)
  showShot()
}
function timingOK(){
  const m=$('minutes').valueAsNumber,s=$('remainder').valueAsNumber
  return Number.isInteger(m)&&Number.isInteger(s)&&m>=0&&s>=0&&s<60&&m*60+s>=5&&m*60+s<=10800
}
function issues(state=assess(project,index),text=shotText(project,index,state)){
  const errors=state.errors.slice()
  if(!timingOK())errors.unshift('ระบุช่วงเวลา 0:05 ถึง 180:00 วินาทีในช่องหลังต้องอยู่ระหว่าง 0 ถึง 59')
  if(globalFields.some(k=>String(project[k]).trim()==='')||!Number.isInteger(project.seed)||project.seed<0||project.seed>999999999)
    errors.push('ตรวจข้อมูลตัวละคร กฎเรื่อง และ seed')
  if([...globalFields.map(k=>project[k]),...episodeFields.map(k=>ep()[k]),...ep().shots,...Object.values(ep().directions)]
    .some(s=>String(s).includes('|')))errors.push('ใช้ข้อความธรรมดาโดยไม่มีเครื่องหมาย |')
  if(text.invalid(schedule.shots))
    errors.push('คำสั่งต้องไม่ขึ้นต้นด้วย @ และยาวได้สูงสุด 1,500 ตัวอักษร')
  return errors
}

let inventory=[]
let lastState,lastEpisode
const editSamples=[]
function update(textOnly=false){
  $('name').textContent=project.title
  $('arcTitle').textContent=ep().arc
  // Only prompt and camera edits can reuse inventory, points and validation state.
  const state=textOnly&&lastEpisode===ep()?lastState:assess(project,index)
  lastEpisode=ep()
  lastState=state
  const {before,after}=state
  const text=shotText(project,index,state)
  $('level').textContent='ขั้น '+before.level+' → '+after.level
  $('points').textContent='แต้ม '+before.points+' → '+after.points
  $('items').textContent=after.items.join(' · ')||'ยังไม่มีของติดตัว'
  $('inventory').textContent='ของสะสมหลังจบตอน ('+after.items.length+')'
  if(before.items.length!==inventory.length || before.items.some((item,i)=>item!==inventory[i])){
    inventory=before.items
    $('bag').replaceChildren(...inventory.map(item=>new Option(item,item)))
  }
  const fallback=beats(project,index)
  for(let j=0;j<3;j++)$('s'+j).placeholder=fallback[j]
  const k=$('shotList').selectedIndex
  monitorShot(k,fallback)
  $('prompts').textContent=text.prompt(schedule.shots[k],k)
  const errors=issues(state,text)
  $('conflicts').textContent=errors.slice(0,3).join('\n')
  $('approve').disabled=!locked()&&(!!errors.length||index!==project.approved)
  $('approve').textContent=locked()?'ปลดล็อกเพื่อแก้ไข':'อนุมัติตอนนี้'
  $('review').textContent=locked()?'อนุมัติแล้ว · หากแก้ไข ต้องตรวจตอนนี้และตอนหลังอีกครั้ง':
    index>project.approved?'แบบร่าง · ตรวจตอน '+(project.approved+1)+' ก่อนอนุมัติตอนนี้':'อนุมัติแล้วจะล็อกข้อมูลเรื่องและเปิดตอนถัดไป'
  timingButtons()
  $('srt').disabled=$('exportShots').disabled=!!errors.length
  let remaining=0
  for(let i=0;i<schedule.shots.length;i++)if(!shotDirection(ep(),i)?.trim())remaining++
  $('attachDirection').disabled=locked()||!ep().shotTiming?.unmatched.length||hasShotData(ep(),k)
  $('detailsCount').textContent='กำกับแล้ว '+(schedule.shots.length-remaining)+' / '+schedule.shots.length+' ช็อต · AI เติมเฉพาะช่องว่าง ครั้งละไม่เกิน 6 ช็อต'
  $('breakdown').disabled=!remaining||locked()||!!errors.length||!status.writer
  $('draft').disabled=!status.writer||locked()||!!errors.length
  const ready=status.smoothModes?.includes($('smoothing').value)
  $('create').disabled=!!status.telaIssue||!!errors.length||!ready
  $('enqueue').disabled=queueUnavailable()||!!errors.length||!ready
  showRange()
  $('reexport').disabled=!!errors.length||!ready
  $('videoHint').textContent=status.telaIssue||(!ready?'ต้องใช้ ffprobe และ FFmpeg พร้อม libx264, tpad และฟิลเตอร์เพิ่มเฟรม':'ระบบส่งเฟรมท้ายต่อไปยังช็อตถัดไป เปิดหน้านี้ไว้จนเสร็จ')
  return errors
}

async function openEpisode(i){
  const next=project.episodes[i]
  if(!next)return
  if(library&&!library.hasDetails(next)){
    document.querySelector('main').inert=true
    try{
      await library.load(next,i)
      validateProject({...project,reference:'',approved:0,episodes:[next]})
    }catch(err){
      feedback(err.message||'อ่านตอนนี้ไม่ได้')
      return
    }finally{document.querySelector('main').inert=false}
  }
  if(i!==index && ep())library?.release(ep())
  index=i
  showDraftModel()
  $('fromEpisode').max=$('toEpisode').max=project.episodes.length
  $('fromEpisode').value=index+1
  $('toEpisode').value=Math.min(index+3,project.episodes.length)
  $('previousJob').value=''
  showPrevious()
  $('result').hidden=renderedEpisode!==ep()
  if($('result').hidden)document.querySelector('video').pause()
  showSource()
  navigation()
  const e=ep()
  for(const k of globalFields)$(k).value=project[k]
  for(const k of episodeFields){
    if(k==='advance')$(k).checked=e[k]
    else $(k).value=e[k]
  }
  for(let j=0;j<3;j++)$('s'+j).value=e.shots[j]
  resetTimingFields()
  $('bookPart').hidden=!ep().manuscript
  $('bookText').textContent=ep().manuscript||''
  $('number').textContent='ตอนที่ '+(i+1)+(locked()?' · อนุมัติแล้ว':' · ร่าง')
  $('prior').textContent=i?endingFor(project.episodes[i-1]):'เริ่มต้นที่ขั้น 1 · 0 แต้ม'
  $('canon').disabled=project.approved>0
  castMenu()
  $('memoryQuery').value=$('memoryKey').value=$('memoryValue').value=''
  showMemory()
  for(const k of ['timing','script','shots','direction'])$(k).disabled=locked()
  $('avatar').hidden=$('remove').hidden=!project.reference
  if(project.reference)$('avatar').src=project.reference
  else $('avatar').removeAttribute('src')
  $('shotList').selectedIndex=0
  strip.reset()
  timeline()
  update()
}

function record(textOnly=false){
  const start=performance.now()
  strip.render()
  timingUndo=null
  if(original)clearSource()
  if(!update(textOnly).length)persist(index)
  else {library?.dirty(ep());saveSequence++;$('stored').textContent='มีข้อขัดแย้ง · ยังไม่บันทึก'}
  editSamples.push(performance.now()-start)
  if(editSamples.length>100)editSamples.shift()
  if(editSamples.length%10===0){
    const ordered=[...editSamples].sort((a,b)=>a-b)
    $('editSpeed').textContent='เวลาประมวลผลการแก้ไข P95 · '+ordered[Math.ceil(ordered.length*.95)-1].toFixed(1)+' ms · '+ordered.length+' ครั้งล่าสุด'
  }
}
for(const k of globalFields)$(k).oninput=()=>{
  project[k]=k==='seed'?$(k).valueAsNumber:$(k).value
  if(k==='title'||k==='seed')showPrevious()
  record()
}
for(const k of episodeFields)$(k).oninput=()=>{
  ep()[k]=k==='advance'?$(k).checked:k==='gain'?$(k).valueAsNumber:$(k).value
  if(k==='arc')navigation()
  record()
}
for(let j=0;j<3;j++)$('s'+j).oninput=()=>{
  ep().shots[j]=$('s'+j).value
  record(true)
}
$('direction').oninput=()=>{
  setShotDirection(ep(),$('shotList').selectedIndex,$('direction').value)
  record(true)
}
$('shotList').onchange=showShot
$('arcList').onchange=()=>openEpisode(Number($('arcList').value))
$('prev').onclick=()=>openEpisode(index-1)
$('next').onclick=()=>openEpisode(index+1)
$('resume').onclick=()=>openEpisode(project.approved)
$('append').onclick=()=>{
  project.episodes.push({arc:ep().arc,place:ep().place,seconds:ep().seconds,cadence:ep().cadence,
    event:'ระบุเหตุการณ์ของตอนใหม่',gain:0,advance:false,use:'',receive:'',shots:['','',''],directions:{},fact:''})
  openEpisode(project.episodes.length-1)
  persist(index)
  $('event').select()
}

function resetTimingFields(){
  const {seconds,cadence}=ep()
  $('minutes').value=Math.floor(seconds/60)
  $('remainder').value=seconds%60
  $('seconds').value=cadence
}
function proposedTiming(){
  return {seconds:$('minutes').valueAsNumber*60+$('remainder').valueAsNumber,cadence:Number($('seconds').value)}
}
function timingButtons(){
  const {seconds,cadence}=proposedTiming()
  $('previewTiming').disabled=!timingOK()||(seconds===ep().seconds&&cadence===ep().cadence)
  $('applyAll').disabled=!timingOK()||project.approved===project.episodes.length
  $('undoTiming').hidden=!timingUndo
}
function describeDetached(entry){
  return 'ช็อต '+entry.number+(entry.part===null?'':' · '+names[entry.part]+' · '+timecode(Math.floor(entry.start/24)))
}
function showUnmatched(){
  const entries=ep().shotTiming?.unmatched??[]
  const select=$('detached')
  const prior=select.value
  select.replaceChildren(...entries.map(entry=>new Option(describeDetached(entry),entry.id)))
  if(entries.some(entry=>String(entry.id)===prior))select.value=prior
  $('unmatched').hidden=!entries.length
  const entry=entries[select.selectedIndex]
  $('detachedText').textContent=entry?[entry.direction,project.cast?.[ep().castIds?.[entry.id]]?.name,ep().speech?.[entry.id]&&'บทพากย์'].filter(Boolean).join(' · '):''
  $('attachDirection').disabled=locked()||!entries.length||hasShotData(ep(),$('shotList').selectedIndex)
}
$('detached').onchange=showUnmatched
$('attachDirection').onclick=()=>{
  const k=$('shotList').selectedIndex
  const unmatched=ep().shotTiming.unmatched
  const selected=$('detached').selectedIndex
  if(locked()||selected<0||hasShotData(ep(),k))return
  const entry=unmatched[selected]
  const old=shotId(ep(),k)
  delete ep().directions[old]
  ep().shotTiming.ids[k]=entry.id
  setShotDirection(ep(),k,entry.direction)
  unmatched.splice(selected,1)
  strip.reset()
  showShot()
  record()
}

for(const id of ['minutes','remainder','seconds'])$(id).oninput=()=>{
  timingButtons()
}

function describeTiming(changes,skipped,seconds,cadence){
  const count=key=>changes.reduce((sum,{preview})=>sum+preview[key],0)
  const countEntries=key=>changes.reduce((sum,{preview})=>sum+preview[key].length,0)
  $('timingSummary').textContent=timecode(seconds)+' · จังหวะ ~'+cadence+' วิ · '+changes.length+' ตอน · ช็อต '+
    count('beforeCount')+' → '+count('afterCount')+' · คำกำกับย้าย '+countEntries('moves')+
    ' · รอจับคู่ '+countEntries('detached')+(skipped?' · ข้ามตอนที่ล็อก 1–'+skipped:'')
  $('timingChanges').replaceChildren(...changes.map(({i,preview})=>{
    const details=document.createElement('details')
    const summary=document.createElement('summary')
    summary.textContent='ตอน '+(i+1)+' · ช็อต '+preview.beforeCount+' → '+preview.afterCount+
      ' · ย้าย '+preview.moves.length+' · รอจับคู่ '+preview.detached.length
    details.append(summary)
    details.addEventListener('toggle',()=>{
      if(!details.open||details.childElementCount>1)return
      const list=document.createElement('ul')
      for(const entry of preview.moves){
        const item=document.createElement('li')
        item.textContent='ช็อต '+(entry.from+1)+' → '+(entry.to+1)+' · '+entry.direction
        list.append(item)
      }
      for(const entry of preview.detached){
        const item=document.createElement('li')
        item.textContent='รอจับคู่ · '+describeDetached(entry)+' · '+(entry.direction||'ตัวละครหรือเสียง')
        list.append(item)
      }
      details.append(list)
    })
    return details
  }))
}

function replaceTiming(episode,{seconds,cadence,directions,shotTiming}){
  Object.assign(episode,{seconds,cadence,directions})
  if(shotTiming)episode.shotTiming=shotTiming
  else delete episode.shotTiming
  library?.dirty(episode)
}
function commitTiming(all){
  if(original)clearSource()
  resetTimingFields()
  timeline()
  update()
  persist(all?undefined:index)
}

async function reviewTiming(all){
  if(!timingOK()||locked())return
  const {seconds,cadence}=proposedTiming()
  const first=all?project.approved:index
  const end=all?project.episodes.length:index+1
  const changes=[]
  const main=document.querySelector('main'),header=document.querySelector('header')
  main.inert=header.inert=true
  try{
    for(let i=first;i<end;i++){
      const episode=project.episodes[i]
      if(episode.seconds===seconds&&episode.cadence===cadence)continue
      const unloaded=library&&!library.hasDetails(episode)
      try{
        if(unloaded)await library.load(episode,i)
        validateProject({...project,reference:'',approved:0,episodes:[episode]})
        const before={seconds:episode.seconds,cadence:episode.cadence,directions:episode.directions,shotTiming:episode.shotTiming}
        changes.push({i,episode,before,preview:previewTiming(episode,seconds,cadence)})
      }finally{
        if(unloaded&&i!==index)library.release(episode)
      }
    }
    if(!changes.length){feedback('เวลาของตอนร่างตรงกับค่าที่เลือกแล้ว');return}
    describeTiming(changes,all?project.approved:0,seconds,cadence)
    const dialog=$('timingDialog')
    dialog.returnValue=''
    dialog.showModal()
    await new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}))
    if(dialog.returnValue!=='apply'){resetTimingFields();timingButtons();return}
    for(const {episode,preview} of changes)replaceTiming(episode,preview.changes)
    timingUndo=changes.map(({episode,before})=>({episode,before}))
    commitTiming(all)
  }catch(err){window.aigenError('สตอรีบอร์ด',err);feedback(err.message)}
  finally{
    $('timingChanges').replaceChildren()
    main.inert=header.inert=false
  }
}
$('previewTiming').onclick=()=>reviewTiming(false)
$('applyAll').onclick=()=>reviewTiming(true)
$('undoTiming').onclick=()=>{
  if(!timingUndo)return
  for(const {episode,before} of timingUndo)replaceTiming(episode,before)
  timingUndo=null
  commitTiming(true)
}
$('approve').onclick=()=>{
  if(locked()){
    if(!confirm('ปลดล็อกตั้งแต่ตอน '+(index+1)+' เป็นต้นไปเพื่อตรวจความต่อเนื่องใหม่?'))return
    project.approved=index
  }else{
    if(issues().length||index!==project.approved)return
    project.approved++
  }
  timingUndo=null
  persist(index)
  openEpisode(Math.min(project.approved,project.episodes.length-1))
}
$('backup').onclick=async()=>{
  if(!library)return download('AIGEN-series.json',project)
  document.querySelector('main').inert=true
  try{download('AIGEN-series.json',await library.backup(project))}
  catch{feedback('ข้อมูลไม่ตรงกับที่เก็บ จึงสำรองเฉพาะตอนที่เปิดอยู่');download('AIGEN-episode-draft.json',ep())}
  finally{document.querySelector('main').inert=false}
}
let book=[]
function resetBook(){
  book=[]
  $('newCount').readOnly=false
  $('bookInfo').textContent='แบ่งตามบทและช่วงละไม่เกิน 2,400 ตัวอักษร ใช้เฉพาะงานที่มีสิทธิ์ดัดแปลง'
}
$('bookFile').onchange=async()=>{
  const file=$('bookFile').files[0]
  resetBook()
  $('newError').textContent=''
  if(!file)return
  $('bookFile').disabled=$('saveNew').disabled=true
  try{
    if(file.size>5*1024**2)throw Error('รองรับไฟล์สูงสุด 5 MiB')
    const data=await file.arrayBuffer()
    if(file!==$('bookFile').files[0])return
    book=splitBook(new TextDecoder('utf-8',{fatal:true}).decode(data))
    $('newCount').value=book.length
    $('newCount').readOnly=true
    $('newEvent').value=book[0].event
    $('bookInfo').textContent='แบ่งได้ '+book.length+' ตอน · ใช้ข้อความต้นตอนเป็นเหตุการณ์ตั้งต้น ควรตรวจและปรับก่อนเรนเดอร์'
  }catch(err){
    $('bookFile').value=''
    $('newError').textContent=err instanceof TypeError?'อ่าน UTF-8 ไม่ได้':err.message
  }finally{$('bookFile').disabled=$('saveNew').disabled=false}
}
$('newSeries').onclick=()=>{
  $('newError').textContent=''
  $('seriesDialog').showModal()
}
$('previousBackup').onclick=async()=>{
  try{download('AIGEN-previous.json',await library.previous())}
  catch(err){window.aigenError('สตอรีบอร์ด',err);feedback(err.message)}
}
$('cancelNew').onclick=()=>$('seriesDialog').close()
$('seriesDialog').oncancel=e=>{if($('saveNew').disabled)e.preventDefault()}
$('seriesForm').onsubmit=async e=>{
  e.preventDefault()
  if($('saveNew').disabled)return
  $('saveNew').disabled=$('cancelNew').disabled=true
  try{
    const next=originalSeries({title:$('newName').value.trim(),hero:$('newHero').value.trim(),
      place:$('newPlace').value.trim(),event:$('newEvent').value.trim(),
      count:$('newCount').valueAsNumber,seconds:$('newLength').valueAsNumber})
    if(book.length){
      next.episodes.forEach((episode,i)=>Object.assign(episode,book[i]))
      next.episodes[0].event=$('newEvent').value.trim()
      validateProject(next)
    }
    if(!library||firstLoadError)throw Error('เปิดที่เก็บข้อมูลไม่ได้ กรุณาสำรอง JSON ก่อน')
    const backup=await library.backup(project)
    download('AIGEN-backup-'+Date.now()+'.json',backup)
    await library.save(next,undefined,true,backup)
    $('previousBackup').hidden=false
    clearSource()
    timingUndo=null
    project=next
    await openEpisode(0)
    $('seriesForm').reset()
    resetBook()
    $('seriesDialog').close()
    $('bible').open=true
    $('stored').textContent='บันทึกเรื่องใหม่แล้ว'
    $('name').scrollIntoView({block:'center'})
  }catch(err){$('newError').textContent=err.message}
  finally{$('saveNew').disabled=$('cancelNew').disabled=false}
}
$('restore').onclick=()=>$('json').click()
$('json').onchange=async()=>{
  try{
    const file=$('json').files[0]
    if(!file)return
    if(file.size>64*1024**2)return feedback('นำเข้าไฟล์ได้สูงสุด 64 MiB')
    const loaded=validateProject(JSON.parse(await file.text()))
    if(!confirm('นำเข้า '+loaded.title+' แทนงานในเบราว์เซอร์นี้? โปรดบันทึก JSON เดิมก่อน'))return
    clearSource()
    timingUndo=null
    project=loaded
    firstLoadError=false
    openEpisode(Math.min(project.approved,project.episodes.length-1))
    await persist(undefined,true)
    $('previousBackup').hidden=true
  }catch{feedback('อ่านไฟล์ซีรีส์ไม่ได้ โปรดตรวจรูปแบบ JSON')}
  finally{$('json').value=''}
}
$('srt').onclick=()=>download('EP-'+(index+1)+'.srt',cueSheet(project,index))
$('exportShots').onclick=()=>{
  const {prompts,seed,shotSeeds}=boardFor(project,index)
  const shots=prompts.map((prompt,i)=>({id:shotId(ep(),i),prompt,frames:schedule.shots[i].frames,chain:i>0,seed:shotSeeds?.[i]??seed+i}))
  download('EP-'+(index+1)+'-shots.json',{shots})
}

function cover(img,w,h){
  const canvas=document.createElement('canvas')
  canvas.width=w
  canvas.height=h
  const scale=Math.max(w/img.width,h/img.height)
  const a=img.width*scale,b=img.height*scale
  canvas.getContext('2d').drawImage(img,(w-a)/2,(h-b)/2,a,b)
  return canvas
}
$('remove').onclick=()=>{
  clearSource()
  project.reference=''
  openEpisode(index)
  persist()
}
$('reference').onchange=async()=>{
  try{
    const image=await createImageBitmap($('reference').files[0])
    const scale=Math.min(1,1024/Math.max(image.width,image.height))
    const canvas=cover(image,Math.round(image.width*scale),Math.round(image.height*scale))
    image.close()
    const jpg=canvas.toDataURL('image/jpeg',.84)
    if(jpg.length>900000||!jpg.startsWith('data:image/jpeg;'))throw Error()
    if(project.approved>0)return
    clearSource()
    project.reference=jpg
    openEpisode(index)
    persist()
  }catch{feedback('อ่านภาพไม่ได้ โปรดเลือกรูปขนาดเล็กลง')}
  finally{$('reference').value=''}
}

function showWindows(){
  const count=windowCount(schedule,Number($('span').value))
  $('windowHint').textContent=count.toLocaleString('en-US')+' ช่วง · ซ้อนอย่างน้อย 22 เฟรม · จำนวนช่วงไม่ได้บอกความเร็วจริง'
}
function clearSource(){
  if(original)fetch('/api/source/'+original.id,{method:'DELETE'}).catch(()=>{})
  clearTimeout(sourceTimer)
  original=undefined
  showSource()
}
function showSource(){
  const available=original&&original.episode===ep()&&original.expires>Date.now()
  $('reexport').hidden=!available
  $('sourceHint').textContent=available?'ต้นฉบับ '+(original.size/1048576).toFixed(1)+' MiB · ส่งออกซ้ำได้ถึง '+
    new Date(original.expires).toLocaleTimeString('th-TH'):''
}
$('retain').onchange=()=>{if(!$('retain').checked)clearSource()}
$('span').onchange=()=>{clearSource();showWindows()}

function queueUnavailable(){
  const identity=$('generator').value==='identity'
  $('identityHint').hidden=!identity
  if(identity){
    const issue=!project.reference?'เพิ่มภาพอ้างอิงตัวละครก่อนเข้าคิว':status.ref?.telaIssue??'ต้องติดตั้ง Tela และ Ref2VA'
    $('identityHint').textContent=issue||'ใช้ภาพตัวละครเดิมทุกช็อต และใช้เฟรมก่อนหน้าเป็นภาพเสริมเมื่อมี · เลือกรุ่น Ref2VA อัตโนมัติ'
    return !!issue
  }
  return $('generator').value==='wan'?!status.mp4:!!status.telaIssue
}
$('generator').onchange=()=>{showPicture();update()}
function showPicture(){
  const wan=$('generator').value==='wan'
  $('wanQueue').hidden=!wan
  const solo=wan||$('generator').value==='identity'
  const issue=wan?'':solo?status.ref?.telaIssue:status.telaIssue
  $('pipeline').disabled=!status.pipeline?.configured||!status.audioExport||!!issue
  if($('pipeline').disabled)$('pipeline').checked=false
  $('pipelineHint').textContent=status.pipeline?.issue||issue||(!status.audioExport?'ต้องใช้ FFmpeg พร้อม AAC':!status.writer?'กรอกบทจีนและไทยทุกช็อต หรือเลือกโมเดลเขียนบทในคลัง':'ใช้เสียงจีนและขยับปากแทนเสียงจากเอนจินวิดีโอ')
  const batch=$('batch')
  $('musicLevel').disabled=$('musicFile').disabled=!$('pipeline').checked||!status.musicMix
  const single=solo||$('audio').checked||$('pipeline').checked
  if(single&&!batch.disabled){
    batch.dataset.last=batch.value
    batch.value='1'
  }else if(!single&&batch.disabled)batch.value=batch.dataset.last||'auto'
  batch.disabled=single
  $('batchHint').textContent=solo?'ครั้งละ 1 ช็อต':$('pipeline').checked?'คิวห้าขั้นบันทึกทีละช็อต':$('audio').checked?'ตอนที่มีเสียงจะบันทึกทีละช็อตเพื่อรักษาเสียงพร้อมภาพ':'ชุดใหญ่ช่วยลดการโหลดโมเดล แต่เมื่อพักกลางชุดจะต้องเริ่มชุดนั้นใหม่'
  const ratio=$('ratio').selectedIndex
  const resolution=$('resolution').value
  const names={native:'ต้นฉบับ',hd:'HD',fullhd:'Full HD'}
  for(const option of $('resolution').options){
    const {width,height}=episodeSize(ratio,option.value)
    option.textContent=names[option.value]+' · '+width+' × '+height
  }
  const {width,height}=episodeSize(ratio,resolution)
  const {seconds,outputFrames,outputFps}=schedule
  $('estimate').textContent='MP4 · '+width+' × '+height+' · '+timecode(seconds)+' · '+outputFps+' fps · '+
    outputFrames.toLocaleString('en-US')+' เฟรม · '+($('pipeline').checked?'เสียงพากย์จีน':!solo&&$('audio').checked?'สร้างเสียง':'ไม่มีเสียง')
  $('sizeHint').textContent=!status.upscale?'ตัวเลือกอัปสเกลต้องใช้ FFmpeg ที่มี scale และ setsar':
    resolution==='native'?'ใช้ขนาดที่ Tela สร้าง ประหยัดที่สุด':
    resolution==='hd'?'แนะนำสำหรับเครื่องสเปกจำกัด · ขยายด้วย CPU หลังสร้างเฟรมกลาง':
    'ให้ภาพใหญ่ขึ้น แต่ใช้ CPU หน่วยความจำ และพื้นที่ดิสก์มากกว่า HD'
  $('clarityHint').textContent=status.clarity?'เพิ่มความคมตามคอนทราสต์ของภาพ ปิดหากขอบภาพเด่นเกินไปหรือเห็นเม็ดรบกวน':'ต้องมีฟิลเตอร์ cas ใน FFmpeg'
}
$('pipeline').onchange=showPicture
$('ratio').onchange=$('audio').onchange=()=>{clearSource();showPicture();showPrevious()}
$('resolution').onchange=()=>{
  localStorage.setItem('aigen.resolution',$('resolution').value)
  showPicture()
}
$('clarity').onchange=()=>localStorage.setItem('aigen.clarity',String($('clarity').checked))

function smoothHint(){
  const message=$('smoothing').value==='motion' ?
    'คำนวณทิศทางระหว่างเฟรม ใช้เวลานานขึ้น ตรวจขอบตัวละครในฉากเร็ว' :
    'ผสมภาพข้างเคียง ใช้ทรัพยากรน้อยกว่า แต่อาจเห็นเงาซ้อนในฉากเร็ว'
  $('smoothHint').textContent='Tela สร้างที่ 24 fps แล้ว CPU เพิ่มเป็น 60 fps · '+message
}
$('smoothing').onchange=()=>{
  localStorage.setItem('aigen.smoothing',$('smoothing').value)
  smoothHint()
  update()
}
const tuningFields=['budget','span','ram']
function profileKey(){
  return 'aigen.profile.'+JSON.stringify([status.gpu,status.compute,status.vramTotalMiB,status.machine,status.driver,status.telaEngine?.version,$('format').value])
}
function applyProfile(reset=false){
  const key=profileKey()
  const previous=localStorage.getItem('aigen.previous.'+$('format').value)
  if(reset)localStorage.removeItem(key)
  let saved
  try{if(status.machine?.driver)saved=JSON.parse(localStorage.getItem(key))}catch{}
  const defaults={budget:'adaptive',ram:'auto',span:status.vramTotalMiB<=8192?'73':'90'}
  for(const id of tuningFields){
    const value=saved?.[id]
    $(id).value=Array.from($(id).options).some(o=>o.value===value)?value:defaults[id]
  }
  $('profileHint').textContent=saved?'ใช้โปรไฟล์ของ GPU และโมเดลนี้':
    !status.machine?.driver?'อ่านรุ่นไดรเวอร์ไม่ได้ ใช้ค่าอัตโนมัติ':previous&&previous!==key?'เครื่องหรือไดรเวอร์เปลี่ยน กรุณาวัดผลใหม่ก่อนจูน':'ใช้ค่าอัตโนมัติ'
  $('budgetHint').hidden=$('budget').value!=='adaptive'
  showWindows()
}
for(const id of tuningFields)$(id).addEventListener('change',()=>{
  if(!status.machine?.driver||!$('format').value)return
  localStorage.setItem(profileKey(),JSON.stringify(Object.fromEntries(tuningFields.map(k=>[k,$(k).value]))))
  localStorage.setItem('aigen.previous.'+$('format').value,profileKey())
  $('profileHint').textContent='บันทึกงบและช่วงเฟรมสำหรับเครื่องและโมเดลนี้แล้ว'
})
$('resetProfile').onclick=()=>{clearSource();applyProfile(true)}
function configure(data){
  status=data
  $('pipeline').disabled=!data.pipeline?.configured||!data.audioExport||!!data.telaIssue
  if($('pipeline').disabled)$('pipeline').checked=false
  $('pipelineHint').textContent=data.pipeline?.issue||data.telaIssue||(data.pipeline?.imageIssue?'พาธ SDXL ไม่ครบ ให้ใช้ภาพเปิดหรือลบการตั้งค่า imagePython, sdxl และ lora':!data.audioExport?'ต้องใช้ FFmpeg พร้อม AAC':'พบพาธที่ตั้งค่าไว้ ยังต้องตรวจรุ่นโมเดลและ Python บนเครื่องจริง')
  $('audio').disabled=!(data.audioVae&&data.audioExport)
  if($('audio').disabled)$('audio').checked=false
  $('audioHint').textContent=$('audio').disabled?'ต้องมี Audio VAE และ FFmpeg ที่รองรับ AAC':'สร้างเสียงจากคำกำกับแต่ละช็อต ตรวจเสียงที่จุดตัดก่อนเผยแพร่'
  const resolution=localStorage.getItem('aigen.resolution')
  $('resolution').disabled=!data.upscale
  $('resolution').value=data.upscale && ['native','hd','fullhd'].includes(resolution) ? resolution : data.upscale?'hd':'native'
  for(const key of ['deflicker','denoise']){
    $(key).disabled=!data[key]
    if(!data[key])$(key).checked=false
  }
  $('normalize').disabled=!data.normalize
  if(!data.normalize)$('normalize').checked=false
  $('clarity').disabled=!data.clarity
  $('clarity').checked=!!data.clarity && localStorage.getItem('aigen.clarity')!=='false'
  showPicture()
  const modes=data.smoothModes||[]
  const saved=localStorage.getItem('aigen.smoothing')
  for(const option of $('smoothing').options)option.disabled=!modes.includes(option.value)
  $('smoothing').disabled=!modes.length
  $('smoothing').value=modes.includes(saved)?saved:modes[0]||'light'
  smoothHint()
  $('engineInfo').textContent=engineSummary(data.telaEngine)||'ยังไม่ได้รับข้อมูลเอนจิน'
  $('engineInfo').dataset.ready=String(data.telaEngine?.doctor==='ok')
  const ram=data.ramAvailableMiB!=null?'RAM ว่าง '+data.ramAvailableMiB+' MiB':''
  const spill=data.spillWritable===false?'พื้นที่พักโมเดลเขียนไม่ได้':data.spillFreeMiB!=null?'ไดรฟ์พักโมเดลว่าง '+data.spillFreeMiB+' MiB':''
  $('gpu').textContent=[data.gpu,ram,spill,data.telaIssue].filter(Boolean).join(' · ')
  $('engineHelp').textContent=!data.telaIssue&&modes.length?'พร้อมเรนเดอร์ซีรีส์ · MP4 60 fps':
    [!modes.length&&'ต้องใช้ FFmpeg และ ffprobe ที่รองรับการเพิ่มเฟรม',
      data.telaIssue&&'ระหว่างจัดเตรียมเครื่อง คุณเขียนบทและบันทึกสตอรีบอร์ดได้'].filter(Boolean).join(' · ')
  fillFormats($('format'),data)
  const chooseFormat=$('format').onchange
  $('format').onchange=()=>{clearSource();chooseFormat();applyProfile()}
  applyProfile()
  $('format').disabled=!data.formats?.length
  $('convert').disabled=!data.canConvert
  $('convert').textContent=data.target?'แปลง INT8 เป็น '+data.target.toUpperCase():'แปลงตาม GPU'
  $('reason').textContent=data.reason||(data.canConvert?'เก็บต้นฉบับไว้ เลือกโมเดลหลังแปลงได้':'ใช้โฟลเดอร์ models ของ AIGEN หรือกำหนด TELA_MODELS แล้วเปิดใหม่')
  $('aiHint').textContent=data.writer?'Ollama ในเครื่องจะร่าง 3 ช่วงจากข้อมูลเรื่องและตอนก่อน ให้ตรวจแก้ก่อนอนุมัติ':'แก้ไขเองได้ หรือเลือก Qwen3 ในหน้าโมเดลเพื่อร่างด้วย AI ในเครื่อง'
  update()
}
$('stop').onclick=()=>{
  if(current)current.abort()
  else $('notice').hidden=true
}
async function job(label,fn){
  if(current)return
  current=new AbortController()
  $('progress').removeAttribute('value')
  document.querySelector('main').inert=true
  document.querySelector('header').inert=true
  feedback(label)
  let message
  try{message=await fn(current.signal)}
  catch(err){
    if(!current.signal.aborted)window.aigenError('งานซีรีส์',err,'ตอน '+(index+1))
    message=current.signal.aborted?'ยกเลิกแล้ว':err.message}
  finally{
    document.querySelector('main').inert=false
    document.querySelector('header').inert=false
    current=null
    $('create').textContent='สร้างตอนนี้เป็น MP4'
    feedback(message)
  }
}
$('convert').onclick=()=>job('กำลังตรวจไฟล์',async signal=>{
  const response=await fetch('/api/convert',{method:'POST',signal,headers:{'content-type':'application/json'},body:'{}'})
  let result
  await readEvents(response,event=>{
    if(event.label)feedback(event.label)
    if(event.converted)result=event
  })
  if(!result)throw Error('การแปลงขาดการเชื่อมต่อ ตรวจไฟล์ก่อนลองใหม่')
  configure({...status,...result.status})
  $('format').value=result.converted
  $('format').onchange()
  return 'แปลงสำเร็จและเลือก '+result.converted.toUpperCase()+' แล้ว สลับกลับ INT8 ได้'
})
const draftSessions=new WeakMap()
function showDraftModel(){
  const rows=[['ร่างสามช่วงล่าสุด',ep().draftWriter],['ร่างรายช็อตล่าสุด',ep().detailWriter]]
  $('draftModel').textContent=rows.filter(([,m])=>m).map(([label,m])=>
    label+' · '+m.name+' · '+m.digest.slice(0,12)).join(' / ')
}
async function requestDraft(signal,more={},count=3,keep=false,base=context(project,index)){
  const body=JSON.stringify({context:writerContext(base,more),count,detail:!!more.targets,more:keep})
  const headers={'Content-Type':'application/json'}
  if(draftSessions.has(signal))headers['X-Aigen-Writer-Digest']=draftSessions.get(signal)
  const response=await fetch('/api/draft',{method:'POST',headers,body,signal})
  if(!response.ok)throw Error(await response.text())
  const draft=await response.json()
  draftSessions.set(signal,draft.model.digest)
  return draft
}
$('breakdown').onclick=()=>job('กำลังเตรียมไทม์ไลน์',async signal=>{
  const parts=beats(project,index)
  const base=context(project,index)
  const shots=schedule.shots
  let remaining=shots.reduce((n,_,i)=>n+Number(!shotDirection(ep(),i)?.trim()),0)
  try{
    for(let i=0;i<shots.length;){
      if(shotDirection(ep(),i)?.trim()){i++;continue}
      const targets=[]
      while(targets.length<6 && i+targets.length<shots.length){
        const k=i+targets.length
        if(shotDirection(ep(),k)?.trim())break
        const {part,start,frames}=shots[k]
        const role=project.cast?.[ep().castIds?.[shotId(ep(),k)]]
        targets.push({shot:k+1,support:role?.name,beat:part+1,startSeconds:start/24,duration:Math.min(frames,schedule.target-start)/24})
      }
      feedback('ร่างช็อต '+(i+1)+'–'+(i+targets.length)+' จาก '+shots.length)
      const {shots:details,model}=await requestDraft(signal,{parts,targets,previous:[shotDirection(ep(),i-2),shotDirection(ep(),i-1)],next:shotDirection(ep(),i+targets.length)},targets.length,remaining>targets.length,base)
      ep().detailWriter=model
      showDraftModel()
      remaining-=targets.length
      for(const detail of details)setShotDirection(ep(),i++,detail)
      $('progress').value=i/shots.length*100
      showShot()
      record()
    }
  }finally{
    if(remaining)await fetch('/api/release-writer',{method:'POST'}).catch(()=>{})
  }
  return 'ร่างรายละเอียดรายช็อตแล้ว ควรตรวจลำดับและความต่อเนื่องก่อนเรนเดอร์'
})
$('draft').onclick=()=>{
  if(ep().shots.some(Boolean)&&!confirm('แทนที่ข้อความทั้งสามช่วงด้วยร่างใหม่?'))return
  job('กำลังร่างด้วย Ollama',async signal=>{
    const draft=await requestDraft(signal)
    ep().shots=draft.shots
    ep().draftWriter=draft.model
    openEpisode(index)
    record()
    return 'ร่างแล้ว ตรวจเนื้อหาและปรับช็อตก่อนอนุมัติ'
  })
}
$('budget').onchange=()=>{$('budgetHint').hidden=$('budget').value!=='adaptive'}
$('enqueue').onclick=()=>exportEpisode(false,true)
$('create').onclick=()=>exportEpisode(false)
$('reexport').onclick=()=>exportEpisode(true)
function renderBoard(i,queued,sourceId=null){
  const pipeline=queued&&$('pipeline').checked
  const generator=queued?$('generator').value:'tela'
  const audio=generator==='tela'&&!pipeline&&$('audio').checked
  const musicLevel=pipeline&&status.musicMix?Number($('musicLevel').value):0
  if(musicLevel&&(!$('musicFile').files[0]||$('musicFile').files[0].size>8*1024**2))
    throw Error('เลือก MP3 ไม่เกิน 8 MiB หรือปิดเพลงประกอบ')
  let castRefs
  const episode=project.episodes[i]
  const lines=pipeline?speechLines(episode):[]
  if(generator==='identity'&&episode.castIds){
    const photos=[],slots=new Map()
    const ids=episodePlan(episode.seconds,episode.cadence).shots.map((_,k)=>{
      const slot=episode.castIds[shotId(episode,k)]
      const photo=project.cast?.[slot]?.photo
      if(!photo)return -1
      if(!slots.has(slot))slots.set(slot,photos.push(photo)-1)
      return slots.get(slot)
    })
    if(photos.length)castRefs={photos,ids}
  }
  return {...boardFor(project,i),castRefs,smoothing:$('smoothing').value,
    span:Number($('span').value),ram:$('ram').value,retain:!queued&&$('retain').checked,sourceId,
    resolution:$('resolution').value,clarity:$('clarity').checked,deflicker:$('deflicker').checked,denoise:$('denoise').checked,audio,musicLevel,normalize:(audio||pipeline)&&$('normalize').checked,
    ...(pipeline?{pipeline:true,speakers:lines.map(l=>l.slot),dialogue:lines.map(({zh,th,delivery='neutral'})=>({zh,th,delivery}))}:{}),
    ...(queued?{generator,series:project.title,episode:i+1,batch:audio?1:$('batch').value==='auto'?'auto':Number($('batch').value)}:{})}
}
async function openingPicture(ratio){
  if(!project.reference)return
  const {width,height}=episodeSize(ratio,'native')
  const image=new Image()
  image.src=project.reference
  await image.decode()
  return cover(image,width,height)
}
function exportEpisode(reuse,queued=false){
  return job(reuse?'กำลังเปิดต้นฉบับ':'กำลังเตรียมตอน',async signal=>{
    if(reuse && (!original||original.episode!==ep()))throw Error('ไม่พบต้นฉบับของตอนนี้')
    const ratio=$('ratio').selectedIndex
    const board=renderBoard(index,queued,reuse?original.id:null)
    const size=episodeSize(ratio,board.resolution)
    const canvas=await openingPicture(ratio)
    if(queued){
      const item=await enqueue({board,canvas,ratio,seconds:ep().cadence,signal})
      return 'ตอน '+item.episode+' อยู่ในคิวแล้ว ดูสถานะด้านล่าง'
    }
    for(const part of $('timeline').children)part.className=''
    const started=performance.now()
    const {file,source,metrics,memory,promptHits}=await renderVideo({board,canvas,ratio,seconds:ep().cadence,signal})
    movie=file
    renderedEpisode=ep()
    if(!reuse){
      clearSource()
      if(source){
        original={...source,episode:ep()}
        sourceTimer=setTimeout(clearSource,Math.max(0,source.expires-Date.now()))
        showSource()
      }else if(board.retain)$('sourceHint').textContent='ไม่ได้เก็บต้นฉบับ ตรวจพื้นที่ว่างและขีดจำกัดไฟล์'
    }
    const seconds=ms=>(ms/1000).toFixed(1)+' วิ'
    const stats=[metrics.reused?'ใช้วิดีโอเดิม · ไม่เรียก Tela':'สร้างต้นฉบับ '+seconds(metrics.renderMs),
      'ส่งออก '+seconds(metrics.finishMs)]
    if(promptHits)stats.push('ใช้แคชพรอมต์ '+promptHits+' ครั้ง')
    if(memory?.budget&&memory.budget!=='auto')stats.push('งบ VRAM '+memory.budget)
    if(Number.isFinite(memory?.vram))stats.push('VRAM ว่างก่อนสร้าง '+memory.vram+' MiB')
    if(memory?.ramLimit&&memory.ramLimit!=='auto')stats.push('งบ RAM '+memory.ramLimit)
    if(Number.isFinite(memory?.ram))stats.push('RAM ว่างก่อนสร้าง '+memory.ram+' MiB')
    $('metrics').textContent=stats.join(' · ')
    document.querySelector('video').src=movie
    $('save').href=movie
    $('save').download='AIGEN-EP'+(index+1)+'-'+$('format').value+'-'+size.width+'x'+size.height+'-60fps.mp4'
    $('save').textContent='ดาวน์โหลด '+$('save').download
    $('result').hidden=false
    $('result').scrollIntoView({block:'nearest'})
    return 'สร้างตอน '+(index+1)+' สำเร็จใน '+timecode(Math.round((performance.now()-started)/1000))+' · ดาวน์โหลดก่อนเริ่มตอนใหม่'
  })
}

function showPrevious(){
  const select=$('previousJob')
  const previous=$('fromEpisode').valueAsNumber-1
  const jobs=savedJobs.filter(j=>j.episode===previous&&j.ratio===$('ratio').selectedIndex&&
    j.series===project.title&&j.seriesSeed===project.seed)
  const key=JSON.stringify(jobs.map(j=>j.id))
  if(select.dataset.jobs===key)return
  const selected=select.value
  select.dataset.jobs=key
  select.replaceChildren(new Option('ใช้ภาพเปิดหรือบทของเรื่อง',''),...jobs.map(j=>
    new Option('ต่อจากตอน '+j.episode+' · '+new Date(j.created).toLocaleString('th-TH')+' · '+j.id.slice(0,6),j.id)))
  select.disabled=!jobs.length
  if(jobs.some(j=>j.id===selected))select.value=selected
}
function rangeEstimate(duration,longest){
  const generator=$('generator').value,pipeline=$('pipeline').checked
  const audio=generator==='tela'&&!pipeline&&$('audio').checked
  const samples=savedJobs.filter(j=>j.status==='done'&&j.version===1&&j.seconds>0&&j.outputBytes>0&&
    (j.generator||'tela')===generator&&j.ratio===$('ratio').selectedIndex&&
    j.format===$('format').value&&(j.profile?.requestedBudget??j.budget)===$('budget').value&&
    j.profile?.resolution===$('resolution').value&&j.profile.smoothing===$('smoothing').value&&
    j.profile.pipeline===pipeline&&j.profile.audio===audio)
  if(!samples.length)return 'ยังไม่มีงานสำเร็จที่ตั้งค่าใกล้เคียงสำหรับประมาณเวลาและพื้นที่'
  let seconds=0,bytes=0,timed=0,ms=0,stored=0,measured=0,headroom=null
  for(const j of samples){
    seconds+=j.seconds
    bytes+=j.outputBytes
    if(j.end?.retainedBytes>=j.outputBytes){
      stored+=j.end.retainedBytes
      measured+=j.seconds
    }
    // Episodes run serially, so reserve scratch space for one episode only.
    const low=Math.min(...Object.values(j.resources||{}).map(r=>r.minFreeMiB??Infinity))
    if(Number.isFinite(low)&&Number.isFinite(j.end?.diskFreeMiB)){
      const delta=Math.max(0,j.end.diskFreeMiB-low)
      headroom=Math.max(headroom??0,Math.ceil(delta*Math.max(1,longest/j.seconds)))
    }
    const elapsed=Object.entries(j.resources||{}).reduce((sum,[stage,r])=>sum+(['rest','cooldown'].includes(stage)?0:r.ms),0)
    if(elapsed>0){timed+=j.seconds;ms+=elapsed}
  }
  const time=timed?'เรนเดอร์ประมาณ '+Math.ceil(duration*ms/timed/60000)+' นาที · ':''
  const storage=measured?'พื้นที่เก็บทั้งงานรวม MP4 ประมาณ '+Math.ceil(duration*stored/measured/1024**2)+' MiB · ':''
  const extra=headroom===null?'ยังไม่มีข้อมูลพื้นที่ชั่วคราว':
    'เผื่อชั่วคราวตามการใช้ดิสก์ทั้งเครื่องประมาณ '+headroom+' MiB และพื้นที่สำรองอย่างน้อย 1 GiB'
  return time+storage+'MP4 ประมาณ '+Math.ceil(duration*bytes/seconds/1024**2)+' MiB จาก '+samples.length+
    ' งาน หากสร้างใหม่ทั้งหมด ไม่รวมเวลาพัก รอคิว และร่างบท · '+extra
}
for(const id of ['generator','pipeline','audio','resolution','smoothing','budget','ratio','format'])
  $(id).addEventListener('change',showRange)
function checkpointKey(){
  return 'aigen.range.v1.'+JSON.stringify([project.seed,project.title])
}
function readCheckpoint(){
  try{
    const r=JSON.parse(localStorage.getItem(checkpointKey()))
    if(r?.expectedWan&&!r.expectedRevision)r.expectedRevision=r.expectedWan
    if(r&&Number.isInteger(r.next)&&Number.isInteger(r.end)&&r.next>=1&&r.next<=r.end&&
      r.end<=project.episodes.length&&typeof r.chain==='boolean'&&typeof r.parent==='string')return r
  }catch{}
}
function showCheckpoint(){
  const r=readCheckpoint()
  $('rangeRecovery').hidden=!r
  $('restoreWanOption').hidden=!r?.expectedRevision
  if($('restoreWan').dataset.revision!==(r?.expectedRevision||'')){
    $('restoreWan').dataset.revision=r?.expectedRevision||''
    $('restoreWan').checked=true
  }
  if(r)$('recoveryInfo').textContent='ยังไม่ยืนยันการส่งตอน '+r.next+'–'+r.end+
    ' · '+r.generator+' · '+r.resolution+' · '+r.format+' · '+r.budget+
    (r.parent?' · ต่อจาก '+r.parent.slice(0,6):'')+
    ' · ตรวจคิวเดิมและกดทำต่องานที่พักไว้ก่อน ตรวจโมเดล เสียง เพลง และภาพเปิดอีกครั้ง'
}
$('forgetRange').onclick=()=>{
  if(!confirm('ลืมช่วงที่ยังส่งไม่ครบ? งานและไฟล์ในคิวยังอยู่'))return
  localStorage.removeItem(checkpointKey())
  showCheckpoint()
}
$('restoreRange').onclick=()=>{
  const r=readCheckpoint()
  if(!r)return showCheckpoint()
  if(r.ratio!==$('ratio').selectedIndex)return feedback('เลือกสัดส่วนภาพเดิม '+r.aspect+' ก่อนกู้ช่วง')
  if(r.parent&&!savedJobs.some(j=>j.id===r.parent&&j.episode===r.next-1&&j.series===project.title&&j.seriesSeed===project.seed))
    return feedback('ยังไม่พบงานต้นทาง กดรีเฟรชคิวและตรวจโปรไฟล์เดิมก่อน')
  $('fromEpisode').value=r.next
  $('toEpisode').value=r.end
  $('chainEpisodes').checked=r.chain
  $('reviewRange').checked=!!r.review
  $('heatLimit').value=r.heatLimit||'0'
  $('episodeRest').value=r.episodeRest||'0'
  showPrevious()
  $('previousJob').value=r.parent
  showRange()
  feedback('เลือกช่วงแล้ว ตรวจการตั้งค่าและไฟล์อ้างอิง จากนั้นกดร่างบทที่ว่างแล้วสร้างซีรีส์เพื่อยืนยัน')
}
function showRange(){
  showCheckpoint()
  const start=$('fromEpisode').valueAsNumber,end=$('toEpisode').valueAsNumber
  const count=end-start+1
  const invalid=!Number.isInteger(start)||!Number.isInteger(end)||start<1||end>project.episodes.length||count<1
  const info=$('rangeInfo')
  info.dataset.invalid=String(invalid)
  $('draftRange').disabled=invalid||!status.writer||!library||firstLoadError
  const unavailable=invalid||queueUnavailable()||!status.smoothModes?.includes($('smoothing').value)
  $('enqueueRange').disabled=unavailable||count>12
  const missing=invalid?0:emptyScripts(start-1,end).length
  const needWriter=missing&&(!status.writer||!library||firstLoadError)
  $('autoSeries').disabled=unavailable||!!needWriter
  $('autoHint').textContent=invalid?'':needWriter?'ต้องเปิด Ollama และพื้นที่บันทึกบทก่อน หรือกรอกบทเอง':
    'ร่างเพิ่ม '+missing+' ตอน · คงบทเดิมไว้ · ใช้งานเดิมในคิวเมื่อข้อมูลตรงกัน'
  if(invalid){
    info.textContent='เลือกช่วงตอนตามลำดับในเรื่องนี้'
    return
  }
  const duration=project.episodes.slice(start-1,end).reduce((total,e)=>total+e.seconds,0)
  const drafts=Math.max(0,end-Math.max(start-1,project.approved))
  const estimate=rangeEstimate(duration,Math.max(...project.episodes.slice(start-1,end).map(e=>e.seconds)))
  info.textContent=count+' ตอน · รวม '+timecode(duration)+' นาที · ร่าง '+drafts+' ตอน · ใช้คิวแล้ว '+savedJobs.filter(j=>j.status!=='done').length+' / 12'+
    (count>12?' · ใช้ปุ่มสร้างซีรีส์เพื่อทยอยส่ง เปิดหน้านี้ไว้จนส่งครบ':'')+
    (unavailable?' · ดูสิ่งที่ยังขาดในส่วนโมเดลและการเรนเดอร์':' · '+estimate)
}
$('fromEpisode').oninput=()=>{showPrevious();showRange()}
$('toEpisode').oninput=showRange

// Preflight the entire range before admitting a job. Load one episode at a
// time on each pass, preserving any unsaved directions still in the editor.
async function seriesAssets(signal){
  const res=await fetch('/api/series-assets',{signal})
  if(!res.ok)throw Error('อ่านรายการช่องเสียงไม่ได้ โปรดตรวจคลังโมเดล')
  const data=await res.json()
  if(!Array.isArray(data.voices))throw Error('ไม่พบรายการช่องเสียง')
  return data
}
function speechLines(episode,shots=episodePlan(episode.seconds,episode.cadence).shots){
  return shots.map((_,k)=>episode.speech?.[shotId(episode,k)]||{slot:0,zh:'',th:''})
}
async function rangeEpisode(i,prepare,voices){
  const e=project.episodes[i]
  const unloaded=library&&!library.hasDetails(e)
  try{
    if(unloaded)await library.load(e,i)
    validateProject({...project,reference:'',approved:0,episodes:[e]})
    if(prepare)return renderBoard(i,true)
    if(i===index&&!timingOK())throw Error('ตรวจเวลาของตอนที่เปิดอยู่')
    const state=assess(project,i)
    if(state.errors.length)throw Error(state.errors[0])
    const {shots}=episodePlan(e.seconds,e.cadence)
    if(voices){
      speechLines(e,shots).forEach(({slot},k)=>{
        if(!voices.available.includes(slot)&&!voices.missing.has(slot))
          voices.missing.set(slot,'ช่อง '+slot+' · ตอน '+(i+1)+' ช็อต '+(k+1))
      })
    }
    if(shotText(project,i,state).invalid(shots))throw Error('คำสั่งภาพยาวเกิน 1,500 ตัวอักษร หรือขึ้นต้นด้วย @')
  }finally{
    if(unloaded&&i!==index)library.release(e)
  }
}
function emptyScripts(start,end){
  const targets=[]
  for(let i=Math.max(start,project.approved);i<end;i++){
    if(!project.episodes[i].shots.some(s=>s.trim()))targets.push(i)
  }
  return targets
}
$('draftRange').onclick=()=>{
  const start=$('fromEpisode').valueAsNumber-1,end=$('toEpisode').valueAsNumber
  const targets=emptyScripts(start,end)
  if(!targets.length)return feedback('ไม่มีตอนร่างที่ว่างทั้งสามช่วงในช่วงนี้')
  if(!confirm('ร่างบทด้วย Ollama จำนวน '+targets.length+' ตอนและบันทึกทีละตอน ข้ามตอนที่มีบทหรืออนุมัติแล้ว เปิดหน้าต่างไว้จนเสร็จ'))return
  job('กำลังเตรียมบทซีรีส์',signal=>draftEmpty(targets,end,signal))
}
async function draftEmpty(targets,end,signal){
    const problems=assess(project,end-1).errors
    if(problems.length)throw Error(problems[0])
    validateProject(project)
    let saved=0
    try{
      for(const i of targets){
        signal.throwIfAborted()
        const episode=project.episodes[i]
        const unload=!library.hasDetails(episode)
        try{
          if(unload)await library.load(episode,i)
          feedback('ร่างตอน '+(i+1)+' · บันทึกแล้ว '+saved+' / '+targets.length)
          const {shots,model}=await requestDraft(signal,{},3,saved+1<targets.length,context(project,i))
          signal.throwIfAborted()
          const candidate={...episode,shots,draftWriter:model}
          const episodes=project.episodes.slice()
          episodes[i]=candidate
          const next={...project,episodes}
          const plan=episodePlan(candidate.seconds,candidate.cadence)
          if(shotText(next,i).invalid(plan.shots))throw Error('คำกำกับยาวเกินกำหนด')
          await library.save(next,i)
          project.episodes[i]=candidate
          saved++
          if(i===index){
            showDraftModel()
            clearSource()
            for(let j=0;j<3;j++)$('s'+j).value=shots[j]
            update()
          }
          $('progress').value=100*saved/targets.length
        }catch(err){
          throw Error('หยุดที่ตอน '+(i+1)+' · บันทึกแล้ว '+saved+' ตอน · '+err.message)
        }finally{if(unload)library.release(project.episodes[i])}
      }
    }finally{
      await fetch('/api/release-writer',{method:'POST'}).catch(()=>{})
      showRange()
    }
    return 'บันทึกบทแล้ว '+saved+' ตอน ตรวจบทก่อนอนุมัติและเข้าคิว'
}
$('enqueueRange').onclick=()=>enqueueEpisodes(false)
$('autoSeries').onclick=()=>enqueueEpisodes(true)
async function admitEpisode(options,number,end){
  const {signal,reuseDone}=options
  while(true){
    signal.throwIfAborted()
    try{return await enqueue(options,false)}
    catch(err){
      if(!reuseDone||err.code!=='HTTP_429')throw err
    }
    // Wait outside the worker. Keep only the next board in memory.
    while(true){
      signal.throwIfAborted()
      const pending=await pendingJobs(signal)
      const stopped=pending.find(j=>j.status==='failed'||j.status==='paused')
      if(stopped)throw Error('ตรวจงานที่หยุดอยู่ตอน '+stopped.episode+' ก่อนส่งต่อ')
      if(pending.length<12)break
      feedback('รอช่องคิวสำหรับตอน '+number+' / '+end+' · เปิดหน้านี้ไว้ · ยกเลิกเพื่อหยุดส่งเพิ่ม')
      await new Promise((resolve,reject)=>{
        const stop=()=>{clearTimeout(timer);reject(signal.reason)}
        const timer=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve()},5000)
        signal.addEventListener('abort',stop,{once:true})
        if(signal.aborted)stop()
      })
    }
  }
}
function enqueueEpisodes(auto){
  showRange()
  if($(auto?'autoSeries':'enqueueRange').disabled)return
  const start=$('fromEpisode').valueAsNumber,end=$('toEpisode').valueAsNumber
  const chain=$('chainEpisodes').checked,ratio=$('ratio').selectedIndex
  const firstParent=$('previousJob').value
  const count=end-start+1
  const targets=auto?emptyScripts(start-1,end):[]
  let wanSelection=$('generator').value==='wan'?localStorage.getItem('aigen.wan.files'):null,expectedRevision,expectedImage,expectedWriter
  const review=auto&&$('reviewRange').checked
  const old=auto&&readCheckpoint()
  if(old?.expectedRevision&&old.next===start&&old.end===end&&$('generator').value===old.generator&&
      $('restoreWan').checked){
    wanSelection=old.wanSelection
    expectedRevision=old.expectedRevision
    expectedImage=old.expectedImage
    expectedWriter=old.expectedWriter
  }
  const summary=(expectedRevision?'ตรวจเทียบกับชุดโมเดลที่บันทึกไว้ก่อนส่งต่อ\n':'')+(review?'รอผลและตรวจภาพทุกตอนก่อนส่งต่อ\n':'')+(old?'จะบันทึกจุดส่งต่อใหม่แทนช่วง '+old.next+'–'+old.end+' โดยใช้การตั้งค่าปัจจุบัน\n':'')+(auto?'ร่างและบันทึกบทใหม่ '+targets.length+' ตอน แล้วส่งเรนเดอร์โดยไม่หยุดตรวจบท ใช้ผลเดิมที่ตรงกันในคิว เปิดโปรแกรมไว้จนเสร็จ\n':'')+'เพิ่มตอน '+start+'–'+end+' เข้าคิวและเริ่มเรนเดอร์เมื่อเครื่องว่าง?\n'+$('rangeInfo').textContent+
    (firstParent?'\nเปิดด้วยเฟรมจากงาน '+firstParent.slice(0,6):'')+
    (count>1?(chain?'\nต่อภาพระหว่างตอน':'\nเริ่มภาพใหม่แต่ละตอน'):'')+
    (end>project.approved?'\nมีตอนที่ยังไม่ได้อนุมัติ การเข้าคิวจะไม่ล็อกบท':'')
  if(!confirm(summary))return
  job('กำลังเตรียมคิวซีรีส์',async signal=>{
    if(globalFields.some(k=>!String(project[k]).trim()))throw Error('กรอกข้อมูลตัวละครและกฎของเรื่องก่อน')
    const free=auto?0:12-(await pendingJobs(signal)).length
    if(!auto&&count>free)throw Error('เหลือที่เก็บ '+free+' งาน ลดช่วงตอนหรือรอให้งานในคิวเสร็จ')
    const key=checkpointKey()
    const savePosition=(next,parent)=>{
      if(!auto)return
      try{
        if(next>end)localStorage.removeItem(key)
        else localStorage.setItem(key,JSON.stringify({next,end,wanSelection,expectedRevision,expectedImage,expectedWriter,parent:parent||'',chain,ratio,review,
          heatLimit:$('heatLimit').value,episodeRest:$('episodeRest').value,
          aspect:$('ratio').selectedOptions[0].textContent,generator:$('generator').value,
          resolution:$('resolution').value,format:$('format').value,budget:$('budget').value}))
        showCheckpoint()
      }catch{throw Error('บันทึกจุดส่งต่อไม่ได้ ตรวจพื้นที่เก็บข้อมูลและงานที่รับแล้วในคิว')}
    }
    savePosition(start,firstParent)
    if(targets.length)await draftEmpty(targets,end,signal)
    let number=start,sent=0,reused=0,previousId=firstParent
    try{
      const voices=$('pipeline').checked?
        {available:(await seriesAssets(signal)).voices,missing:new Map()}:null
      for(number=start;number<=end;number++){
        signal.throwIfAborted()
        feedback('ตรวจบทและช็อตตอน '+number+' / '+end)
        await rangeEpisode(number-1,false,voices)
      }
      if(voices?.missing.size){
        number=start
        throw Error('ตรวจ WAV และข้อความในคลังเสียงก่อนส่งคิว · พบครั้งแรกที่ '+[...voices.missing.values()].join(' / '))
      }
      number=start
      const opening=!firstParent||!chain||$('generator').value==='identity'?await openingPNG(await openingPicture(ratio)):undefined
      for(;number<=end;number++){
        signal.throwIfAborted()
        feedback('กำลังเพิ่มตอน '+number+' · หยุดส่งได้ งานที่รับแล้วจะอยู่ในคิว')
        const board=await rangeEpisode(number-1,true)
        if(previousId)board.previousId=previousId
        const item=await admitEpisode({reuseDone:auto,wanSelection,expectedRevision,expectedImage,expectedWriter,board,opening:previousId&&board.generator!=='identity'?undefined:opening,ratio,seconds:board.cadence,signal},number,end)
        if(item.modelRevision&&!expectedRevision){
          if(item.generator==='wan')wanSelection=JSON.stringify(item.modelFiles.slice(0,3).map(file=>file.name))
          expectedRevision=item.modelRevision
        }
        expectedImage??=item.imageRevision
        expectedWriter??=item.dialogueWriter?.digest
        savePosition(number,previousId)
        if(item.status==='done')reused++
        if(auto&&['paused','failed'].includes(item.status))throw Error('มีงานเดิมหยุดอยู่ ตรวจคิวแล้วกดทำต่อ')
        if(review)await reviewBeforeNext(item,signal,message=>feedback('ตอน '+number+' / '+end+' · '+message))
        sent++
        $('progress').value=100*sent/count
        previousId=chain?item.id:undefined
        savePosition(number+1,previousId)
      }
      return 'ตอน '+start+'–'+end+' อยู่ในคิวแล้ว · ใช้ผลเดิม '+reused+' ตอน · ดาวน์โหลด MP4 แยกตามตอน'
    }catch(err){
      if(!signal.aborted)window.aigenError('ส่งคิว',err,'ตอน '+number)
      return 'ยืนยันแล้ว '+sent+' / '+count+' งาน · ตอน '+number+' · '+
        (signal.aborted?'หยุดส่งแล้ว':err.message)+' · ดูงานที่คิวรับไว้ก่อนส่งซ้ำ'
    }finally{
      await refresh()
    }
  })
}

const resumeKey='aigen.update.resume'
const resumeSelects=['generator','ratio','resolution','smoothing','heatLimit','episodeRest']
const resumeChecks=['pipeline','audio','chainEpisodes','reviewRange','normalize','deflicker','denoise','clarity']
function resumeControls(values){
  for(const id of resumeSelects){
    const el=$(id)
    if(!el.disabled&&Array.from(el.options).some(o=>!o.disabled&&o.value===values[id]))el.value=values[id]
  }
  showPicture()
  for(const id of resumeChecks){
    if(!$(id).disabled&&typeof values[id]==='boolean')$(id).checked=values[id]
  }
  const {fromEpisode:start,toEpisode:end}=values
  if(Number.isInteger(start)&&Number.isInteger(end)&&start>=1&&end>=start&&end<=project.episodes.length){
    $('fromEpisode').value=start
    $('toEpisode').value=end
  }
  smoothHint()
  showPicture()
  showPrevious()
  update()
}
let resumeEdit
if(window.installedBuild&&window.chrome?.webview){
  try{
    const saved=JSON.parse(localStorage.getItem(resumeKey))
    if(saved?.build<=window.installedBuild&&saved.page===location.pathname&&
       saved.seed===project.seed&&saved.title===project.title&&Number.isInteger(saved.episode)&&project.episodes[saved.episode]){
      resumeEdit=saved
      index=saved.episode
    }
  }catch{}
}
await openEpisode(index)
if(resumeEdit&&schedule&&!firstLoadError){
  if(Number.isInteger(resumeEdit.shot)&&schedule.shots[resumeEdit.shot]){
    $('shotList').selectedIndex=resumeEdit.shot
    showShot()
  }
  localStorage.removeItem(resumeKey)
  requestAnimationFrame(()=>scrollTo(0,resumeEdit.top||0))
}
configure(await fetch('/api/status').then(r=>r.json()).catch(err=>{window.aigenError('สถานะระบบ',err);return ({telaIssue:'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้',formats:[]})}))
if(resumeEdit?.controls&&schedule&&!firstLoadError)resumeControls(resumeEdit.controls)
initQueue(items=>{savedJobs=items;showPrevious();showRange()})
window.saveForUpdate=async()=>{
  if(current||firstLoadError||!schedule||issues().length||!await persist(index))
    throw Error('ยังบันทึกตอนนี้ไม่ได้ ตรวจบทและรอให้งานเสร็จก่อนอัปเดต')
  const controls={fromEpisode:$('fromEpisode').valueAsNumber,toEpisode:$('toEpisode').valueAsNumber}
  for(const id of resumeSelects)controls[id]=$(id).value
  for(const id of resumeChecks)controls[id]=$(id).checked
  return {title:project.title,seed:project.seed,episode:index,shot:$('shotList').selectedIndex,controls}
}

$('probeModels').onclick=()=>job('ตรวจชุดวิดีโอในเครื่อง',async signal=>{
  const panel=$('modelAdvice')
  panel.replaceChildren()
  const scan=await fetch('/api/image-models',{method:'POST',signal,headers:{'X-Aigen-Scan':'1','X-Aigen-Pack':'ref'}})
  let scanned=false
  await readEvents(scan,event=>{if(event.status)scanned=true})
  if(!scanned)throw Error('ไม่ได้รับผลตรวจโมเดล')
  const device=await fetch('/api/status',{signal}).then(r=>r.json())
  const assets=await seriesAssets(signal).catch(()=>null)
  const comfy=await fetch('/api/comfy',{signal}).then(r=>r.json()).catch(()=>null)
  signal.throwIfAborted()
  const saved=localStorage.getItem('aigen.wan.files')
  let pins
  try{pins=JSON.parse(saved)}catch{pins=true}
  const {low,options}=queueChoices(device,comfy,pins,project.reference)
  const summary=document.createElement('small')
  const mib=value=>value==null?'ไม่ทราบ':Math.round(value)+' MiB'
  summary.textContent='VRAM ว่าง '+mib(device.vramFreeMiB)+' · RAM ว่าง '+mib(device.ramAvailableMiB)+
    (low?' · ให้ Wan 5B มาก่อนเมื่อหน่วยความจำจำกัด':' · ให้ Tela มาก่อนตามภาพอ้างอิง')+
    ' · ประเมินจากไฟล์และสเปก ยังไม่ยืนยันว่าเรนเดอร์ได้'
  panel.append(summary)
  showStageAdvice(panel,device,assets)
  let first=true
  for(const choice of options){
    const row=document.createElement('section'),title=document.createElement('strong')
    title.textContent=choice.label+(choice.format?' · '+choice.format.toUpperCase():'')
    row.append(title)
    panel.append(row)
    if(choice.issue||!device.smoothModes?.length){
      const reason=document.createElement('small')
      reason.textContent=choice.issue||'ต้องมีตัวเพิ่มเฟรมสำหรับ 60 fps'
      row.append(reason)
      continue
    }
    const apply=document.createElement('button')
    apply.type='button'
    apply.textContent=first?'ใช้ชุดแนะนำ':'ใช้ชุดนี้'
    first=false
    row.append(apply)
    apply.onclick=()=>{
      if(current)return
      if((choice.id==='identity'&&!project.reference)||(choice.id==='wan'&&saved!==localStorage.getItem('aigen.wan.files'))){
        panel.textContent='ภาพหรือไฟล์ที่เลือกเปลี่ยนไป กรุณาตรวจอีกครั้ง'
        return
      }
      if($('pipeline').checked&&(!device.pipeline?.configured||!device.audioExport)){
        panel.textContent='ชุดพากย์ห้าขั้นยังไม่พร้อม ตรวจคลังหรือปิดโหมดนี้ก่อน'
        return
      }
      if($('audio').checked&&!$('pipeline').checked&&(choice.id!=='tela'||!device.audioVae||!device.audioExport)){
        panel.textContent='ชุดนี้ใช้เสียง H3 ที่เลือกไม่ได้ ปิดเสียง H3 หรือเลือกโหมดพากย์ก่อน'
        return
      }
      clearSource()
      const picture={resolution:$('resolution').value,smoothing:$('smoothing').value,clarity:$('clarity').checked}
      const oldFormat=$('format').value
      $('generator').value=choice.id
      configure(device)
      if(device.upscale)$('resolution').value=picture.resolution
      if(device.smoothModes.includes(picture.smoothing))$('smoothing').value=picture.smoothing
      if(device.clarity)$('clarity').checked=picture.clarity
      smoothHint()
      if(choice.format){
        $('format').value=choice.format
        $('format').dispatchEvent(new Event('change'))
      }else if(device.formats?.includes(oldFormat)){
        $('format').value=oldFormat
        applyProfile()
      }
      $('generator').dispatchEvent(new Event('change'))
      panel.textContent='เลือก '+title.textContent+' สำหรับคิวแล้ว ตรวจบท ภาพ และเสียงก่อนเข้าคิว'
    }
  }
  return 'ตรวจชุดวิดีโอแล้ว เลือกชุดที่ต้องการในส่วนคิว'
})

function showStageAdvice(panel,device,assets){
  const episode=ep()
  const lines=speechLines(episode)
  const incomplete=lines.filter(line=>!line?.th?.trim()||!line?.zh?.trim()).length
  const slots=new Set(lines.map(line=>Number(line?.slot??0)))
  const unavailable=[...slots].filter(slot=>!assets?.voices?.includes(slot))
  const row=document.createElement('section')
  const heading=document.createElement('strong')
  heading.textContent='โหมดพากย์ 5 ขั้น · ตอน '+(index+1)+' ณ เวลาตรวจ'
  row.append(heading)
  const note=text=>{
    const line=document.createElement('small')
    line.textContent=text
    row.append(line)
  }
  const report=name=>{
    const missing=assets?.groups?.[name]
    return name+' · '+(!missing?'ตรวจไม่ได้':missing.length?'ตรวจ '+missing.join(', '):'พบพาธครบ')
  }
  note('1 · '+(!incomplete?'บทจีนและไทยครบทุกช็อต ใช้บทเองได้':
    'บทไม่ครบ '+incomplete+' ช็อต · '+(device.writer?'ตั้งค่า Ollama แล้ว':'เติมบททั้งสองภาษาหรือเลือกโมเดลใน Ollama')))
  note('2 · '+(project.reference?'ใช้ภาพอ้างอิงที่แนบไว้ ข้าม SDXL':
    report('SDXL')+' · '+report('Donghua LoRA (เสริม)')+' · ใช้ภาพเปิดเองได้'))
  note('3 · เลือกเอนจินวิดีโอจากรายการด้านล่าง')
  note('4 · '+report('CosyVoice 3')+' · '+report('LatentSync'))
  note(!assets?'ตรวจช่องเสียงไม่ได้':unavailable.length?
    'ตรวจ WAV และข้อความถอดเสียงช่อง '+unavailable.join(', '):'พบตัวอย่างเสียงและข้อความช่อง '+[...slots].join(', '))
  note('5 · '+report('SPAN ONNX')+(device.audioExport?'':' · ต้องมี FFmpeg พร้อม AAC'))
  note(device.pipeline?.issue||'ตรวจเฉพาะการตั้งค่าและไฟล์ กดตรวจใหม่หลังเปลี่ยนตอนหรือแก้บท')
  panel.append(row)
}

function focusDesk(enabled){
  document.querySelector('.view-series').classList.toggle('focused',enabled)
  $('focusDesk').setAttribute('aria-pressed',String(enabled))
  $('focusDesk').textContent=enabled?'แสดงแผนตอน':'ซ่อนแผนตอน'
}
$('focusDesk').onclick=()=>focusDesk($('focusDesk').getAttribute('aria-pressed')!=='true')
for(const link of document.querySelectorAll('.cutbar a[href="#plan"],.cutbar a[href="#models"]'))
  link.addEventListener('click',()=>focusDesk(false))
window.addEventListener('hashchange',()=>{
  if(['#plan','#models','#credits'].includes(location.hash))focusDesk(false)
})
