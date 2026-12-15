import {tones,draw} from './art.js'
import {sizes,planVideo} from './plan.js'
import {configureVideo,renderVideo,updatePlan} from './video.js'
const $=id=>document.getElementById(id)
const make=tag=>document.createElement(tag)
let mode=0,tone=0,ratio=0
let current
function useTela(){return mode!==0 && $('renderer').value==='tela'}
const ideas=['หิมะตกกลางป่าสนใต้แสงดาว','ทะเลสีทองท่ามกลางภูเขา','ทิวสนบนยอดเขาใต้ท้องฟ้าเต็มไปด้วยดาว']
tones.forEach(([name,a,b,c],i)=>{
 const btn=make('button')
 btn.type='button'
 btn.innerHTML='<em style="background:linear-gradient(145deg,'+[a,b,c].join(',')+')"></em>'+name
 btn.classList.toggle('active',i===0)
 $('colors').append(btn)
})
function switcher(parent,change){
 const buttons=[...parent.children]
 buttons.forEach((btn,i)=>btn.onclick=()=>{
  buttons.forEach(b=>b.classList.toggle('active',b===btn))
  change(i)
 })
}
function refresh(){
 $('upload').hidden=mode!==2
 $('file').required=mode===2
 const ai=useTela()
 $('videoMode').hidden=!mode
 $('promptBox').required=mode!==2||ai
 $('textMode').hidden=mode===2&&!ai
 $('stillEngine').hidden=ai
 $('motion').hidden=!mode
 $('palette').hidden=mode===2||ai||$('engine').selectedIndex===1
 $('hint').hidden=!ai&&$('engine').selectedIndex===1
 $('hint').textContent=ai ? 'บอกทิศทางการเคลื่อนไหวของตัวแบบและกล้อง ใช้ || แบ่งคำสั่งตามช่วงได้' :
  'ข้อความกำหนดรูปทรงภูเขา ลองใส่คำว่า ทะเล ดาว หรือ หิมะ'
 updatePlan(ratio)
 $('create').textContent=mode?'✦　สร้างวิดีโอ':'✦　สร้างภาพ'
 $('error').textContent=''
}
switcher(document.querySelector('nav'),i=>{mode=i;refresh()})
switcher($('colors'),i=>tone=i)
switcher($('ratios'),i=>{ratio=i;updatePlan(ratio)})
$('idea').onclick=()=>{
 const other=ideas.filter(v=>v!==$('promptBox').value)
 $('promptBox').value=other[Math.floor(Math.random()*other.length)]
}
$('engine').onchange=refresh
$('renderer').onchange=refresh
$('seconds').onchange=()=>updatePlan(ratio)
$('cancel').onclick=()=>current?.abort()
async function init(){
 const data=await fetch('/api/status').then(r=>r.json()).catch(err=>{window.aigenError('สถานะระบบ',err);return ({telaIssue:'ติดต่อเซิร์ฟเวอร์ไม่ได้'})})
 configureVideo(data,!current)
 if(!current)refresh()
 if(data.enabled){
  const option=$('engine').options[1]
  option.disabled=false;option.textContent='OpenAI · GPT Image 1 (มีค่าใช้จ่าย)'
 }
}
$('expand').onclick=()=>$('stage').requestFullscreen().catch(()=>$('error').textContent='เบราว์เซอร์นี้ไม่รองรับการแสดงเต็มจอ')
function fit(canvas,img,zoom=1){
 const {width:w,height:h}=canvas
 const scale=Math.max(w/img.width,h/img.height)*zoom
 const a=img.width*scale,b=img.height*scale
 canvas.getContext('2d').drawImage(img,(w-a)/2,(h-b)/2,a,b)
}
async function clip(source,duration,signal){
 const frame=source.cloneNode()
 const stream=frame.captureStream(30)
 try{
  const recorder=new MediaRecorder(stream,{mimeType:'video/webm'})
  const parts=[]
  const result=new Promise((resolve,reject)=>{
   recorder.ondataavailable=e=>parts.push(e.data)
   recorder.onstop=()=>resolve(new Blob(parts,{type:'video/webm'}))
   recorder.onerror=()=>reject(new Error('บันทึกวิดีโอไม่สำเร็จ'))
  })
  recorder.start()
  const start=performance.now()
  let t=0
  do{
   signal.throwIfAborted()
   t=Math.min(1,(performance.now()-start)/duration)
   fit(frame,source,1+.18*t)
   $('progress').value=t*100
   $('create').textContent='กำลังสร้างคลิป '+Math.round(t*100)+'%'
   await new Promise(resolve=>setTimeout(resolve,33))
  }while(t<1)
  recorder.stop()
  return await result
 }finally{stream.getTracks().forEach(track=>track.stop())}
}
function display(url,format,description){
 const video=format!=='png'
 const media=make(video?'video':'img')
 media.src=url
 if(video){media.controls=true;media.muted=true;media.loop=true;media.autoplay=true}
 else media.alt='ผลงาน AIGEN'
 $('stage').replaceChildren(media)
 $('info').textContent=description
 $('save').href=url
 $('save').download='AIGEN.'+format
}
function thumbnail(source) {
 const thumb=make('canvas')
 thumb.width=216
 thumb.height=148
 fit(thumb,source)
 return thumb.toDataURL('image/jpeg',.8)
}

