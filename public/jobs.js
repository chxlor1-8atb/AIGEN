import {readEvents} from './models.js'
import {screening,fullScreening,exportSize,compareShot,rememberReport,recentReport} from './screening.js'
import {videoForm} from './video.js'
import {timecode} from './plan.js'

const $=id=>document.getElementById(id)
const labels={queued:'รอคิว',running:'กำลังทำงาน',paused:'พักไว้',failed:'ต้องตรวจสอบ',done:'เสร็จแล้ว'}
const seenFailures=new Map()
let timer,refreshController,onChange
function token(){
  const key='aigen.queue.key'
  if(!localStorage.getItem(key))localStorage.setItem(key,crypto.randomUUID())
  return localStorage.getItem(key)
}
async function request(path='',method='GET',body,signal,{shot,cooling,cursor}={}){
  const headers={'X-Aigen-Queue':token()}
  if(cursor)headers['X-Aigen-Cursor']=cursor
  if(cooling)headers['X-Aigen-Cooling']=cooling
  if(shot!==undefined)headers['X-Aigen-Shot']=String(shot)
  const response=await fetch('/api/jobs'+path,{method,headers,body,signal})
  const data=await response.json()
  if(!response.ok)throw Object.assign(Error(data.error),{code:'HTTP_'+response.status})
  return data
}

const hashCleanup=new WeakMap()
const scanCleanup=new WeakMap()
const reviewCleanup=new WeakMap()
function releaseMedia(container){
  hashCleanup.get(container)?.()
  scanCleanup.get(container)?.()
  reviewCleanup.get(container)?.()
  for(const video of container.querySelectorAll('video')){
    video.pause()
    video.removeAttribute('src')
    video.load()
  }
}

