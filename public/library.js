import {readEvents,engineSummary} from './models.js'
const $=id=>document.getElementById(id)
const gb=n=>(n/1e9).toFixed(2)+' GB'
const message=text=>$('message').textContent=text
let ticket,current,status={},planned=null,ready=[],locked=false
function inventory(){
 const pack=$('pack').value
 const custom=['span','lora'].includes(pack)
 $('customLink').hidden=!custom
 if(pack.startsWith('repair-')){
   $('inventory').textContent='ตรวจเฉพาะไฟล์ที่ AIGEN เก็บดัชนีไว้ตั้งแต่ Preview 16 อ่านไฟล์เต็มบนดิสก์ก่อนเสนอซ่อม หากเปลี่ยนโมเดลเอง อย่ายืนยันซ่อมเพราะระบบจะคืนรุ่นที่ดาวน์โหลดไว้'
   $('device').textContent='SHA-256 · ตรวจในเครื่อง · ช่วงละ 16 MiB'
   $('go').href='/series.html'
   $('go').textContent='เปิดซีรีส์'
   return
 }
 if(custom){
   $('inventory').textContent=pack==='span'?'ใช้ ONNX แบบ RGB NCHW float32 ขนาดไดนามิก x2 หรือ x4':'เลือก LoRA ที่ใช้กับ SDXL นามสกุล .safetensors'
   $('device').textContent='ใช้กับ Python ที่เลือกติดตั้งใน Windows Setup'
   $('go').href=pack==='span'?'/series.html':'/index.html'
   $('go').textContent=pack==='span'?'เปิดซีรีส์':'สร้างภาพ'
   return
 }
 if(pack==='wan'){
   $('device').textContent='ComfyUI ในเครื่อง'
   $('inventory').textContent='Wan 2.2 TI2V 5B FP16 · UMT5 XXL · Wan VAE ลงใน COMFYUI_MODELS หรือ ComfyUI/models ในโฮม ค้นหาไฟล์ในโฟลเดอร์ย่อยด้วย ยกเว้นลิงก์และ junction'
   $('go').href='/index.html'
   $('go').textContent='เปิดภาพและคลิป'
   return
 }
 const p=pack==='fl'?status:status.ref||{}
 const image=pack==='image'
 const bundle=pack==='series'||pack==='studio'
 const models=bundle?[
   ['FL2VA',status.formats?.length],['Ref2VA',p.formats?.length],
   ['Qwen3-VL INT8',p.textEncoder],['Video VAE',p.videoVae],['Audio VAE',p.audioVae],
   ...(pack==='studio'?[['Image VAE',p.imageVae]]:[])
 ]:pack==='audio'?[['Audio VAE',p.audioVae]]:[
   [image?'H3-Image หรือ Ref2VA':pack==='fl'?'FL2VA':'Ref2VA',image&&p.nativeImage||p.formats?.length],
   ['Qwen3-VL INT8',p.textEncoder],
   [image?'Image VAE':'Video VAE',image?p.imageVae:p.videoVae]
 ]
 const box=$('inventory')
 box.replaceChildren()
 for(const [name,ok] of models){
   const row=document.createElement('div')
   row.textContent=name+' · '+(!p.gpu?'ยังตรวจไม่ได้':ok?'พบแล้ว':'ยังขาด')
   box.append(row)
 }
 $('device').textContent=[engineSummary(status.telaEngine),p.gpu,p.gpu&&'VRAM ว่าง '+p.vramFreeMiB+' MiB',
   !image&&!status.mp4&&'ต้องเตรียม FFmpeg และ ffprobe',pack==='audio'&&'ใช้ร่วมกับ FL2VA หรือ Ref2VA ต้องมี AAC'].filter(Boolean).join(' · ')
 $('go').href=image?'/index.html':bundle||pack==='fl'?'/series.html':'/h3.html'
 $('go').textContent=image?'สร้างภาพ':bundle||pack==='fl'?'เปิดซีรีส์':'เปิด MiniMax H3'
}
function controls(){
 for(const el of document.querySelectorAll('main button,main select'))el.disabled=!!current
 $('fileLink').disabled=!!current
 $('cancel').hidden=!current
 $('cancel').disabled=false
 $('selectWriter').disabled=!!current||locked
 $('selectWriter').textContent=ready.includes($('choice').value)?'เลือกใช้โมเดลนี้':'ดาวน์โหลดและเลือกใช้'
 const repair=$('pack').value.startsWith('repair-')
 $('getPack').textContent=repair?(planned===null?'ตรวจความสมบูรณ์':'ยืนยันซ่อมและแทนที่ไฟล์ · '+gb(planned)):planned===null?'ดูขนาดก่อนติดตั้ง':'ยืนยันดาวน์โหลด '+gb(planned)
}
async function run(action){
 if(current)return
 const writer=action==='writer'||action==='select'
 const headers={}
 if(writer){
   if(action==='select'){
     const name=$('choice').value
     if(!ready.includes(name)&&!confirm('ให้ Ollama ดาวน์โหลด '+name+' และใช้เขียนบทหรือไม่? ใช้พื้นที่หลาย GB'))return
     headers['X-Aigen-Writer']=name
   }
 }else{
   headers['X-Aigen-Pack']=$('pack').value
   if(!$('customLink').hidden)headers['X-Aigen-Source']=$('fileLink').value.trim().split('?')[0]
   if(action==='scan')headers['X-Aigen-Scan']='1'
   else if(planned!==null)headers['X-Aigen-Bytes']=String(planned)
   if(ticket&&planned!==null&&action!=='scan')headers['X-Aigen-Ticket']=ticket
   ticket=undefined
   planned=null
 }
 const job=current=new AbortController()
 controls()
 message('กำลังติดต่อ '+(writer?'Ollama':'Tela')+'…')
 let finished=false,quote=false
 try{
   const res=await fetch(writer?'/api/writer-models':'/api/image-models',{method:'POST',headers,signal:job.signal})
   await readEvents(res,e=>{
     if(e.label){
       $('meter').hidden=!e.size
       if(e.size){$('meter').max=e.size;$('meter').value=e.bytes}
       message(e.label+(e.size?' · '+gb(e.bytes)+' / '+gb(e.size):''))
     }
     if(e.verified){
       quote=true
       message(e.verified.length?'ตรวจครบ · '+e.verified.join(' · '):'ไม่พบดัชนีสำหรับชุดนี้ ไฟล์เดิมยังไม่ได้ตรวจ')
     }
     if(e.plan){
       quote=true
       if(e.space){planned=e.total;ticket=e.ticket}
       message(e.plan.join(' · ')+' · ต้องโหลด '+gb(e.total)+(e.needed?' · พื้นที่ชั่วคราว '+gb(e.needed):'')+' · ว่าง '+gb(e.free)+(e.space?'':' · พื้นที่ไม่พอ'))
     }
     if(e.status){
       components().catch(()=>{})
       status=e.status
       inventory()
       if($('pack').value==='wan'){
         if(!quote)message('กดตรวจ ComfyUI เพื่อดูว่าเครื่องพบไฟล์ครบหรือไม่')
         awaitWanScan()
       }else if(!quote)message('ตรวจไฟล์แล้ว ดูรายการด้านบน')
       finished=true
     }
     if(e.ready){
       ready=e.ready
       locked=e.locked
       const best=status.vramFreeMiB>=8192&&status.ramAvailableMiB>=12288?'qwen3:8b':'qwen3:4b'
       if(ready.includes(e.selected))$('choice').value=e.selected
       else if(action==='writer'&&!locked)$('choice').value=ready.includes(best)?best:ready[0]||best
       $('writerState').textContent=(locked?'กำหนดผ่าน AIGEN_OLLAMA_MODEL · ':'')+(e.selected||'ยังไม่ได้เลือก')+' · ติดตั้งแล้ว '+(ready.join(', ')||'ไม่มี Qwen3 ในรายการ')
       message('อ่านรายการ Ollama แล้ว')
       finished=true
     }
   })
   if(!finished)throw Error('การเชื่อมต่อขาด ลองตรวจอีกครั้ง')
 }catch(e){
   const text=job.signal.aborted?'หยุดแล้ว':e.message
   message(text)
   if(writer)$('writerState').textContent=text
   if(!job.signal.aborted)window.aigenError?.('คลังโมเดล',e)
 }finally{
   current=null
   $('meter').hidden=true
   controls()
 }
}
$('pack').onchange=()=>{planned=null;inventory();controls();message('กดดูขนาดเพื่อตรวจไฟล์ที่ขาด')}
$('choice').onchange=controls
$('cancel').onclick=()=>current?.abort()
$('getPack').onclick=()=>run('pack')
$('selectWriter').onclick=()=>run('select')
$('rescan').onclick=()=>run('writer')
async function components(){
 const data=await fetch('/api/components').then(r=>r.json())
 $('extras').replaceChildren()
 for(const [name,missing] of Object.entries(data)){
   const row=document.createElement('p')
   row.textContent=name+' · '+(missing.length?'ตรวจ '+missing.join(', '):'พบพาธครบ')
   $('extras').append(row)
 }
}
$('scan').onclick=()=>{components().catch(()=>{$('extras').textContent='อ่านรายการไม่ได้'});run('scan')}
controls()
await Promise.all([components().catch(()=>{$('extras').textContent='อ่านรายการไม่ได้'}),
 fetch('/api/status').then(r=>r.json()).then(data=>{status=data;inventory()}).catch(()=>message('ติดต่อ AIGEN ไม่สำเร็จ'))])
