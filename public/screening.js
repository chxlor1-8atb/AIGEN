import {readEvents} from './models.js'
// Sample the saved MP4 only on request. A warning is not a rejection.
export function screening(box,url,seconds){
  const trigger=document.createElement('button')
  trigger.textContent='ตรวจภาพย่อ'
  box.append(trigger)
  let controller
  trigger.onclick=async()=>{
    if(controller){controller.abort();return}
    controller=new AbortController()
    const {signal}=controller
    trigger.textContent='หยุดตรวจ'
    const clip=document.createElement('video')
    clip.muted=true
    clip.preload='metadata'
    const canvas=document.createElement('canvas')
    canvas.width=64
    canvas.height=36
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    const report=document.createElement('p')
    box.querySelector('.screening')?.remove()
    report.className='screening'
    box.append(report)
    const wait=event=>new Promise((resolve,reject)=>{
      const end=err=>{
        clearTimeout(timer)
        signal.removeEventListener('abort',fail)
        clip.removeEventListener(event,ok)
        clip.removeEventListener('error',fail)
        if(err)reject(err)
        else resolve()
      }
      const ok=()=>end(),fail=()=>end(Error('อ่านวิดีโอไม่ได้'))
      const timer=setTimeout(fail,15000)
      signal.addEventListener('abort',fail,{once:true})
      clip.addEventListener(event,ok,{once:true})
      clip.addEventListener('error',fail,{once:true})
    })
    try{
      const ready=wait('loadedmetadata')
      clip.src=url
      await ready
      const count=Math.min(60,Math.max(3,Math.ceil(seconds/2)))
      let prev,mean
      const flags=[]
      for(let i=0;i<count;i++){
        if(!box.isConnected||signal.aborted)return
        report.textContent='ตรวจภาพ '+(i+1)+' / '+count
        const t=.01+i*(seconds-.04)/(count-1)
        const seek=wait('seeked')
        clip.currentTime=t
        await seek
        ctx.drawImage(clip,0,0,64,36)
        const data=ctx.getImageData(0,0,64,36).data
        const frame=new Uint8Array(64*36)
        let total=0,diff=0
        for(let p=0;p<frame.length;p++){
          const j=p*4
          frame[p]=(data[j]*54+data[j+1]*183+data[j+2]*19)>>8
          total+=frame[p]
          if(prev)diff+=Math.abs(frame[p]-prev[p])
        }
        const avg=total/frame.length
        const warning=avg<9?'ภาพมืด':prev&&diff/frame.length<1?'ภาพคล้ายเฟรมเดิม':Math.abs(avg-mean)>100?'แสงเปลี่ยนมาก':''
        if(warning)flags.push(t.toFixed(1)+' วิ '+warning)
        mean=avg
        prev=frame
      }
      report.textContent='สุ่มตรวจ '+count+' ภาพ · '+(flags.join(' · ')||'ไม่พบสัญญาณในภาพตัวอย่าง')+' · ตรวจซ้ำด้วยตา อาจเป็นจังหวะตัดฉาก'
    }catch(e){
      if(!signal.aborted)window.aigenError('ตรวจภาพย่อ',{code:'MEDIA'})
      report.textContent=signal.aborted?'หยุดตรวจแล้ว':e.message
    }finally{
      clip.removeAttribute('src')
      clip.load()
      if(signal.aborted)report.textContent='หยุดตรวจแล้ว'
      trigger.textContent='ตรวจภาพย่อ'
      controller=null
    }
  }
}