function showUsage(box,live){
  const node=box.querySelector('[data-usage]')
  if(!node||!live)return
  const gib=n=>(n/1024).toFixed(1)
  const g=live.gpu
  node.textContent=['ทั้งเครื่อง',live.cpu!=null&&'CPU '+live.cpu+'%',
    'RAM '+gib(live.ram)+' / '+gib(live.total)+' GiB',
    g?.watts!=null&&g.watts.toFixed(1)+' W',g?.load!=null&&'GPU '+g.load+'%',g?.temp!=null&&g.temp+' °C',
    g&&'VRAM '+gib(g.used)+(g.total?' / '+gib(g.total):'')+' GiB',
    live.disk!=null&&'ดิสก์ว่าง '+gib(live.disk)+' GiB'].filter(Boolean).join(' · ')
}
function card(item){
  const {id,episode,seconds,status,version,done,total,format,batch}=item
  const box=document.createElement('article')
  box.dataset.job=id
  box.dataset.status=status
  const add=(el,text)=>{
    const node=document.createElement(el)
    node.textContent=text
    box.append(node)
    return node
  }
  if(item.series)add('small',item.series+' · '+id.slice(0,6))
  add('b','ตอน '+episode+' · '+timecode(seconds)+' · '+labels[status])
  {
    const models=add('details','')
    const summary=document.createElement('summary')
    summary.textContent='ไฟล์ '+(item.generator==='wan'?'Wan':'Tela H3')+' ของงานนี้'
    models.append(summary)
    if(item.dialogueWriter){
      const row=document.createElement('p')
      row.textContent='Ollama · บทพูด · '+item.dialogueWriter.name+' · '+item.dialogueWriter.digest
      models.append(row)
    }
    const fileRows=new Map()
    function markFiles(changed,label){
      for(const [key,{row,file}] of fileRows){
        const issue=changed.includes(key)
        row.textContent=key+' · '+(issue?'เปลี่ยนแปลง':file.count===1?label:'ยืนยันพาธไม่ได้')
        row.style.color=issue?'#ffbca7':''
      }
    }
    for(const file of item.modelFiles||[]){
      const row=document.createElement('p')
      row.textContent=file.directory+' / '+file.name+' · '+(file.count===1?'มีข้อมูลตัวอย่าง':file.count?'พบหลายพาธ':'ยืนยันไฟล์ในเครื่องไม่ได้')
      fileRows.set(file.directory+'/'+file.name,{row,file})
      models.append(row)
    }
    if(!item.modelFiles)models.append('งานเก่าไม่มีข้อมูลตัวอย่างไฟล์')
    else{
      const check=document.createElement('button')
      check.textContent='ตรวจเทียบไฟล์ปัจจุบัน'
      const note=document.createElement('small')
      note.setAttribute('role','status')
      check.onclick=async()=>{
        check.disabled=true
        note.textContent='กำลังอ่านตัวอย่างไฟล์'
        try{
          const result=await request('/'+id+'/models','POST')
          markFiles(result.changed,'ข้อมูลตัวอย่างตรงกัน')
          note.textContent=result.changed.length?'พบการเปลี่ยนแปลง · '+result.changed.join(' · '):
            result.uncertain?'มีไฟล์ที่ระบุพาธไม่ได้แน่ชัด ตรวจโฟลเดอร์โมเดลเพิ่มเติม':'ข้อมูลไฟล์และตัวอย่างตรงกับตอนส่งงาน'
        }catch(err){note.textContent=err.message}
        finally{check.disabled=false}
      }
      models.append(check,note)
      if(status==='done'&&item.modelFiles.every(f=>f.count===1)){
        const audit=document.createElement('button'),state=document.createElement('small')
        state.setAttribute('role','status')
        let controller
        const label='ตรวจ SHA-256 ทั้งไฟล์'
        audit.textContent=label
        state.textContent=item.hashDate?'บันทึกค่าเริ่มต้น '+new Date(item.hashDate).toLocaleString('th-TH'):
          'ครั้งแรกบันทึกค่าเริ่มต้นในงาน ครั้งถัดไปเทียบกับค่านี้ คิวจะรอระหว่างอ่านไฟล์'
        audit.onclick=async()=>{
          if(controller){controller.abort();return}
          controller=new AbortController()
          const {signal}=controller
          state.textContent='กำลังเตรียมอ่านไฟล์'
          audit.textContent='หยุดตรวจ SHA-256'
          check.disabled=true
          try{
            const response=await fetch('/api/jobs/'+id+'/hashes',{method:'POST',headers:{'X-Aigen-Queue':token()},signal})
            if(!response.ok)throw Error((await response.json()).error)
            let complete=false
            await readEvents(response,e=>{
              if(e.total)state.textContent=e.name+' · '+Math.floor(e.done/e.total*100)+'%'
              if(e.files){
                complete=true
                log.open=false
                markFiles(e.changed,e.first?'บันทึกค่าเริ่มต้นแล้ว':'SHA-256 ตรงกัน')
                state.textContent=e.first?'บันทึกค่าเริ่มต้นแล้ว · ดูค่าแฮชในประวัติช็อต JSON':
                  e.changed.length?'ผลไม่ตรง · '+e.changed.join(' · '):'SHA-256 ตรงกับค่าเริ่มต้นทุกไฟล์'
              }
            })
            if(!complete)throw Error('ไม่ได้รับผลการตรวจครบ')
          }catch(err){state.textContent=signal.aborted?'หยุดตรวจแล้ว':err.message}
          finally{controller=null;check.disabled=false;audit.textContent=label}
        }
        hashCleanup.set(box,()=>controller?.abort())
        const log=document.createElement('details')
        const heading=document.createElement('summary')
        heading.textContent='ประวัติ SHA-256 ล่าสุด 10 ครั้ง'
        const rows=document.createElement('div')
        log.append(heading,rows)
        log.ontoggle=async()=>{
          if(!log.open)return
          rows.textContent='กำลังอ่านประวัติ'
          try{
            const {baseline,checks}=await request('/'+id+'/hash-history')
            rows.textContent=baseline?'ค่าเริ่มต้น · '+new Date(baseline.time).toLocaleString('th-TH'):'ยังไม่มีค่าเริ่มต้น'
            for(const entry of checks.reverse()){
              const row=document.createElement('p')
              row.textContent=new Date(entry.time).toLocaleString('th-TH')+' · รุ่น '+entry.version+' · '+
                (entry.first?'บันทึกค่าเริ่มต้น':entry.differences.length?'พบการเปลี่ยนแปลง':'ตรงกับค่าเริ่มต้น')
              for(const f of entry.differences){
                const line=document.createElement('small')
                line.textContent=f.directory+'/'+f.name+' · '+f.sha256
                row.append(line)
              }
              rows.append(row)
            }
          }catch(err){rows.textContent=err.message}
        }
        models.append(audit,state,log)
      }
    }
  }
  if(item.hashMismatch)add('small','ผล SHA-256 ไม่ตรงกับค่าเริ่มต้น ตรวจไฟล์ก่อนซ่อมหรือใช้ซ้ำ')
  if(item.episodeRest)add('small','เว้นช่วง '+item.episodeRest+' วินาทีหลังงานก่อนหน้า')
  if(item.heatLimit)add('small','พักที่ '+item.heatLimit+' °C · ทำต่อที่ '+(item.heatLimit-5)+' °C')
  if(status==='running'){
    add('small','').dataset.usage=''
    showUsage(box,item.live)
  }
  if(item.previousId)add('small',(item.hasOpening?'บันทึกภาพเปิดแล้ว':'ต่อภาพ')+' จากตอน '+(episode-1)+
    (item.previousVersion?' รุ่น '+item.previousVersion:''))
  add('small',(item.generator==='identity'?'Ref2VA · ':'')+format.toUpperCase()+' · '+done+' / '+total+ ' ช็อต · '+(batch==='auto'?'จัดชุดอัตโนมัติ':'ชุดละ '+batch)+
    (item.budget?.endsWith('b')?' · VRAM '+item.budget:''))
  if(item.promptHits)add('small','Tela ใช้แคชพรอมต์สะสม '+item.promptHits+' ครั้ง')
  if(item.oomCount)add('small','VRAM ไม่พอ '+item.oomCount+' ครั้ง · จำกัดการลองใหม่ที่ '+item.adaptiveCap+' · คงโมเดลและความละเอียดเดิม')
  if(item.resources){
    const labels={rest:'พักระหว่างงาน',cooldown:'รออุณหภูมิ',wan:'Wan 5B',prepare:'เตรียมงาน',writer:'เขียนบท',image:'ภาพเปิด',tela:'Tela',verify:'ตรวจช็อต',voice:'พากย์',sync:'ขยับปาก',scale:'ขยายภาพ',export:'ส่งออก'}
    const panel=add('details','')
    const summary=document.createElement('summary')
    const rows=Object.values(item.resources)
    const sum=key=>rows.reduce((n,r)=>n+(r[key]||0),0)
    const covered=sum('powerMs'),elapsed=sum('ms')
    summary.textContent='เวลา หน่วยความจำ และพลังงานแต่ละขั้น'
    if(covered>0&&elapsed>0){
      add('small','GPU ประมาณ '+sum('energyWh').toFixed(3)+' Wh · มีข้อมูล '+
        Math.min(100,covered/elapsed*100).toFixed(1)+'% · ขาดข้อมูล '+(Math.max(0,elapsed-covered)/1000).toFixed(1)+' วิ')
    }
    panel.append(summary)
    for(const [name,r] of Object.entries(item.resources)){
      const line=document.createElement('small')
      line.textContent=(labels[name]||name)+' · '+(r.ms/1000).toFixed(1)+' วิ · RAM '+r.ramMiB+' MiB · VRAM '+(r.vramMiB==null?'ไม่มีข้อมูล':r.vramMiB+' MiB')
      if(r.peakC!=null)line.textContent+=' · GPU '+r.peakC+' °C'
      if(r.peakWatts!=null)line.textContent+=' · '+r.peakWatts.toFixed(1)+' W'
      if(r.powerMs>0)line.textContent+=' · '+r.energyWh.toFixed(3)+' Wh จาก '+(r.powerMs/1000).toFixed(1)+' วิ'
      if(r.minFreeMiB!=null)line.textContent+=' · ดิสก์ว่างต่ำสุด '+r.minFreeMiB+' MiB'
      panel.append(line)
    }
    panel.append('พลังงาน GPU รวมโปรแกรมอื่นบนการ์ดเดียวกัน เฉพาะช่วงที่มีข้อมูลของรอบนี้ ไม่รวมรุ่นก่อนซ่อม · ค่าสูงสุดจากตัวอย่างทั้งเครื่องทุก 3 วินาที รวมโปรแกรมอื่น อาจพลาดช่วงสั้น')
  }
  const bar=add('progress','')
  bar.max=total
  bar.value=done
  bar.setAttribute('aria-label','ช็อตที่บันทึกแล้ว')
  add('small',(item.repair!==null?'ซ่อมช็อต '+(item.repair+1)+' · ':'')+item.message)
  const controls=add('div','')
  controls.className='row'
  let preview
  if(version){
    const a=document.createElement('a')
    a.textContent='ดาวน์โหลด MP4 รุ่น '+version
    a.href='/api/jobs/'+id+'/video'
    a.download='AIGEN-EP'+episode+'-v'+version+'-60fps.mp4'
    preview=document.createElement('button')
    preview.textContent='ดูตอนนี้'
    preview.onclick=()=>{
      const playing=$('queuePlayer')
      if(playing){
        const same=playing.parentElement===box
        playing.pause()
        playing.removeAttribute('src')
        playing.load()
        playing.remove()
        if(same)return
      }
      const player=document.createElement('video')
      Object.assign(player,{id:'queuePlayer',controls:true,playsInline:true,src:a.href})
      player.setAttribute('aria-label','ตอน '+episode+' รุ่น '+version)
      box.append(player)
      player.play().catch(()=>{})
    }
    controls.append(preview,a)
    if(item.subtitles){
      const subs=document.createElement('button')
      subs.textContent='ซับจีน–ไทย SRT'
      subs.onclick=async()=>{
        try{
          const {srt}=await request('/'+id+'/subtitles')
          const link=document.createElement('a')
          link.href=URL.createObjectURL(new Blob(['\uFEFF',srt],{type:'application/x-subrip'}))
          link.download='AIGEN-EP'+episode+'-zh-th.srt'
          link.click()
          setTimeout(()=>URL.revokeObjectURL(link.href),10000)
        }catch(err){window.aigenError('ดาวน์โหลดซับ',err)}
      }
      controls.append(subs)
    }
    if(status==='done'){
      screening(controls,a.href,seconds)
      review(box,item)
    }
  }
  function button(label,action,field,adjust=false){
    const button=document.createElement('button')
    controls.append(button)
    button.textContent=label
    button.dataset.action=action
    button.onclick=async()=>{
      if(field&&!field.reportValidity())return
      let cooling
      if(adjust){
        const heat=$('heatLimit').value,rest=$('episodeRest').value
        if(!confirm('ทำต่อโดยใช้ค่าจากหน้าคิวสำหรับงานนี้?\nอุณหภูมิ '+(heat==='0'?'ปิด':heat+' °C')+' · เว้นช่วง '+rest+' วินาที'))return
        cooling=heat+','+rest
      }
      if(action==='remove'&&!confirm('ลบคลิปย่อย ข้อมูลคิว และ MP4 ของงานนี้ออกจากเซิร์ฟเวอร์?'))return
      if(action==='repair'&&!confirm('สร้างช็อต '+field.value+' ใหม่ด้วย seed ใหม่และภาพข้างเคียง แล้วส่งออกทั้งตอนอีกครั้ง? ดาวน์โหลดรุ่นเดิมก่อนหากต้องการเก็บไว้'))return
      button.disabled=true
      try{
        await request('/'+id+(action==='remove'?'':'/'+action),action==='remove'?'DELETE':'POST',undefined,undefined,{shot:field?.value,cooling})
        await refresh()
      }catch(err){window.aigenError('คิว',err);$('queueStatus').textContent=err.message}
      finally{button.disabled=false}
    }
  }
  if(['running','queued'].includes(status))button('พักงาน','pause')
  if(['failed','paused'].includes(status)){
    button('ทำต่อ','resume')
    button('ทำต่อด้วยค่าพักใหม่','resume',undefined,true)
  }
  if(status==='done'){
    const field=document.createElement('input')
    Object.assign(field,{type:'number',min:1,max:total,value:1,required:true})
    field.setAttribute('aria-label','หมายเลขช็อตที่จะซ่อม')
    controls.append(field)
    button('ซ่อมช็อต','repair',field)
    if(preview){
      const stopScan=fullScreening(controls,box,item,token,field,preview)
      const stopExport=exportSize(box,item,token)
      const stopCompare=compareShot(controls,box,item,token,field)
      scanCleanup.set(box,()=>{stopScan();stopExport();stopCompare()})
    }
  }
  if(done&&status!=='running'){
    const history=document.createElement('button')
    history.textContent='ประวัติช็อต JSON'
    history.onclick=async()=>{
      try{
        const data=await request('/'+id+'/history')
        if(!data.shots.length)throw Error('งานเดิมยังไม่มีประวัติช็อต')
        const a=document.createElement('a')
        a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
        a.download='EP'+episode+'-v'+version+'-shots.json'
        a.click()
        setTimeout(()=>URL.revokeObjectURL(a.href),30000)
      }catch(e){$('queueStatus').textContent=e.message}
    }
    controls.append(history)
  }
  if(status!=='running')button('ลบงาน','remove')
  return box
}

