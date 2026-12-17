;(()=>{
 const key='aigen.errors.v1'
 const page=location.pathname==='/index.html'?'Studio':location.pathname==='/h3.html'?'H3':'Series'
 const tips={GPU_OOM:'VRAM ไม่พอ ลองลดงบหรือปิดงาน GPU อื่น',ENOSPC:'ดิสก์เต็ม เพิ่มพื้นที่ก่อนทำต่อ',EACCES:'ตรวจสิทธิ์เข้าถึงไฟล์',EPERM:'ตรวจสิทธิ์หรือไฟล์ที่ถูกล็อก',ENOENT:'ไม่พบไฟล์หรือโปรแกรมที่ต้องใช้',QuotaExceededError:'พื้นที่เบราว์เซอร์เต็ม สำรอง JSON ก่อน',NETWORK:'เชื่อมต่อไม่ได้ ลองเปิด AIGEN Studio ใหม่',MEDIA:'ตรวจ FFmpeg และไฟล์วิดีโอ',MODEL:'ตรวจโมเดลและสถานะ Tela',VOICE:'ตรวจระบบพากย์และไฟล์เสียง',SYNC:'ตรวจ LatentSync และใบหน้าในช็อต',SCALE:'ตรวจไฟล์ ONNX และ Python',WRITER:'ตรวจ Ollama และโมเดลเขียนบท',IMAGE:'ตรวจภาพเปิดและ SDXL',RESOURCE:'โหลดส่วนประกอบไม่สำเร็จ',ERROR:'เปิดรายละเอียดบนหน้าที่เกิดปัญหาและแนบรายงานนี้เมื่อแจ้งบั๊ก'}
 const wrap=document.createElement('div')
 document.body.append(wrap)
 const ui=wrap.attachShadow({mode:'open'})
 ui.innerHTML=`<style>
 :host{font:13.5px/1.55 "Segoe UI Variable Text","Segoe UI",Tahoma,system-ui,sans-serif;color:#eef1f5}
 button{cursor:pointer;background:rgba(22,26,31,.92);color:inherit;border:1px solid rgba(255,255,255,.1);border-radius:8px;font:inherit;padding:7px 12px}
 button:hover{background:#232830;border-color:rgba(255,255,255,.18)}button:disabled{opacity:.45;cursor:default}
 #open{position:fixed;bottom:14px;right:14px;z-index:1000;box-shadow:0 4px 18px rgba(0,0,0,.35);backdrop-filter:blur(8px);font-size:12.5px;color:#9aa4b2}
 #open.warn{color:#f09c96;background:rgba(44,24,26,.94);border-color:rgba(240,156,150,.38)}
 dialog{width:min(540px,90vw);background:#161a1f;color:inherit;border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:22px;box-sizing:border-box;box-shadow:0 20px 48px rgba(0,0,0,.55)}
 dialog::backdrop{background:rgba(6,8,11,.74);backdrop-filter:blur(4px)}
 header,footer{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
 strong{font-size:16px;font-weight:600;margin-right:auto}small{display:block;color:#8f99a8;margin:10px 0}
 #list{max-height:46vh;overflow:auto}article{background:#12151a;border:1px solid rgba(255,255,255,.07);padding:12px;margin:8px 0;border-radius:8px;overflow-wrap:anywhere}
 b{color:#f09c96}footer{margin-top:14px}#clear{margin-left:auto}textarea{width:95%;background:#12151a;color:inherit;border:1px solid rgba(255,255,255,.1);border-radius:7px;padding:8px}
 @media(max-width:720px){#open{bottom:8px;right:6px;font-size:12px;padding:5px 9px}}
 </style><button id="open" aria-live="polite" aria-haspopup="dialog"></button>
 <dialog aria-labelledby="title"><header><strong id="title">บันทึกข้อผิดพลาด</strong><button id="close">ปิด</button></header>
 <small>เก็บ 50 รายการล่าสุดในแท็บนี้ · ไม่มีพรอมต์ ภาพ หรือคีย์ API</small>
 <div id="list"></div><footer><button id="copy">คัดลอก</button><button id="save">ดาวน์โหลด JSON</button><button id="clear">ล้างรายการ</button></footer>
 <small role="status" id="status"></small><textarea hidden readonly aria-label="รายงาน"></textarea></dialog>`
 const el=id=>ui.getElementById(id),modal=ui.querySelector('dialog'),fallback=ui.querySelector('textarea')
 let rows=[]
 try{const list=JSON.parse(sessionStorage.getItem(key));if(Array.isArray(list))rows=list.slice(0,50)}catch{}
 function draw(){
   el('open').textContent='ข้อผิดพลาด · '+rows.length
   el('open').classList.toggle('warn',!!rows.length)
   el('list').replaceChildren()
   if(!rows.length)el('list').textContent='ยังไม่พบข้อผิดพลาดในแท็บนี้'
   for(const r of rows){
     const card=document.createElement('article')
     const title=document.createElement('b'),meta=document.createElement('small')
     title.textContent=r.code+' · '+r.area+(r.count>1?' × '+r.count:'')
     meta.textContent=new Date(r.time).toLocaleString('th-TH')+' · '+r.page+' · '+r.location
     card.append(title,meta,document.createTextNode(r.tip))
     el('list').append(card)
   }
   for(const id of ['copy','save','clear'])el(id).disabled=!rows.length
   fallback.hidden=true
   fallback.value=''
   el('status').textContent=''
   try{sessionStorage.setItem(key,JSON.stringify(rows))}catch{el('status').textContent='บันทึกได้เฉพาะหน้านี้'}
 }
 function log(area,err,context=''){
   if(err?.name==='AbortError')return
   const known=err?.code||err?.name
   const code=Object.hasOwn(tips,known)||/^(TypeError|ReferenceError|SyntaxError|RangeError|HTTP_[45]\d\d)$/.test(known)?known:/fetch|network/i.test(err?.message)?'NETWORK':'ERROR'
   const trace=String(err?.stack||'').match(/\/(?:series|studio|jobs|h3|models|storage|video|story|art|shot-timing|plan)\.js:\d+:\d+/g)
   const site=/^\/[a-z-]+\.mjs:\d+:\d+$/.test(err?.site)?err.site:''
   const location=[context,site, ...new Set(trace?.slice(0,3))].filter(Boolean).join(' · ')||'ไม่มีตำแหน่ง'
   const last=rows[0],time=new Date().toISOString()
   if(last&&last.code===code&&last.area===area&&last.location===location&&last.page===page&&Date.now()-Date.parse(last.time)<30000){
     last.time=time;last.count++
   }else rows.unshift({time,page,area,code,location,tip:tips[code]||tips.ERROR,count:1})
   rows.length=Math.min(50,rows.length)
   draw()
 }
 window.aigenError=log
 window.addEventListener('error',e=>{
   if(e.target===window)log('JavaScript',e.error,'บรรทัด '+e.lineno+':'+e.colno)
   else if(['SCRIPT','LINK','VIDEO','IMG'].includes(e.target?.tagName))log(e.target.tagName,{code:'RESOURCE'})
 },true)
 window.addEventListener('unhandledrejection',e=>log('Promise',e.reason))
 const report=()=>JSON.stringify({version:'0.1.0-preview.46',exported:new Date().toISOString(),errors:rows},null,2)
 el('open').onclick=()=>modal.showModal()
 el('close').onclick=()=>modal.close()
 el('clear').onclick=()=>{rows=[];draw()}
 el('copy').onclick=async()=>{
   try{await navigator.clipboard.writeText(report());el('status').textContent='คัดลอกแล้ว'}
   catch{fallback.hidden=false;fallback.value=report();fallback.select();el('status').textContent='กด Ctrl+C เพื่อคัดลอก'}
 }
 el('save').onclick=()=>{
   const a=document.createElement('a')
   a.href=URL.createObjectURL(new Blob([report()],{type:'application/json'}))
   a.download='AIGEN-errors-'+Date.now()+'.json'
   a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }
 draw()
})()
