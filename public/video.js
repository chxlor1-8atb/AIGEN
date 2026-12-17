import {engineSummary,fillFormats,readEvents} from './models.js'
import {planVideo,durations} from './plan.js'
const $ = id => document.getElementById(id)

export function configureVideo(status,useDefault) {
  const {mp4,telaIssue}=status
  fillFormats($('format'),status)
  const select = $('renderer')
  select.options[0].disabled = !mp4
  select.options[1].disabled = !!telaIssue
  if (mp4 && useDefault) select.value = 'mp4'
  $('availability').textContent = [
    mp4 ? '' : 'MP4 ต้องใช้ FFmpeg พร้อม libx264',
    engineSummary(status.telaEngine),
    telaIssue ? 'Tela AI · '+telaIssue : 'Tela · '+status.formats.map(f=>f.toUpperCase()).join(' / ')
  ].filter(Boolean).join(' · ')
}

export function updatePlan(ratio) {
  const engine = $('renderer').value
  const select = $('seconds')
  const web = engine === 'webm'
  const wan=engine.startsWith('wan')
  $('wanHelp').hidden=!wan
  $('availability').hidden=wan
  const allowed = wan?[2,4]:web ? [4,8] : durations
  if (select.options.length !== allowed.length||Number(select.options[0]?.value)!==allowed[0]) {
    const previous = Number(select.value)
    select.replaceChildren(...allowed.map(s => new Option(s+' วินาที',s)))
    select.value = allowed.includes(previous) ? previous : (wan?2:web ? 4 : 8)
  }
  $('modelChoice').hidden = engine !== 'tela'
  $('budgetBox').hidden = engine !== 'tela'
  const timeline = $('timeline')
  timeline.replaceChildren()
  if (web) {
    $('schedule').textContent = 'ซูมภาพนิ่งในแท็บนี้'
    $('explain').textContent = 'เปิดแท็บไว้ระหว่างบันทึก ภาพที่อัปโหลดจะอยู่ในเบราว์เซอร์'
    return
  }
  const {frames,fps,width,height,count,span,overlap} = planVideo(engine,Number(select.value),ratio)
  let remaining = frames
  for (let i=0; i<count; ++i) {
    const part = document.createElement('span')
    const added = Math.min(i ? span-overlap : span, remaining)
    part.style.flexGrow = added
    remaining -= added
    timeline.append(part)
  }
  $('schedule').textContent = count+' ช่วง  →  1 MP4 · '+width+' × '+height
  const details = wan?'Wan 2.2 5B'+(engine==='wan-rife'?' · RIFE ×3':''):engine === 'tela'
    ? 'AI สร้างการเคลื่อนไหว '+(count>1 ? 'ครั้งละ '+span+' เฟรม ซ้อนอย่างน้อย '+overlap+' เฟรม' : 'ในช่วงเดียว')+' · '+(frames/fps).toFixed(2)+' วินาที'
    : 'ซูมภาพนิ่งทีละ 4 วินาที ใช้ CPU'
  $('explain').textContent = details+' · '+fps+' fps · ไม่มีเสียง ประมวลผลบนเครื่องที่รัน AIGEN'
}

export async function openingPNG(canvas){
  if(!canvas)return
  const image=await new Promise(resolve=>canvas.toBlob(resolve))
  if(!image)throw Error('แปลงภาพเปิดเป็น PNG ไม่สำเร็จ ลองลดขนาดภาพหรือปิดงานอื่น')
  return image
}

export async function videoForm({canvas,opening,text,ratio,seconds,board,reuseDone,wanSelection,expectedRevision,expectedImage,expectedWriter}) {
  const engine = board ? 'tela' : $('renderer').value
  const body = new FormData()
  if(board&&$('episodeRest'))body.set('episodeRest',$('episodeRest').value)
  if(board&&$('heatLimit'))body.set('heatLimit',$('heatLimit').value)
  if(reuseDone)body.set('reuseDone','1')
  body.set('engine',engine)
  body.set('ratio',ratio)
  body.set('seconds',seconds)
  body.set('budget',$('budget').value)
  if(engine.startsWith('wan')||board?.generator==='wan'){
    const pinned=wanSelection===undefined?localStorage.getItem('aigen.wan.files'):wanSelection
    if(pinned)body.set('wanFiles',pinned)
  }
  if(expectedImage)body.set('expectedImage',expectedImage)
  if(expectedWriter)body.set('expectedWriter',expectedWriter)
  if(expectedRevision)body.set('expectedRevision',expectedRevision)
  if(engine.startsWith('wan'))body.set('text',text)
  if (engine === 'tela') {
    body.set('format',$('format').value)
    if (board) body.set('board',JSON.stringify(board))
    else body.set('text',text)
  }
  if(board?.musicLevel)body.set('music',$('musicFile').files[0],'music.mp3')
  const image=opening??await openingPNG(canvas)
  if(image)body.set('image',image,'source.png')
  return body
}

export async function renderVideo(options) {
  const {signal,board}=options
  const body=await videoForm(options)
  const response = await fetch('/api/video',{method:'POST',body,signal})
  let file,source,metrics,memory,promptHits=0
  await readEvents(response,event=>{
    if(event.file){file=event.file;source=event.source}
    if(event.promptHit)promptHits++
    if(event.metrics)metrics=event.metrics
    if(event.memory)memory=event.memory
    if (event.label) {
      $('phase').textContent = event.label
      if (event.fraction !== undefined) {
        const percent = Math.min(99,Math.floor(event.fraction*100))
        $('progress').value = percent
        const segments = $('timeline').children
        const index = board ? Math.floor(event.renderFraction*segments.length) : event.index ?? segments.length
        Array.from(segments).forEach((part,i)=>{
          part.classList.toggle('done', i<index)
          part.classList.toggle('activePart',i===index)
        })
        $('create').textContent = 'กำลังสร้างวิดีโอ '+percent+'%'
      }
    }
  })
  if (!file) throw Error('การเชื่อมต่อขาดระหว่างสร้างวิดีโอ')
  if(board){
    for(const part of $('timeline').children)part.className='done'
    return {file,source,metrics,memory,promptHits}
  }
  $('phase').textContent = 'กำลังรับไฟล์ MP4'
  const result = await fetch(file,{signal})
  if (!result.ok) throw Error('รับไฟล์วิดีโอไม่สำเร็จ')
  const blob = await result.blob()
  for (const part of $('timeline').children) part.className = 'done'
  return blob
}