function updateCard(list,item){
  if(item.status==='failed'){
    const key='aigen.failure.'+item.id
    const stamp=String(item.failedAt||item.created)
    let seen=seenFailures.get(key)
    try{seen??=sessionStorage.getItem(key)}catch{}
    if(seen!==stamp){
      window.aigenError('คิวเรนเดอร์',{code:item.failureCode||'ERROR',site:item.failureSite},
        'ตอน '+item.episode+' · จบแล้ว '+item.done+'/'+item.total+' ช็อต · '+item.format)
      seenFailures.set(key,stamp)
      try{sessionStorage.setItem(key,stamp)}catch{}
    }
  }
  const prev=list.querySelector('[data-job="'+item.id+'"]')
  const state=JSON.stringify({...item,live:undefined,review:!!recentReport(item)})
  if(prev?.dataset.state===state){showUsage(prev,item.live);return}
  const next=card(item)
  next.dataset.state=state
  if(prev){releaseMedia(prev);prev.replaceWith(next)}
  else list.append(next)
}

let archivePage=0,cursor
const schedulePoll=()=>{timer=setTimeout(()=>refresh(true),2000)}
export async function refresh(periodic=false){
  refreshController?.abort()
  clearTimeout(timer)
  if(document.hidden)return
  refreshController=new AbortController()
  const {signal}=refreshController
  try{
    const response=await request('','GET',undefined,signal,{cursor:periodic===true&&cursor||'full'})
    if(signal.aborted)return
    if(response.running){
      updateCard($('jobs'),response.running)
      schedulePoll()
      return
    }
    const all=Array.isArray(response)?response:response.items
    cursor=response.cursor
    onChange?.(all)
    const pending=all.filter(j=>j.status!=='done')
    const archive=all.filter(j=>j.status==='done').reverse()
    const pages=Math.ceil(archive.length/12)
    archivePage=Math.max(0,Math.min(archivePage,pages-1))
    $('archiveNewer').disabled=archivePage===0
    $('archiveOlder').disabled=archivePage+1>=pages
    const items=pending.concat(archive.slice(archivePage*12,archivePage*12+12))
    compare(items)
    renderCosts(all)
    const runs=all.filter(j=>j.end).slice(-24).sort((a,b)=>a.end.time-b.end.time)
    $('trend').hidden=!runs.length
    $('trendRows').textContent=runs.map(j=>{
      const e=j.end
      return 'ตอน '+j.episode+' · '+new Date(e.time).toLocaleTimeString('th-TH')+
        ' · RAM '+e.ramMiB+' · Node '+e.rssMiB+' · VRAM '+(e.vramMiB??'—')+
        ' · ดิสก์ว่าง '+(e.diskFreeMiB??'—')+' MiB'+(e.retainedBytes?' · เก็บงาน '+Math.ceil(e.retainedBytes/1024**2)+' MiB':'')+' · ไฟล์เปิด '+(e.openFiles??'—')
    }).join('\n')
    const list=$('jobs')
    $('queueStatus').textContent='ยังไม่เสร็จ '+pending.length+' / 12 · คลังงานเสร็จ '+archive.length+
      (pages?' งาน · หน้า '+(archivePage+1)+' / '+pages:'')+' · ไฟล์ยังอยู่บนดิสก์'
    for(const node of [...list.children])if(!items.some(item=>item.id===node.dataset.job)){releaseMedia(node);node.remove()}
    for(const item of items)updateCard(list,item)
    items.forEach((item,i)=>{
      const node=list.querySelector('[data-job="'+item.id+'"]')
      if(node&&node!==list.children[i])list.insertBefore(node,list.children[i]||null)
    })
    if(items.some(j=>['queued','running'].includes(j.status)))schedulePoll()
  }catch(err){
    if(signal.aborted)return
    window.aigenError('เชื่อมต่อคิว',err)
    $('queueStatus').textContent='เชื่อมต่อคิวไม่ได้ กดรีเฟรชเมื่อเซิร์ฟเวอร์พร้อม'
  }
}

