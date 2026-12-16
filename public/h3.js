import {engineSummary,readEvents,recommendedFormat,formatLabels} from './models.js'
import {longTake} from './plan.js'

const $=id=>document.getElementById(id)
const mode=()=>$('mode').value
const video=()=>['fl','ref'].includes(mode())
const fix=()=>mode().startsWith('fix')
const mp4=()=>video()||mode()==='fixVideo'
const profile=()=>mode()==='fl'?status:status.ref||{}
const hints={
  fl:'เริ่มจากข้อความหรือแนบภาพเพื่อกำหนดเฟรมแรก',
  ref:'แนบภาพตัวละครเพื่อนำลักษณะไปใช้ในฉากใหม่',
  still:'สร้าง PNG จากข้อความด้วย Ref2VA และ Image VAE',
  fixStill:'ใช้ PNG ต้นฉบับและหน้ากาก PNG ที่ขนาดเท่ากัน',
  fixVideo:'ซ่อมคลิปต้นทาง MP4 ก่อนเพิ่มเฟรม ใช้หน้ากาก MP4 ความยาวเท่ากัน ทั้งคู่ต้องเป็น 24 fps ขนาดไม่เกิน 2.1 MP และมี 39–226 เฟรมตามกริด 17k + 5 เช่น 192 เฟรม (8 วินาที)'
}
let status={},controller,url
function configure(){
  const p=profile()
  $('status').textContent=[engineSummary(status.telaEngine),status.gpu||status.telaIssue].filter(Boolean).join(' · ')
  const gib=n=>(n/1024).toFixed(1)
  if(status.vramTotalMiB&&Number.isFinite(status.vramFreeMiB)){
    $('status').textContent+=' · VRAM ว่างเมื่อเริ่มตรวจ '+gib(status.vramFreeMiB)+' / '+gib(status.vramTotalMiB)+' GiB'
    if(Number.isFinite(status.ramAvailableMiB))$('status').textContent+=' · RAM ว่าง '+gib(status.ramAvailableMiB)+' GiB'
  }
  $('modeHint').textContent=hints[mode()]
  $('dimensions').hidden=fix()
  $('length').hidden=$('audioBox').hidden=$('lineBox').hidden=!video()
  $('stillSize').hidden=mode()!=='still'
  $('sourceBox').hidden=mode()==='still'
  $('sourceLabel').textContent=fix()?'ต้นฉบับ':mode()==='fl'?'ภาพเปิด PNG (ถ้ามี)':'ภาพอ้างอิง PNG'
  $('maskBox').hidden=!fix()
  $('source').accept=$('mask').accept=mode()==='fixVideo'?'video/mp4':'image/png'
  const formats=p.formats||[]
  $('format').replaceChildren(...formats.map(k=>new Option(formatLabels[k],k)))
  if(formats.length)$('format').value=recommendedFormat(p)
  if(!formats.length)$('format').add(new Option('ยังไม่มีไฟล์',''))
  $('format').disabled=!formats.length
  $('convert').disabled=!p.canConvert
  $('convert').textContent='แปลง '+(mode()==='fl'?'FL2VA':'Ref2VA')+' เป็น '+(p.target?.toUpperCase()||'4 บิต')
  $('reason').textContent=p.reason||(!p.canConvert?'ตรวจชุดโมเดลด้วย tela doctor':'เก็บไฟล์ INT8 เดิมไว้')
  $('audio').disabled=!(p.audioVae&&status.audioExport)
  if($('audio').disabled)$('audio').checked=false
  $('audioHint').textContent=$('audio').disabled?'ต้องใช้ Audio VAE และ FFmpeg พร้อม AAC':'เปิดสำหรับบทพูดและเสียงบรรยากาศ'
  $('writer').textContent=status.writer?'ใช้ Ollama ในเครื่องและเก็บบทพูดไทยตามที่กรอก':'เลือก Qwen3 ในหน้าโมเดลเพื่อเปิดการแปลง หรือวางพรอมต์เอง'
  update()
}
function update(){
  const p=profile(),sec=$('seconds').valueAsNumber
  let issue='',info=''
  if(video()){
    try{
      const plan=longTake(sec,$('ratio').selectedIndex)
      info=plan.width+' × '+plan.height+' · '+plan.count+' ช่วง · '+plan.outputFrames+' เฟรม · 60 fps'
    }catch{issue='เลือกความยาว 20–60 วินาทีเป็นจำนวนเต็ม'}
  }
  if(!p.formats?.length)issue='ยังไม่พบ checkpoint สำหรับโหมดนี้'
  else if(!p.textEncoder)issue='ต้องติดตั้ง Qwen3-VL INT8 สำหรับ H3'
  else if(mp4()?!p.videoVae:!p.imageVae)issue=mp4()?'ต้องติดตั้ง Video VAE':'ต้องติดตั้ง Image VAE'
  else if(video()&&!status.smoothModes?.includes('light'))issue='ต้องติดตั้ง FFmpeg พร้อม framerate และ libx264'
  else if((fix()||mode()==='ref')&&!$('source').files.length)issue='เลือกไฟล์ต้นฉบับ'
  else if(fix()&&!$('mask').files.length)issue='เลือกหน้ากากขาวดำ'
  else if(!$('prompt').value.trim())issue='กรอกพรอมต์ที่ใช้เรนเดอร์'
  else if(!video()&&$('prompt').value.includes('||'))issue='กรุณาใช้พรอมต์เดียวสำหรับภาพนิ่งและ FaceFix'
  else if(video()&&/<d>/i.test($('prompt').value)&&!$('audio').checked)issue='พรอมต์มีบทพูด ให้เปิดสร้างเสียงพร้อมภาพ'
  else if(!$('seed').value||!$('seed').validity.valid)issue='ใช้ seed ตั้งแต่ 0 ถึง 2,000,000,000'
  $('hint').textContent=issue||'เปิดหน้านี้ไว้จนจบงาน'
  $('estimate').textContent=info
  $('create').disabled=!!issue
  $('translate').disabled=!status.writer||!$('idea').value.trim()
  $('promptSave').disabled=!$('prompt').value.trim()
}
$('mode').onchange=()=>{
  $('source').value=$('mask').value=''
  configure()
}
for(const id of ['idea','prompt','seconds','ratio','source','mask','audio','seed'])$(id).oninput=update
$('stop').onclick=()=>controller?.abort()
async function job(label,fn){
  if(controller)return
  controller=new AbortController()
  $('settings').inert=$('words').inert=true
  $('stop').hidden=false
  $('phase').textContent=label
  try{$('phase').textContent=await fn(controller.signal)}
  catch(e){if(!controller.signal.aborted)window.aigenError('MiniMax H3',e);$('phase').textContent=controller.signal.aborted?'ยกเลิกแล้ว':e.message}
  finally{
    $('settings').inert=$('words').inert=false
    $('stop').hidden=true
    controller=null
    update()
  }
}
function post(path,data,signal){
  return fetch('/api/'+path,{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
}
$('translate').onclick=()=>job('กำลังจัดพรอมต์ด้วย Ollama',async signal=>{
  const line=video()?$('line').value.trim():''
  const r=await post('h3-prompt',{mode:mode(),idea:$('idea').value,line,reference:!!$('source').files.length},signal)
  if(!r.ok)throw Error(await r.text())
  $('prompt').value=(await r.json()).text
  if(line&&!$('audio').disabled)$('audio').checked=true
  return 'แปลงแล้ว ตรวจพรอมต์ก่อนเรนเดอร์'
})
$('promptSave').onclick=()=>{
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([$('prompt').value],{type:'text/plain;charset=utf-8'}))
  a.download='AIGEN-H3.txt'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('convert').onclick=()=>job('ตรวจโมเดลต้นทาง',async signal=>{
  const r=await post(mode()==='fl'?'convert':'convert-ref',{},signal)
  let done
  await readEvents(r,e=>{
    if(e.label)$('phase').textContent=e.label
    if(e.converted)done=e
  })
  if(!done)throw Error('ไม่ได้รับผลการแปลง')
  status={...status,...done.status}
  configure()
  $('format').value=done.converted
  return 'แปลงและเลือก '+done.converted.toUpperCase()+' แล้ว'
})
$('create').onclick=()=>job('เตรียมไฟล์',async signal=>{
  const body=new FormData()
  for(const id of ['mode','format','budget','seed','detail','seconds'])body.set(id,$(id).value)
  body.set('ratio',$('ratio').selectedIndex)
  body.set('audio',video()&&$('audio').checked?'1':'0')
  body.set('text',$('prompt').value)
  for(const id of ['source','mask'])if($(id).files[0])body.set(id,$(id).files[0])
  let file
  const r=await fetch('/api/video',{method:'POST',body,signal})
  await readEvents(r,e=>{
    if(e.file)file=e.file
    if(e.label)$('phase').textContent=e.label
  })
  if(!file)throw Error('ไม่ได้รับไฟล์')
  const result=await fetch(file,{signal})
  if(!result.ok)throw Error('ดาวน์โหลดไม่สำเร็จ')
  const blob=await result.blob()
  if(url)URL.revokeObjectURL(url)
  url=URL.createObjectURL(blob)
  for(const el of document.querySelectorAll('#result video,#result img')){
    el.hidden=mp4()!==(el.tagName==='VIDEO')
    if(el.hidden)el.removeAttribute('src')
    else el.src=url
  }
  $('result').hidden=false
  $('result').scrollIntoView({block:'nearest'})
  $('download').href=url
  $('download').download='AIGEN-'+mode()+(mp4()?'.mp4':'.png')
  return 'สร้างไฟล์แล้ว ตรวจผลงานก่อนดาวน์โหลด'
})
status=await fetch('/api/status').then(r=>r.json()).catch(err=>{window.aigenError('สถานะระบบ',err);return ({telaIssue:'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้'})})
configure()