async function generate(signal){
 const canvas=make('canvas')
 const text=$('promptBox').value.trim()
 const video=mode!==0
 const engine=$('renderer').value
 const seconds=Number($('seconds').value)
 const ai=useTela()
 const plan=video&&engine!=='webm' ? planVideo(engine,seconds,ratio) : null
 ;[canvas.width,canvas.height]=plan?[plan.width,plan.height]:sizes[ratio]
 let blob
 if((mode!==2||ai)&&!text)throw Error('กรุณาใส่คำอธิบายภาพ')
 if(mode===2)blob=$('file').files[0]
 else if(!ai){
  if($('engine').selectedIndex){
   const response=await fetch('/api/image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,ratio}),signal})
   if(!response.ok)throw Error('สร้างภาพไม่สำเร็จ กรุณาตรวจสอบคีย์และโควตา OpenAI')
   blob=await response.blob()
  }else draw(canvas,text,tone)
 }
 if(blob){
  const image=await createImageBitmap(blob)
  fit(canvas,image)
  image.close()
 }
 signal.throwIfAborted()
 const format=!video?'png':plan?'mp4':'webm'
 let output
 if(plan)output=await renderVideo({canvas:ai&&mode===1?null:canvas,text,ratio,seconds,signal})
 else if(video)output=await clip(canvas,seconds*1000,signal)
 else output=await new Promise(resolve=>canvas.toBlob(resolve))
 signal.throwIfAborted()
 const url=URL.createObjectURL(output)
 const length=ai?(plan.frames/plan.fps).toFixed(2):seconds
 const desc=canvas.width+' × '+canvas.height+' · '+format.toUpperCase()+(video?' · '+length+' วินาที':'')
 const item=make('button'),thumb=make('img')
 thumb.alt=desc
 if(!ai||mode===2)thumb.src=thumbnail(canvas)
 item.append(thumb)
 if(video)item.insertAdjacentHTML('beforeend','<span>▶ '+length+'s</span>')
 item.onclick=()=>display(url,format,desc)
 item.dataset.url=url
 const list=$('historyList')
 list.prepend(item)
 if(list.children.length>8){
  URL.revokeObjectURL(list.lastChild.dataset.url)
  list.lastChild.remove()
 }
 item.click()
 if(ai){
  const player=$('stage').firstChild
  player.addEventListener('loadeddata',()=>{
   canvas.getContext('2d').drawImage(player,0,0)
   thumb.src=thumbnail(canvas)
  },{once:true})
 }
}

document.querySelector('form').onsubmit=async e=>{
 e.preventDefault()
 if(current)return
 current=new AbortController()
 const controls=document.querySelectorAll('section button:not(#cancel),section input,section textarea,section select')
 controls.forEach(c=>c.disabled=true)
 $('create').textContent='กำลังสร้าง…'
 $('error').textContent=''
 $('work').hidden=!mode
 updatePlan(ratio)
 if(mode)$('actions').scrollIntoView({block:'nearest'})
 $('progress').removeAttribute('value')
 $('phase').textContent=$('renderer').value==='webm'?'กำลังบันทึก':'กำลังเตรียมข้อมูล'
 try{
  await generate(current.signal)
  $('stage').scrollIntoView({block:'nearest'})
 }catch(err){
  if(!current.signal.aborted)window.aigenError('สตูดิโอภาพ',err)
  updatePlan(ratio)
  $('error').textContent=current.signal.aborted?'ยกเลิกการสร้างวิดีโอแล้ว':
   err.name==='Error'?err.message:'ตรวจสอบไฟล์ภาพ การเชื่อมต่อ และรูปแบบวิดีโอ'
 }finally{
  current=null
  $('work').hidden=true
  controls.forEach(c=>c.disabled=false)
  $('create').textContent=mode?'✦　สร้างวิดีโอ':'✦　สร้างภาพ'
 }
}
// Allow drawing while Tela probes the local machine.
refresh()
await generate(new AbortController().signal)
await init()