export async function reviewBeforeNext(item,signal,report){
  const path='/'+item.id
  let state=await request(path+'/status','GET',undefined,signal)
  while(state.status!=='done'){
    if(!['queued','running'].includes(state.status))throw Error(state.message+' · ตรวจคิวก่อนส่งต่อ')
    if(state.status==='queued'&&state.previousId){
      const parent=await request('/'+state.previousId+'/status','GET',undefined,signal)
      if(['paused','failed'].includes(parent.status))throw Error('ตอนก่อนหน้าหยุดอยู่ ตรวจคิวก่อนส่งต่อ')
    }
    report(state.message)
    await new Promise((resolve,reject)=>{
      const stop=()=>{clearTimeout(timer);reject(signal.reason)}
      const timer=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve()},4000)
      signal.addEventListener('abort',stop,{once:true})
      if(signal.aborted)stop()
    })
    state=await request(path+'/status','GET',undefined,signal)
  }
  if(localStorage.getItem('aigen.signoff.'+item.id+'.'+state.version)==='1')return
  report('กำลังตรวจภาพ')
  const response=await fetch('/api/jobs'+path+'/quality',{method:'POST',headers:{'X-Aigen-Queue':token()},signal})
  if(!response.ok)throw Error((await response.json()).error)
  let result
  await readEvents(response,event=>{
    if(event.report)result=event
    else if(Number.isFinite(event.progress))report('ตรวจภาพ '+Math.floor(event.progress*100)+'%')
  })
  if(!result||result.version!==state.version)throw Error('ตรวจภาพไม่ครบหรือรุ่นเปลี่ยน โปรดตรวจอีกครั้ง')
  const {freeze,flash,jump}=result.report.counts
  if(freeze||flash||jump)rememberReport(item.id,state.version,result.report)
  if(freeze||flash||jump)throw Error('พบภาพค้าง '+freeze+' · กะพริบ '+flash+' · กระโดด '+jump+
    ' จุด ตรวจงานในคิวแล้วซ่อมหรืออนุมัติวิดีโอรุ่นนี้ จากนั้นเลือกช่วงที่ยังส่งไม่ครบ')
}
export const pendingJobs=signal=>request('/pending','GET',undefined,signal)
export const queueItems=signal=>request('','GET',undefined,signal)
export async function enqueue(options,update=true){
  const item=await request('','POST',await videoForm(options),options.signal)
  if(update){
    await refresh()
    $('queue').scrollIntoView({block:'nearest'})
  }
  return item
}
export function initQueue(listener){
  onChange=listener
  $('archiveNewer').onclick=()=>{archivePage--;refresh()}
  $('archiveOlder').onclick=()=>{archivePage++;refresh()}
  $('refreshJobs').onclick=refresh
  document.addEventListener('visibilitychange',refresh)
  refresh()
}