// Keep a small set of recent automatic reports for immediate shot review.
const reports=new Map()
export function rememberReport(id,version,report){
  reports.delete(id)
  reports.set(id,{version,report})
  if(reports.size>4)reports.delete(reports.keys().next().value)
}
export function recentReport(item){
  const entry=reports.get(item.id)
  return entry?.version===item.version?entry.report:undefined
}
export function fullScreening(controls,box,item,token,field,preview){
  const types={freeze:'ภาพนิ่ง ≥ 1 วินาที',flash:'แสงกระพริบ',cut:'รอยต่อเปลี่ยนมาก',jump:'ภาพเปลี่ยนฉับพลัน'}
  const trigger=document.createElement('button')
  trigger.textContent='ตรวจทุกเฟรม'
  controls.append(trigger)
  const panel=document.createElement('div')
  panel.className='frameReport'
  panel.hidden=true
  box.append(panel)
  let controller
  function render(report){
    const {frames,counts,findings}=report
    const summary=document.createElement('p')
    summary.textContent='ตรวจ '+frames.toLocaleString()+' เฟรม · '+
      Object.entries(counts).map(([key,n])=>types[key]+' '+n).join(' · ')
    const hint=document.createElement('small')
    hint.textContent=findings.length?'แสดงสูงสุด 300 จุด กดเพื่อย้อนดูก่อนจุดที่พบ 1 วินาทีและเลือกหมายเลขช็อต การซ่อมต้องยืนยันแยกต่างหาก':'ไม่พบจุดที่เกินเกณฑ์ภาพย่อ'
    const list=document.createElement('div')
    const save=document.createElement('button')
    save.textContent='ดาวน์โหลดรายงาน JSON'
    save.onclick=()=>{
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([JSON.stringify({episode:item.episode,version:item.version,...report},null,2)],{type:'application/json'}))
      a.download='EP'+item.episode+'-v'+item.version+'-quality.json'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),10000)
    }
    panel.replaceChildren(summary,save,hint,list)
    for(const issue of findings){
      const link=document.createElement('button')
      link.textContent=issue.seconds.toFixed(2)+' วิ · ช็อต '+issue.shot+' · '+types[issue.kind]
      link.onclick=()=>{
        field.value=issue.shot
        if(!box.querySelector('#queuePlayer'))preview.click()
        const player=box.querySelector('#queuePlayer')
        player.currentTime=Math.max(0,issue.seconds-1)
        player.play().catch(()=>{})
        player.scrollIntoView({block:'center'})
      }
      list.append(link)
    }
  }
  const recent=recentReport(item)
  if(recent){
    panel.hidden=false
    render(recent)
  }
  trigger.onclick=async()=>{
    if(controller){controller.abort();return}
    controller=new AbortController()
    const {signal}=controller
    panel.hidden=false
    panel.textContent='กำลังอ่านวิดีโอด้วย CPU · คิวเรนเดอร์จะรอจนตรวจเสร็จ'
    trigger.textContent='หยุดตรวจทุกเฟรม'
    try{
      const response=await fetch('/api/jobs/'+item.id+'/quality',{method:'POST',headers:{'X-Aigen-Queue':token()},signal})
      if(!response.ok)throw Error((await response.json()).error)
      let complete=false
      await readEvents(response,event=>{
        if(event.report&&event.version===item.version){render(event.report);complete=true}
        else if(event.progress!=null)panel.textContent='กำลังตรวจภาพ · '+Math.floor(event.progress*100)+'%'
      })
      if(!complete)throw Error('รายงานไม่ครบหรือรุ่นวิดีโอเปลี่ยนไป กรุณารีเฟรชคิว')
    }catch(err){
      panel.textContent=signal.aborted?'หยุดตรวจแล้ว':err.message
    }finally{
      controller=null
      trigger.textContent='ตรวจทุกเฟรม'
    }
  }
  return ()=>controller?.abort()
}

export function exportSize(box,item,token){
  const panel=document.createElement('details')
  const title=document.createElement('summary')
  title.textContent='ส่งออกขนาดอื่นจากต้นฉบับ 24 fps'
  const select=document.createElement('select')
  select.setAttribute('aria-label','ขนาดวิดีโอที่ส่งออก')
  for(const [key,label] of [['native','ต้นฉบับ'],['hd','HD'],['fullhd','Full HD']])
    select.add(new Option(label,key))
  const button=document.createElement('button')
  button.textContent='ส่งออกด้วย CPU'
  const status=document.createElement('small')
  status.textContent='ไม่สร้างช็อตใหม่ คิวอื่นจะรอจนส่งออกเสร็จ'
  panel.append(title,select,button,status)
  box.append(panel)
  let controller
  button.onclick=async()=>{
    if(controller){controller.abort();return}
    controller=new AbortController()
    const {signal}=controller,resolution=select.value
    button.textContent='หยุดส่งออก'
    select.disabled=true
    status.textContent='เตรียมต้นฉบับ…'
    try{
      const response=await fetch('/api/jobs/'+item.id+'/variant',{method:'POST',signal,
        headers:{'X-Aigen-Queue':token(),'X-Aigen-Resolution':resolution}})
      if(!response.ok)throw Error((await response.json()).error)
      let done=false
      await readEvents(response,event=>{
        if(event.progress!=null)status.textContent='ส่งออก '+Math.floor(event.progress*100)+'%'
        if(event.url){
          const a=document.createElement('a')
          a.href=event.url
          a.download='AIGEN-EP'+item.episode+'-v'+event.version+'-'+resolution+'-60fps.mp4'
          a.textContent='ดาวน์โหลด '+a.download
          status.replaceChildren(a,' · ไฟล์ชั่วคราว เก็บสองรายการล่าสุดไม่เกิน 30 นาทีเมื่อไม่ได้ใช้งาน')
          a.click()
          done=true
        }
      })
      if(!done)throw Error('ส่งออกไม่ครบ')
    }catch(err){status.textContent=signal.aborted?'หยุดส่งออกแล้ว':err.message}
    finally{select.disabled=false;controller=null;button.textContent='ส่งออกด้วย CPU'}
  }
  return ()=>controller?.abort()
}
