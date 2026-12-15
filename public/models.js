export const formatLabels = {int8:'INT8 ConvRot · ต้นฉบับ',int4:'INT4 · W4A8',nvfp4:'NVFP4 · Blackwell'}

const engineSources={installed:'TELA_INSTALL_DIR',portable:'app/bin',override:'TELA_BIN',local:'ไฟล์ที่สร้างจากโปรเจกต์',path:'PATH',missing:'ยังไม่พบเอนจิน'}
const doctorStatus={ok:'ผ่าน',warning:'มีรายการที่ต้องตรวจ',unavailable:'ยังไม่ได้ตรวจ',failed:'ตรวจไม่สำเร็จ',
  'no-gpu':'CUDA ใช้งานไม่ได้','missing-ffmpeg':'Tela หา FFmpeg ไม่พบ'}
export function engineSummary(engine){
  if(!engine)return ''
  return ['Tela '+engineSources[engine.source],engine.version&&'รุ่น '+engine.version,
    'doctor '+doctorStatus[engine.doctor]].filter(Boolean).join(' · ')
}

export function fillFormats(select,status) {
  const formats=status.formats || []
  select.replaceChildren(...formats.map(f=>new Option(formatLabels[f],f)))
  if (!formats.length) select.add(new Option('ยังไม่มีโมเดล',''))
  const saved=localStorage.getItem('aigen.format')
  if (formats.includes(saved)) select.value=saved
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