if(!current)await run('writer')

async function awaitWanScan(){
 const state=$('wanState')
 $('wanOptions').replaceChildren()
 state.textContent='กำลังตรวจ ComfyUI…'
 try{
   const {missing,rife,selected}=await fetch('/api/comfy').then(r=>r.json())
   state.textContent=(missing.length?'ตรวจเพิ่มเติม · '+missing.join(', '):'พบไฟล์ Wan 5B')+
     ' · '+(rife?'พบโหนด RIFE VFI':'ไม่พบโหนด RIFE VFI')
   const pinned=JSON.parse(localStorage.getItem('aigen.wan.files')||'null')
   const fields=[]
   for(const [i,{loader,name,choices}] of (selected||[]).entries()){
     const label=document.createElement('label'),select=document.createElement('select')
     label.textContent=loader+' · อัตโนมัติ '+(name||'ไม่พบ')
     for(const path of choices)select.add(new Option(path,path))
     if(pinned?.[i]){
       if(!choices.includes(pinned[i]))select.add(new Option('ไม่พบไฟล์ที่เลือกไว้ · '+pinned[i],''))
       select.value=choices.includes(pinned[i])?pinned[i]:''
     }
     label.append(select)
     $('wanOptions').append(label)
     fields.push(select)
   }
   if(fields.length===3){
     const save=document.createElement('button')
     save.textContent='บันทึกไฟล์ Wan สำหรับงานใหม่'
     save.onclick=()=>{
       const names=fields.map(f=>f.value)
       if(!names.every(Boolean)){state.textContent='เลือกไฟล์ที่พบให้ครบทั้งสามช่อง';return}
       localStorage.setItem('aigen.wan.files',JSON.stringify(names))
       state.textContent='บันทึกไฟล์ Wan ทั้งสามสำหรับโปรไฟล์นี้แล้ว'
     }
     $('wanOptions').append(save)
   }
 }catch{state.textContent='ติดต่อ ComfyUI ไม่สำเร็จ'}
}

