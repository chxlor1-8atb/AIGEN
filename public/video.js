import {planVideo,durations} from './plan.js'
const $ = id => document.getElementById(id)

export function configureVideo({mp4,telaIssue},useDefault) {
  const select = $('renderer')
  select.options[0].disabled = !mp4
  select.options[1].disabled = !!telaIssue
  if (mp4 && useDefault) select.value = 'mp4'
  $('availability').textContent = [
    mp4 ? '' : 'MP4 ต้องใช้ FFmpeg พร้อม libx264',
    telaIssue ? 'Tela AI · '+telaIssue : 'พบชุดโมเดล Tela INT8'
  ].filter(Boolean).join(' · ')
}

export function updatePlan(ratio) {
  const engine = $('renderer').value
  const select = $('seconds')
  const web = engine === 'webm'
  const allowed = web ? [4,8] : durations
  if (select.options.length !== allowed.length) {
    const previous = Number(select.value)
    select.replaceChildren(...allowed.map(s => new Option(s+' วินาที',s)))
    select.value = allowed.includes(previous) ? previous : (web ? 4 : 8)
  }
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
  const details = engine === 'tela'
    ? 'AI สร้างการเคลื่อนไหว '+(count>1 ? 'ครั้งละ '+span+' เฟรม ซ้อนอย่างน้อย '+overlap+' เฟรม' : 'ในช่วงเดียว')+' · '+(frames/fps).toFixed(2)+' วินาที'
    : 'ซูมภาพนิ่งทีละ 4 วินาที ใช้ CPU'
  $('explain').textContent = details+' · '+fps+' fps · ไม่มีเสียง ประมวลผลบนเครื่องที่รัน AIGEN'
}

export async function renderVideo({canvas,text,ratio,seconds,signal}) {
  const engine = $('renderer').value
  const body = new FormData()
  body.set('engine',engine)
  body.set('ratio',ratio)
  body.set('seconds',seconds)
  body.set('budget',$('budget').value)
  if (engine === 'tela') body.set('text',text)
  if (canvas) {
    const image = await new Promise(resolve => canvas.toBlob(resolve))
    body.set('image',image,'source.png')
  }
  const response = await fetch('/api/video',{method:'POST',body,signal})
  if (!response.ok) throw Error(await response.text())
  let pending = '', file
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  while (true) {
    const {value,done} = await reader.read()
    if (done) break
    const lines = (pending+value).split('\n')
    pending = lines.pop()
    for (const line of lines) {
      const event = JSON.parse(line)
      if (event.error) throw Error(event.error)
      if (event.file) file = event.file
      if (event.label) {
        $('phase').textContent = event.label
        if (event.fraction !== undefined) {
          const percent = Math.min(99,Math.floor(event.fraction*100))
          $('progress').value = percent
          const segments = $('timeline').children
          const index = event.index ?? segments.length
          Array.from(segments).forEach((part,i)=>{
            part.classList.toggle('done', i<index)
            part.classList.toggle('activePart',i===index)
          })
          $('create').textContent = 'กำลังสร้างวิดีโอ '+percent+'%'
        }
      }
    }
  }
  if (!file) throw Error('การเชื่อมต่อขาดระหว่างสร้างวิดีโอ')
  $('phase').textContent = 'กำลังรับไฟล์ MP4'
  const result = await fetch(file,{signal})
  if (!result.ok) throw Error('รับไฟล์วิดีโอไม่สำเร็จ')
  const blob = await result.blob()
  for (const part of $('timeline').children) part.className = 'done'
  return blob
}
