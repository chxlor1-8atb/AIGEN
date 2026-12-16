import {readEvents} from './models.js'
import {tones,draw} from './art.js'
import {sizes,planVideo} from './plan.js'
import {configureVideo,renderVideo,updatePlan} from './video.js'
const $=id=>document.getElementById(id)
const make=tag=>document.createElement(tag)
let mode=0,tone=0,ratio=0
let current
let localIssue='กำลังตรวจโมเดล กรุณารอสักครู่',localFormat
function useLocal(){return mode!==2&&!useGenerationModel()&&['local','sdxl'].includes($('engine').value)}
function configureStill(data){
 const p=data.ref
 localFormat=p?.nativeImage?'native':p?.formats?.find(f=>f===p.target)||p?.formats?.[0]
 const missing=[!localFormat&&'H3-Image หรือ Ref2VA',!p?.textEncoder&&'Qwen3-VL INT8',!p?.imageVae&&'Image VAE'].filter(Boolean)
 localIssue=!p||p.textEncoder===undefined?p?.telaIssue||data.telaIssue||'ตรวจ Tela ไม่สำเร็จ':
   missing.length?'ยังขาด '+missing.join(' · '):''
 $('localInfo').textContent=localIssue||'พบโมเดล '+(localFormat==='native'?'H3-Image INT8':'Ref2VA '+localFormat.toUpperCase())+' · '+p.gpu+' · VRAM ว่าง '+p.vramFreeMiB+' MiB'
}
let plannedBytes=null
const gb=n=>(n/1e9).toFixed(2)+' GB'
async function manageModels(scan){
 if(current)return
 const job=current=new AbortController()
 const label=$('installInfo'),progress=$('installProgress')
 const headers={}
 if(scan)headers['x-aigen-scan']='1'
 else if(plannedBytes!==null)headers['x-aigen-bytes']=String(plannedBytes)
 plannedBytes=null
 const controls=[...document.querySelectorAll('section button:not(#stopInstall),section select')].filter(c=>!c.disabled)
 controls.forEach(c=>c.disabled=true)
 $('stopInstall').hidden=false
 label.textContent='กำลังตรวจไฟล์…'
 let plan=false,finished=false
 try{
   const response=await fetch('/api/image-models',{method:'POST',headers,signal:job.signal})
   await readEvents(response,e=>{
     if(e.label){
       progress.hidden=!e.size
       label.textContent=e.label
       if(e.size){
         progress.max=e.size
         progress.value=e.bytes
         label.textContent+=' · '+gb(e.bytes)+' / '+gb(e.size)
       }
     }
     if(e.plan){
       plan=true
       label.textContent=e.plan.join(' · ')+' — ต้องโหลด '+gb(e.total)+' · ว่าง '+gb(e.free)+(e.space?'':' · พื้นที่ไม่พอ')
       if(e.space)plannedBytes=e.total
     }
     if(e.profile){
       finished=true
       configureStill({ref:e.profile})
       if(!plan)label.textContent=localIssue||'พร้อมสร้างภาพ กด Ctrl + Enter'
     }
   })
   if(!finished)throw Error('การเชื่อมต่อขาด กดตรวจอีกครั้ง')
 }catch(e){
   label.textContent=job.signal.aborted?'หยุดแล้ว กดดูขนาดเพื่อต่อจากไฟล์เดิม':e.message
   if(!job.signal.aborted)window.aigenError?.('ดาวน์โหลดโมเดล',e)
 }finally{
   current=null
   controls.forEach(c=>c.disabled=false)
   progress.hidden=$('stopInstall').hidden=true
   $('installLocal').textContent=plannedBytes===null?'ดูขนาดก่อนติดตั้ง':'ยืนยันดาวน์โหลด '+gb(plannedBytes)
 }
}
$('checkLocal').onclick=()=>manageModels(true)
$('installLocal').onclick=()=>manageModels(false)
$('stopInstall').onclick=()=>current?.abort()
async function localImage(text,signal){
 const sdxl=$('engine').value==='sdxl'
 if(!sdxl&&localIssue)throw Error(localIssue)
 if(text.startsWith('@')||/[|\0]/.test(text))throw Error('ใช้คำอธิบายภาพเดียวโดยไม่ใส่ | หรือขึ้นต้นด้วย @')
 const body=new FormData()
 const seed=crypto.getRandomValues(new Uint32Array(1))[0]%2000000000
 for(const [key,value] of Object.entries({mode:sdxl?'sdxl':'still',format:localFormat||'',budget:'auto',seed,ratio,detail:'studio',text}))body.set(key,value)
 let file
 const response=await fetch('/api/video',{method:'POST',body,signal})
 await readEvents(response,event=>{
   if(event.label)$('phase').textContent=event.label
   if(event.file)file=event.file
 })
 if(!file)throw Error('ไม่ได้รับไฟล์ PNG จากเอนจิน')
 const png=await fetch(file,{signal})
 if(!png.ok||!png.headers.get('content-type')?.startsWith('image/png'))throw Error('อ่านผลภาพจาก Tela ไม่สำเร็จ')
 return png.blob()
}
function useGenerationModel(){return mode!==0 && ['tela','wan','wan-rife'].includes($('renderer').value)}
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
 const ai=useGenerationModel()
 $('videoMode').hidden=!mode
 $('promptBox').required=mode!==2||ai
 $('textMode').hidden=mode===2&&!ai
 $('stillEngine').hidden=ai
 $('motion').hidden=!mode
 const sdxl=$('engine').value==='sdxl'
 $('sdxlTip').hidden=!useLocal()||!sdxl
 $('localPanel').hidden=!useLocal()||sdxl
 $('palette').hidden=useLocal()||mode===2||ai||$('engine').selectedIndex===1
 $('hint').hidden=!ai&&$('engine').selectedIndex===1
 $('hint').textContent=useLocal()?'ประมวลผลด้วยโมเดลในเครื่อง ไม่มีการส่งไป OpenAI':ai&&$('renderer').value.startsWith('wan')?'บรรยายเหตุการณ์และการเคลื่อนกล้องในช็อตเดียว':ai ? 'บอกทิศทางการเคลื่อนไหวของตัวแบบและกล้อง ใช้ || แบ่งคำสั่งตามช่วงได้' :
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
 configureStill(data)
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
 const scale=Math.max(w/(img.videoWidth||img.width),h/(img.videoHeight||img.height))*zoom
 const a=(img.videoWidth||img.width)*scale,b=(img.videoHeight||img.height)*scale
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
 const previous=$('stage').querySelector('video')
 if(previous){
   previous.pause()
   previous.removeAttribute('src')
   previous.load()
 }
 const video=format!=='png'
 const media=make(video?'video':'img')
 media.src=url
 if(video){media.controls=true;media.muted=true;media.loop=true;media.autoplay=true}
 else media.alt='ผลงาน AIGEN'
 $('stage').replaceChildren(media)
 $('info').textContent=description
 $('save').hidden=false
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
 const ai=useGenerationModel()
 const plan=video&&engine!=='webm' ? planVideo(engine,seconds,ratio) : null
 const original=useLocal()&&!video
 const [width,height]=plan?[plan.width,plan.height]:sizes[ratio]
 if(!original){canvas.width=width;canvas.height=height}
 let preview
 let blob
 if((mode!==2||ai)&&!text)throw Error('กรุณาใส่คำอธิบายภาพ')
 if(mode===2)blob=$('file').files[0]
 else if(!ai){
  if(useLocal())blob=await localImage(text,signal)
  else if($('engine').selectedIndex===1){
   const response=await fetch('/api/image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,ratio}),signal})
   if(!response.ok)throw Error('สร้างภาพไม่สำเร็จ กรุณาตรวจสอบคีย์และโควตา OpenAI')
   blob=await response.blob()
  }else draw(canvas,text,tone)
 }
 if(blob){
  const image=await createImageBitmap(blob)
  try{
    // Keep the PNG as the output. Downsample directly to the history thumbnail.
    if(original)preview={width:image.width,height:image.height,src:thumbnail(image)}
    else fit(canvas,image)
  }finally{image.close()}
 }
 signal.throwIfAborted()
 const format=!video?'png':plan?'mp4':'webm'
 let output
 if(plan)output=await renderVideo({canvas:ai&&mode===1?null:canvas,text,ratio,seconds,signal})
 else if(video)output=await clip(canvas,seconds*1000,signal)
 else if(useLocal())output=blob
 else output=await new Promise(resolve=>canvas.toBlob(resolve))
 signal.throwIfAborted()
 const url=URL.createObjectURL(output)
 const length=ai?(plan.frames/plan.fps).toFixed(2):seconds
 const dimensions=preview||canvas
 const desc=dimensions.width+' × '+dimensions.height+' · '+format.toUpperCase()+(video?' · '+length+' วินาที':'')
 const item=make('button'),thumb=make('img')
 thumb.alt=desc
 if(!ai||mode===2)thumb.src=preview?.src||thumbnail(canvas)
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
   thumb.src=thumbnail(player)
  },{once:true})
 }
}