function compare(items){
  const box=$('compare')
  const done=items.filter(j=>j.status==='done'&&j.version===1&&j.comparison&&j.resources&&!j.previousId)
  const key=JSON.stringify(done.map(j=>j.id))
  if(box.dataset.key===key)return
  box.dataset.key=key
  releaseMedia(box)
  box.replaceChildren()
  for(const group of new Set(done.map(j=>j.windowGroup).filter(Boolean))){
    const jobs=done.filter(j=>j.windowGroup===group&&j.resources.tela?.ms).sort((a,b)=>a.resources.tela.ms-b.resources.tela.ms)
    if(new Set(jobs.map(j=>j.span)).size<2)continue
    const panel=document.createElement('details')
    const title=document.createElement('summary')
    title.textContent='เทียบช่วงเฟรม · ตอน '+jobs[0].episode+' · '+jobs[0].format.toUpperCase()+' · เรียงตามเวลา Tela'
    panel.append(title)
    for(const job of jobs){
      const stats=document.createElement('p')
      const {ms,vramMiB}=job.resources.tela
      stats.textContent=job.span+' เฟรม × '+job.windows+' ช่วง · '+(ms/1000).toFixed(1)+' วิ · VRAM ทั้งเครื่อง '+(vramMiB?vramMiB+' MiB':'ไม่มีข้อมูล')
      const use=document.createElement('button')
      use.textContent='เลือก '+job.span+' เฟรมสำหรับงานถัดไป'
      use.onclick=()=>{$('span').value=String(job.span);$('span').dispatchEvent(new Event('change'))}
      panel.append(stats,use)
    }
    box.append(panel)
  }
  for(const item of done){
    const base=done.find(j=>j.comparison===item.comparison&&j.format==='int8')
    if(!base||item.format==='int8')continue
    const panel=document.createElement('details')
    const title=document.createElement('summary')
    title.textContent='เทียบใบหน้าตอน '+item.episode+' · INT8 กับ '+item.format.toUpperCase()
    panel.append(title)
    for(const job of [base,item]){
      const rows=Object.values(job.resources)
      const time=rows.reduce((sum,r)=>sum+r.ms,0)
      const peak=Math.max(...rows.map(r=>r.vramMiB||0))
      const stats=document.createElement('p')
      stats.textContent=job.format.toUpperCase()+' · '+(time/1000).toFixed(1)+' วิ · VRAM ทั้งเครื่อง '+(peak?peak+' MiB':'ไม่มีข้อมูล')
      const video=document.createElement('video')
      Object.assign(video,{controls:true,preload:'none',src:'/api/jobs/'+job.id+'/video'})
      panel.append(stats,video)
    }
    const choice=document.createElement('select')
    choice.setAttribute('aria-label','ผลตรวจใบหน้า')
    for(const label of ['รอตรวจใบหน้าและรายละเอียด','ใกล้เคียง INT8','ด้อยกว่า INT8','ดีกว่า INT8'])choice.add(new Option(label))
    const review='aigen.review.'+base.id+'.'+item.id
    choice.value=localStorage.getItem(review)||choice.options[0].value
    choice.onchange=()=>localStorage.setItem(review,choice.value)
    panel.append(choice)
    const restore=document.createElement('button')
    restore.textContent='เลือก INT8 สำหรับงานถัดไป'
    restore.disabled=![...$('format').options].some(o=>o.value==='int8')
    restore.onclick=()=>{$('format').value='int8';$('format').onchange()}
    panel.append(restore)
    box.append(panel)
  }
}

