export const formatLabels = {int8:'INT8 ConvRot · ต้นฉบับ',int4:'INT4 · W4A8',nvfp4:'NVFP4 · Blackwell'}

const engineSources={installed:'TELA_INSTALL_DIR',portable:'app/bin',override:'TELA_BIN',local:'ไฟล์ที่สร้างจากโปรเจกต์',path:'PATH',missing:'ยังไม่พบเอนจิน'}
const doctorStatus={ok:'ผ่าน',warning:'มีรายการที่ต้องตรวจ',unavailable:'ยังไม่ได้ตรวจ',failed:'ตรวจไม่สำเร็จ',
  'no-gpu':'CUDA ใช้งานไม่ได้','missing-ffmpeg':'Tela หา FFmpeg ไม่พบ'}
export function engineSummary(engine){
  if(!engine)return ''
  return ['Tela '+engineSources[engine.source],engine.version&&'รุ่น '+engine.version,
    'doctor '+doctorStatus[engine.doctor]].filter(Boolean).join(' · ')
}

export function recommendedFormat(profile,still=false){
  const {formats=[],target,vramTotalMiB,vramFreeMiB,ramAvailableMiB,nativeImage}=profile||{}
  const low=vramTotalMiB<=12288||vramFreeMiB<=10240||ramAvailableMiB<=16384
  if(low&&formats.includes(target))return target
  if(still&&nativeImage)return 'native'
  return formats.includes('int8')?'int8':formats[0]
}

export function fillFormats(select,status) {
  const formats=status.formats || []
  select.replaceChildren(...formats.map(f=>new Option(formatLabels[f],f)))
  if (!formats.length) select.add(new Option('ยังไม่มีโมเดล',''))
  const saved=localStorage.getItem('aigen.format')
  const best=recommendedFormat(status)
  if(best){
    select.value=formats.includes(saved)?saved:best
    const option=Array.from(select.options).find(o=>o.value===best)
    option.textContent+=' · แนะนำ'
  }
  select.onchange=()=>localStorage.setItem('aigen.format',select.value)
}

// Both operations stream small NDJSON messages, including blank heartbeat objects.
export async function readEvents(response,handle) {
  if (!response.ok) throw Object.assign(Error(await response.text()),{code:'HTTP_'+response.status})
  let pending=''
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
  while (true) {
    const {value,done}=await reader.read()
    if (done) break
    const lines=(pending+value).split('\n')
    pending=lines.pop()
    for (const line of lines) {
      const event=JSON.parse(line)
      if (event.error) throw Object.assign(Error(event.error),{code:event.code,site:event.site})
      handle(event)
    }
  }
}

export function queueChoices(device,comfy,pins,reference){
  const low=(device.vramTotalMiB>0&&device.vramTotalMiB<=8192)||
    (device.ramAvailableMiB!=null&&device.ramAvailableMiB<=8192)||
    (device.vramFreeMiB!=null&&device.vramFreeMiB<=6144)
  const selected=comfy?.selected||[]
  const missing=[...(comfy?.missing||[])]
  if(selected.length!==3)missing.push('ตรวจรายการ Wan ทั้งสามไฟล์ไม่ได้')
  if(pins&&(!Array.isArray(pins)||pins.length!==3))missing.push('เลือกไฟล์ Wan ใหม่ในคลัง')
  selected.forEach(({choices,name,loader},i)=>{
    if(pins?.[i]?!choices?.includes(pins[i]):!name)missing.push(loader+' ไม่พบไฟล์ที่เลือก')
  })
  if(!device.mp4)missing.push('ต้องมี FFmpeg และ ffprobe')
  const format=recommendedFormat(device)
  const tela={id:'tela',label:'Tela · FL2VA',format,issue:device.telaIssue||(!format?'ขาด H3':'')}
  const ref={id:'identity',label:'Tela · Ref2VA',issue:[device.ref?.telaIssue??'ไม่พบ Ref2VA',!reference&&'เพิ่มภาพตัวละคร'].filter(Boolean).join(' · ')}
  const wan={id:'wan',label:'Wan 2.2 · 5B',issue:missing.join(' · ')}
  const options=low?[wan,tela,ref]:reference?[ref,tela,wan]:[tela,ref,wan]
  return {low,options}
}