$('promptBox').onkeydown=e=>{
 if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!e.isComposing&&!current){
   e.preventDefault()
   $('controls').requestSubmit()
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
 $('work').hidden=false
 updatePlan(ratio)
 $('actions').scrollIntoView({block:'nearest'})
 $('progress').removeAttribute('value')
 $('phase').textContent=!mode?'กำลังเตรียมภาพ':$('renderer').value==='webm'?'กำลังบันทึก':'กำลังเตรียมข้อมูล'
 try{
  await generate(current.signal)
  $('stage').scrollIntoView({block:'nearest'})
 }catch(err){
  if(!current.signal.aborted)window.aigenError?.('สตูดิโอภาพ',err)
  updatePlan(ratio)
  $('error').textContent=current.signal.aborted?(mode&&$('renderer').value.startsWith('wan')?'หยุดรอแล้ว ตรวจงานที่กำลังรันใน ComfyUI':'ยกเลิกแล้ว'):
   err.name==='Error'?err.message:!mode?'สร้างภาพไม่ได้ ตรวจการเชื่อมต่อกับ AIGEN และไฟล์ PNG':'ตรวจสอบไฟล์ภาพ การเชื่อมต่อ และรูปแบบวิดีโอ'
 }finally{
  current=null
  $('work').hidden=true
  controls.forEach(c=>c.disabled=false)
  $('create').textContent=mode?'✦　สร้างวิดีโอ':'✦　สร้างภาพ'
 }
}
// Never start inference before explicit submission.
refresh()
await init()