function review(box,item){
  const panel=document.createElement('details')
  const summary=document.createElement('summary')
  summary.textContent='ตรวจความต่อเนื่อง · รุ่น '+item.version
  panel.append(summary)
  if(item.reference){
    const img=document.createElement('img')
    img.alt='ภาพอ้างอิงตอนเปิด'
    img.style.cssText='max-width:100%;max-height:240px;display:block'
    panel.append(img)
    let request,url
    const clear=()=>{
      request?.abort()
      img.onload=img.onerror=null
      img.removeAttribute('src')
      if(url)URL.revokeObjectURL(url)
      url=undefined
    }
    reviewCleanup.set(box,clear)
    panel.ontoggle=async()=>{
      clear()
      if(!panel.open||!panel.isConnected)return
      request=new AbortController()
      const {signal}=request
      try{
        const response=await fetch('/api/jobs/'+item.id+'/reference',{signal,headers:{'X-Aigen-Queue':token()}})
        if(!response.ok)throw Error()
        const blob=await response.blob()
        if(signal.aborted||!panel.open||!panel.isConnected)return
        const current=url=URL.createObjectURL(blob)
        img.onload=img.onerror=()=>{
          URL.revokeObjectURL(current)
          if(url===current)url=undefined
        }
        img.src=current
      }catch{if(!signal.aborted)img.alt='โหลดภาพเปิดไม่ได้'}
    }
  }else panel.append('งานนี้ไม่มีภาพเปิด ให้ตรวจเทียบกับต้นฉบับด้วยตนเอง')
  const key='aigen.signoff.'+item.id+'.'+item.version
  const checks=['ใบหน้าและทรงผม','เสื้อผ้าและสี','เครื่องหมายและของติดตัว','ภาพ เสียง และรอยต่อ'].map((text,i)=>{
    const label=document.createElement('label')
    const input=document.createElement('input')
    input.type='checkbox'
    input.checked=localStorage.getItem(key+'.'+i)==='1'
    label.append(input,' '+text)
    panel.append(label)
    return input
  })
  const approve=document.createElement('button')
  const refresh=()=>{
    const approved=localStorage.getItem(key)==='1'
    approve.disabled=!checks.every(c=>c.checked)
    approve.textContent=approved?'ถอนการอนุมัติวิดีโอ':'อนุมัติวิดีโอรุ่นนี้'
    summary.textContent='ตรวจความต่อเนื่อง · รุ่น '+item.version+(approved?' · อนุมัติแล้ว':' · รอตรวจ')
  }
  checks.forEach((input,i)=>input.onchange=()=>{
    localStorage.setItem(key+'.'+i,input.checked?'1':'0')
    if(!input.checked)localStorage.removeItem(key)
    refresh()
    renderCosts(lastJobs)
  })
  approve.onclick=()=>{
    localStorage.setItem(key,localStorage.getItem(key)==='1'?'0':'1')
    refresh()
    renderCosts(lastJobs)
  }
  refresh()
  panel.append(approve)
  box.append(panel)
}