$('wanScan').onclick=awaitWanScan
$('wanAuto').onclick=()=>{
 localStorage.removeItem('aigen.wan.files')
 $('wanOptions').replaceChildren()
 $('wanState').textContent='งานใหม่จะเลือกไฟล์ตามรายการจาก ComfyUI โดยให้ UMT5 FP8 มาก่อน'
}

$('fileLink').oninput=()=>{planned=null;controls()}
$('saveVoice').onclick=async()=>{
 if(current)return
 const file=$('voiceFile').files[0],text=$('voiceText').value.trim()
 const label=$('voiceStatus')
 if(!file||!text||file.size>16*1024**2){label.textContent='เลือก WAV และกรอกข้อความ';return}
 const job=current=new AbortController()
 controls()
 try{
   const res=await fetch('/api/image-models',{method:'POST',body:file,signal:job.signal,
     headers:{'X-Aigen-Pack':'voice-reference','X-Aigen-Voice':$('voiceSlot').value,'X-Aigen-Transcript':encodeURIComponent(text)}})
   let saved=false
   await readEvents(res,e=>{if(e.saved)saved=true})
   if(!saved)throw Error('บันทึกไม่สำเร็จ')
   label.textContent='บันทึกเสียงในเครื่องแล้ว · '+$('voiceSlot').selectedOptions[0].textContent
   $('voiceFile').value=$('voiceText').value=''
   await components()
 }catch(e){label.textContent=e.message}
 finally{current=null;controls()}
}

