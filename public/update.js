import {readEvents} from './models.js'

const build=window.installedBuild
const key='aigen.update.resume'
const pages=['/','/series.html','/library.html','/index.html','/h3.html','/credits.html']
const native=build&&window.chrome?.webview
let restartApp
if(window.packaged){
  const button=document.createElement('button')
  button.textContent='ส่วนเสริม'
  button.className='checkBuild'
  document.querySelector('.mast')?.append(button)
  button.onclick=async()=>{
    try{(await import('./addons.js')).openAddons(restartApp)}
    catch{alert('เปิดหน้าส่วนเสริมไม่ได้ ลองเปิดโปรแกรมใหม่')}
  }
}
if(native){
  let saved
  try{saved=JSON.parse(localStorage.getItem(key))}catch{}
  if(saved&&saved.build<=build&&pages.includes(saved.page)){
    if(location.pathname==='/'&&saved.page!=='/')location.replace(saved.page)
    else if(saved.page===location.pathname){
      for(const id of ['idea','prompt','promptBox']){
        const field=document.getElementById(id)
        if(field&&typeof saved[id]==='string'){
          field.value=saved[id]
          field.dispatchEvent(new Event('input',{bubbles:true}))
        }
      }
      if(saved.episode===undefined)localStorage.removeItem(key)
      if(saved.build<build||saved.target>build){
        const note=document.createElement('div')
        note.className='updateReceipt'
        note.role='status'
        note.textContent=saved.build<build?'อัปเดตเป็น Preview '+build+' แล้ว':
          'ยังใช้ Preview '+build+' อยู่ · กดอัปเดตเพื่อลองใหม่'
        document.body.append(note)
        setTimeout(()=>note.remove(),7000)
      }
      window.addEventListener('load',()=>window.scrollTo(0,saved.top||0),{once:true})
    }
  }
  restartApp=installButton()
}

function installButton(){
  const launch=document.createElement('button')
  launch.className='checkBuild'
  launch.textContent='อัปเดต · '+build
  document.querySelector('.mast')?.append(launch)
  const modal=document.createElement('dialog')
  modal.id='updateDialog'
  modal.setAttribute('aria-labelledby','updateTitle')
  modal.innerHTML='<small>AIGEN STUDIO　/　PREVIEW '+build+'</small><h2 id="updateTitle">อัปเดตโปรแกรม</h2><p></p><progress max="100" aria-label="ดาวน์โหลด"></progress><div class="row"><button>ปิด</button><button class="primary"></button></div>'
  document.body.append(modal)
  const [cancel,action]=modal.querySelectorAll('button')
  const message=modal.querySelector('p'),progress=modal.querySelector('progress')
  let controller,installing=false,next=0
  cancel.onclick=()=>modal.close()
  modal.oncancel=e=>{if(installing)e.preventDefault()}
  modal.onclose=()=>controller?.abort()
  launch.onclick=()=>{
    modal.showModal()
    run('check')
  }
  function offer(label,phase){
    action.hidden=false
    action.textContent=label
    action.onclick=()=>run(phase)
  }
  async function run(phase){
    const task=controller=new AbortController()
    installing=phase==='install'||phase==='restart'
    action.hidden=true
    cancel.disabled=installing
    cancel.textContent='ยกเลิก'
    progress.hidden=false
    progress.removeAttribute('value')
    message.textContent={restart:'กำลังบันทึกงานและเปิดโปรแกรมใหม่…',check:'กำลังตรวจรุ่นจาก GitHub…',download:'กำลังดาวน์โหลดตัวติดตั้ง…',install:'กำลังบันทึกงานและเตรียมรีสตาร์ท…'}[phase]
    let restart=false,checkpoint=false
    try{
      if(installing){
        if(document.querySelector('main[inert],main [inert]'))throw Error('รอให้งานปัจจุบันเสร็จก่อนอัปเดต')
        const state={page:location.pathname,top:scrollY,build,target:next}
        if(document.querySelector('.view-series')){
          if(!window.saveForUpdate)throw Error('รอให้เปิดโปรเจกต์เสร็จก่อน')
          Object.assign(state,await window.saveForUpdate())
        }
        for(const id of ['idea','prompt','promptBox']){
          const field=document.getElementById(id)
          if(field)state[id]=field.value
        }
        localStorage.setItem(key,JSON.stringify(state))
        checkpoint=true
      }
      const response=await fetch('/api/update/'+phase,{method:'POST',headers:{'X-Aigen-Update':'1','X-Aigen-Build':String(next)},signal:task.signal})
      if(!response.ok)throw Error('ระบบอัปเดตยังไม่พร้อม กรุณาลองใหม่')
      let complete=false
      await readEvents(response,event=>{
        if(controller!==task||task.signal.aborted)return
        if(event.percent!==undefined){
          progress.value=event.percent
          message.textContent='กำลังดาวน์โหลด · '+event.percent+'%'
          return
        }
        complete=true
        if(event.current){
          if(!event.next){message.textContent='กำลังใช้รุ่นล่าสุดแล้ว · Preview '+build;return}
          next=event.next
          message.textContent='พบ Preview '+event.next+' · '+(event.size/1048576).toFixed(1)+' MiB จาก GitHub ของ AIGEN'
          offer('ดาวน์โหลดอัปเดต','download')
        }else if(event.verified){
          next=event.verified
          message.textContent=(event.cached?'ใช้ไฟล์ที่ดาวน์โหลดไว้ · ':'')+'Preview '+event.verified+' · ตรวจ SHA-256 ตรงกับ GitHub แล้ว\nโปรเจกต์และคิวจะอยู่ที่เดิม โปรดบันทึกผลลัพธ์ชั่วคราวก่อนรีสตาร์ท ไฟล์ที่เลือกจากเครื่องต้องเลือกใหม่ รุ่นทดลองอาจมีคำเตือนจาก Windows'
          offer('อัปเดตและรีสตาร์ท','install')
        }else if(event.waiting){
          localStorage.removeItem(key)
          message.textContent='ปิดหน้าต่าง AIGEN อื่นและรอให้คิวเสร็จหรือพักงานก่อนอัปเดต ไฟล์ที่ดาวน์โหลดไว้ยังใช้ได้'
          offer('ลองรีสตาร์ทอีกครั้ง',phase)
        }else if(event.restart){
          restart=true
          message.textContent=phase==='restart'?'กำลังเปิด AIGEN ใหม่…':'กำลังเปิดตัวติดตั้ง แอปจะเปิดอีกครั้งเมื่อเสร็จ'
          window.desktopSession.close()
          window.chrome.webview.postMessage('restart-after-update')
        }
      })
      if(!complete)throw Error('การเชื่อมต่อขาดระหว่างอัปเดต')
    }catch(error){
      if(controller!==task||task.signal.aborted||restart)return
      if(checkpoint)localStorage.removeItem(key)
      message.textContent=error.message
      if(phase!=='restart')offer('ตรวจอีกครั้ง','check')
    }finally{
      if(controller===task&&!restart){
        installing=false
        cancel.disabled=false
        cancel.textContent='ปิด'
        progress.hidden=true
      }
    }
  }
  return ()=>{
    modal.showModal()
    next=build
    run('restart')
  }
}