let lastJobs=[]
function renderCosts(items){
  lastJobs=items
  const groups=new Map()
  for(const j of items){
    if(!j.resources||j.status==='running')continue
    const group=JSON.stringify([j.series,j.seriesSeed])
    if(!groups.has(group))groups.set(group,[])
    groups.get(group).push(j)
  }
  $('cost').hidden=!groups.size
  $('costRows').textContent=[...groups.values()].map(jobs=>{
    const approved=new Map(),first=new Map()
    let ms=0,peak=0,ram=0
    for(const j of jobs){
      if(!first.has(j.episode))first.set(j.episode,j)
      ms+=j.previousMs||0
      for(const r of Object.values(j.resources)){
        ms+=r.ms
        peak=Math.max(peak,r.vramMiB||0)
        ram=Math.max(ram,r.ramMiB||0)
      }
      if(j.status==='done'&&localStorage.getItem('aigen.signoff.'+j.id+'.'+j.version)==='1')
        approved.set(j.episode,j)
    }
    const seconds=[...approved.values()].reduce((sum,j)=>sum+j.seconds,0)
    const passed=[...first.values()].filter(j=>j.version===1&&j.status==='done'&&
      localStorage.getItem('aigen.signoff.'+j.id+'.1')==='1').length
    return (jobs[0].series||'ซีรีส์')+' · อนุมัติ '+approved.size+'/'+first.size+' ตอน · รุ่นแรกที่อนุมัติ '+passed+'/'+first.size+
      ' · '+(seconds?(ms/1000/seconds).toFixed(2)+' นาทีประมวลผล / นาทีวิดีโอ':'รออนุมัติ')+
      ' · สูงสุดที่พบ RAM '+(ram||'—')+' / VRAM '+(peak||'—')+' MiB'
  }).join('\n')
}