$('voiceSlot').onchange=()=>{
 $('voiceFile').value=$('voiceText').value=$('voiceStatus').textContent=''
}

$('findCopies').onclick=async()=>{
 if(current)return
 const job=current=new AbortController()
 const summary=$('storageSummary'),list=$('storageGroups'),meter=$('meter')
 list.replaceChildren()
 summary.textContent='กำลังรวบรวมขนาดไฟล์…'
 message('กำลังค้นหาไฟล์ซ้ำ')
 meter.hidden=true
 controls()
 try{
   const response=await fetch('/api/image-models',{method:'POST',signal:job.signal,headers:{'X-Aigen-Pack':'storage'}})
   let result
   await readEvents(response,event=>{
     if(event.size){
       meter.hidden=false
       meter.max=event.size
       meter.value=event.bytes
       message(event.label+' · '+gb(event.bytes)+' / '+gb(event.size))
     }
     if(event.storage)result=event.storage
   })
   if(!result)throw Error('ไม่ได้รับรายงานครบ')
   const {groups,count,skipped,bytes}=result
   groups.sort((a,b)=>b.potential-a.potential)
   summary.textContent='พบ '+count+' ไฟล์ · ซ้ำ '+groups.length+' กลุ่ม · อาจคืนได้ '+gb(groups.reduce((n,g)=>n+g.potential,0))+
     (skipped?' · ข้าม '+skipped+' รายการที่อ่านไม่ได้หรือเปลี่ยนระหว่างตรวจ':'')
   for(const g of groups){
     const panel=document.createElement('details')
     const title=document.createElement('summary')
     title.textContent=g.files.length+' สำเนา × '+gb(g.size)+' · อาจคืนได้ '+gb(g.potential)
     panel.append(title)
     for(const file of g.files){
       const row=document.createElement('p')
       row.textContent=file.path+(file.shared?' · มีฮาร์ดลิงก์':'')
       panel.append(row)
     }
     const digest=document.createElement('small')
     digest.textContent='SHA-256 · '+g.digest
     panel.append(digest)
     list.append(panel)
   }
   message('ตรวจเสร็จ · อ่าน '+gb(bytes)+' · ไม่ได้แก้ไขไฟล์')
 }catch(err){
   summary.textContent=job.signal.aborted?'หยุดค้นหาแล้ว':err.message
   message(summary.textContent)
 }finally{
   current=null
   meter.hidden=true
   controls()
 }
}

