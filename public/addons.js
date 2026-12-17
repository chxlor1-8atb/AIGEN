const tools=[
  ['tela','Tela 0.5.23','เอนจิน H3 · NVIDIA CUDA · BUSL-1.1','480–605 MB'],
  ['ffmpeg','FFmpeg + ffprobe','ประกอบช็อตและส่งออก MP4','120 MB'],
  ['ollama','Ollama 0.40.22','ติดตั้งเป็นโปรแกรมแยกสำหรับเขียนบท · โหลด Qwen เพิ่มในคลัง','2.05 GB'],
  ['comfy','ComfyUI + RIFE','วิดีโอ Wan และเพิ่มเฟรม · NVIDIA · ต้องโหลดโมเดล Wan เพิ่ม','2.1 GB + Python'],
  ['image','SDXL Base FP16','ภาพเปิด · รวม Python และโมเดลพื้นฐาน','ต้องว่าง 28 GiB'],
  ['voice','CosyVoice 3','พากย์จีน · รวม Python · เตรียม WAV ในคลัง','ต้องว่าง 28 GiB'],
  ['sync','LatentSync 1.6','ขยับปาก · รวม Python · อาจต้องมี C++ Build Tools','ต้องว่าง 28 GiB'],
  ['scale','SPAN runtime','อัปสเกล · รวม Python · เตรียมโมเดล ONNX เอง','ต้องว่าง 1 GiB']
]
export async function openAddons(restart){
  if(document.getElementById('addonPanel'))return
  const box=document.createElement('dialog')
  box.id='addonPanel'
  box.setAttribute('aria-labelledby','addonsTitle')
  box.innerHTML=`<div class="bar"><h2 id="addonsTitle">ส่วนเสริมในเครื่อง</h2><button>ปิด</button></div>
    <p>เขียนบทและวางสตอรีบอร์ดได้ทันที สำหรับ H3 เลือก Tela และ FFmpeg แล้วโหลดโมเดลในคลัง</p>
    <small>ขนาดดาวน์โหลดโดยประมาณและพื้นที่ว่างขั้นต่ำเป็นคนละค่า ตรวจเฉพาะชุดที่แอปจัดการ · <a href="/LICENSES/Tela-BUSL-1.1.txt" target="_blank" rel="noopener">สิทธิ์ Tela</a></small>
    <div class="addonList"></div>
    <footer><output role="status">กำลังอ่านรายการ…</output><div class="row"><button hidden>รีสตาร์ท</button><button class="primary" disabled>ติดตั้งที่เลือก</button></div></footer>`
  document.body.append(box)
  const [close,reopen,install]=box.querySelectorAll('button')
  const notice=box.querySelector('output')
  const list=box.querySelector('.addonList')
  let stream,state,sending=false
  close.onclick=()=>box.close()
  box.onclose=()=>{stream?.close();box.remove()}
  reopen.onclick=()=>{
    if(confirm('บันทึกผลลัพธ์ชั่วคราวก่อนปิด ต้องการเปิด AIGEN ใหม่เพื่อใช้ส่วนเสริมหรือไม่?')){
      box.close()
      restart()
    }
  }
  box.showModal()
  const fields=new Map()
  for(const [id,title,description,size] of tools){
    const label=document.createElement('label')
    label.innerHTML='<input type="checkbox" disabled><span><b></b><small></small></span><span class="addonState"></span>'
    label.querySelector('b').textContent=title
    label.querySelector('small').textContent=description
    const input=label.querySelector('input')
    input.onchange=paint
    fields.set(id,{input,size,title,status:label.lastChild})
    list.append(label)
  }
  const selection=()=>[...fields.keys()].filter(id=>fields.get(id).input.checked)
  function paint(){
    const locked=state.running||sending
    for(const [id,{input,status,size}] of fields){
      const item=state.items[id]
      if(item.status==='installed'||item.status==='queued'||item.status==='running')input.checked=false
      input.disabled=locked||item.status==='installed'
      status.dataset.state=item.status
      status.textContent=({available:size,installed:'ติดตั้งแล้ว',queued:'รอคิว',failed:item.reason,
        running:item.percent!=null&&item.percent<100?item.file+' '+item.percent+'%':item.step||'กำลังดำเนินการ…'})[item.status]
    }
    const count=selection().length
    install.disabled=locked||!count
    install.textContent=count?'ติดตั้ง '+count+' รายการ':'ติดตั้งที่เลือก'
    reopen.hidden=!restart||locked||!state.changed
    notice.textContent=locked?'ติดตั้งทีละรายการ · ปิดแผงนี้ได้ งานยังทำต่อ':
      state.changed?'เปิด AIGEN ใหม่เพื่อใช้ส่วนเสริม':'พื้นที่ว่าง '+state.free+' GiB · เลือกเฉพาะที่ต้องใช้'
  }
  function watch(){
    if(!state.running||stream||!box.open)return
    stream=new EventSource('/api/addons')
    stream.onmessage=e=>{
      const event=JSON.parse(e.data)
      if(event.items)Object.assign(state.items,event.items)
      if(event.id)state.items[event.id]=event.state
      state.running=event.running
      state.changed=event.changed
      if(!state.running){stream.close();stream=null}
      paint()
    }
    stream.onerror=()=>{notice.textContent='กำลังเชื่อมต่อสถานะอีกครั้ง…'}
  }
  install.onclick=async()=>{
    const ids=selection()
    if(!ids.length||sending||!confirm('ดาวน์โหลดและติดตั้งผ่านอินเทอร์เน็ตตามลำดับนี้หรือไม่?\n'+ids.map(id=>'• '+fields.get(id).title).join('\n')+
      (ids.includes('ollama')?'\nOllama จะติดตั้งแยกจาก AIGEN':'')))return
    sending=true
    paint()
    try{
      const res=await fetch('/api/addons',{method:'POST',headers:{'X-Aigen-Install':ids.join(',')}})
      if(!res.ok)throw Error()
      state=await res.json()
      sending=false
      paint()
      watch()
    }catch{
      sending=false
      paint()
      notice.textContent='เริ่มติดตั้งไม่ได้ ตรวจคิวหรือเปิดแผงอีกครั้งเพื่อดูสถานะ'
    }
  }
  try{
    const res=await fetch('/api/addons')
    if(!res.ok)throw Error()
    state=await res.json()
    paint()
    watch()
  }catch{notice.textContent='อ่านส่วนเสริมไม่ได้ ลองเปิดแอปใหม่'}
}