const rootInput=$('telaRoot')
let inspected=''
function clearLocation(){
 inspected=''
 $('saveRoot').hidden=true
 $('rootFiles').replaceChildren()
 $('rootInfo').textContent='ตรวจโฟลเดอร์ก่อนบันทึก'
}
rootInput.oninput=clearLocation
$('rootEngine').onchange=()=>{rootInput.value='';clearLocation()}
async function locationAction(mode){
 if(current)return
 const folder=rootInput.value.trim()
 const engine=$('rootEngine').value
 const label=engine==='comfy'?'ComfyUI':'Tela'
 if(mode==='save'&&(!inspected||inspected!==folder))return clearLocation()
 if(mode==='save'&&!confirm('ใช้ '+folder+' เป็นที่อ่านและติดตั้งโมเดล '+label+' เมื่อเปิด AIGEN ครั้งถัดไป?'))return
 if(mode==='reset'&&!confirm('ใช้การตั้งค่าเดิมของระบบเมื่อเปิดครั้งถัดไป? ไฟล์โมเดลจะอยู่ที่เดิม'))return
 const job=current=new AbortController()
 clearLocation()
 controls()
 rootInput.disabled=true
 const info=$('rootInfo')
 info.textContent='กำลังอ่านโฟลเดอร์ในเครื่อง…'
 try{
   const headers={'X-Aigen-Pack':'location','X-Aigen-Mode':mode,'X-Aigen-Engine':engine}
   if(mode==='preview'||mode==='save')headers['X-Aigen-Folder']=encodeURIComponent(folder)
   const res=await fetch('/api/image-models',{method:'POST',headers,signal:job.signal})
   let state
   await readEvents(res,event=>{if(event.location)state=event.location})
   if(!state)throw Error('ไม่ได้รับรายการไฟล์')
   rootInput.value=state.checking
   info.textContent=(mode==='save'||mode==='reset'?'บันทึกแล้ว ปิดและเปิดแอปใหม่เพื่อใช้ค่าใหม่ · ':'')+
    'Tela ปัจจุบัน '+state.active+' · ComfyUI ปัจจุบัน '+state.comfy+
    ' · ค่าที่บันทึกของ '+label+' '+((engine==='comfy'?state.comfySaved:state.saved)||'ตามระบบ')+
    ' · กำลังแสดงผลตรวจ '+label+' '+state.checking
   for(const group of state.checklist){
     const panel=document.createElement('details')
     const title=document.createElement('summary')
     const option=Array.from($('pack').options).find(o=>o.value===group.pack)
     const missing=group.files.filter(f=>!f.found).length
     title.textContent=(option?.textContent||group.pack)+' · ยังไม่ยืนยัน '+missing+' / '+group.files.length
     panel.append(title)
     for(const file of group.files){
       const line=document.createElement('p')
       line.textContent=file.dir+' / '+file.names.join(' หรือ ')+' · '+(file.unreadable?'อ่านโฟลเดอร์ไม่ได้':file.found||'ไม่พบ')
       panel.append(line)
       for(const path of file.matches||[]){
         const match=document.createElement('p')
         match.textContent=path
         panel.append(match)
       }
       for(const text of file.warnings||[]){
         const warning=document.createElement('p')
         warning.textContent=text
         panel.append(warning)
       }
       for(const fileName of file.invalid||[]){
         const warning=document.createElement('p')
         warning.textContent='ตรวจส่วนหัวไม่ผ่าน · '+fileName+' · ตรวจสิทธิ์อ่านและไฟล์ที่ดาวน์โหลด หากมีดัชนีให้ใช้ชุดตรวจและซ่อม'
         panel.append(warning)
       }
     }
     if(missing&&option){
       const choose=document.createElement('button')
       choose.textContent='เลือกชุดนี้ในรายการติดตั้ง'
       choose.onclick=()=>{
         $('pack').value=group.pack
         $('pack').dispatchEvent(new Event('change'))
         $('pack').scrollIntoView({block:'center'})
         message('ชุดติดตั้งจะใช้พาธปัจจุบัน หากเพิ่งเปลี่ยนโฟลเดอร์ให้เปิดแอปใหม่ก่อน')
       }
       panel.append(choose)
     }
     $('rootFiles').append(panel)
   }
   if(mode==='preview'){
     inspected=state.checking
     $('saveRoot').hidden=false
   }
 }catch(e){info.textContent=job.signal.aborted?'หยุดตรวจแล้ว':e.message}
 finally{rootInput.disabled=false;current=null;controls()}
}
$('activeRoot').onclick=()=>locationAction('current')
$('checkRoot').onclick=()=>locationAction('preview')
$('saveRoot').onclick=()=>locationAction('save')
$('resetRoot').onclick=()=>locationAction('reset')
if(window.chrome?.webview){
 $('pickRoot').hidden=false
 window.chrome.webview.addEventListener('message',e=>{
   if(current||typeof e.data!=='string')return
   rootInput.value=e.data
   locationAction('preview')
 })
 $('pickRoot').onclick=()=>window.chrome.webview.postMessage('choose-tela-folder')
}
