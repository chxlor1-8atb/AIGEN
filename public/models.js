export const formatLabels = {int8:'INT8 ConvRot · ต้นฉบับ',int4:'INT4 · W4A8',nvfp4:'NVFP4 · Blackwell'}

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
  if (!response.ok) throw Error(await response.text())
  let pending=''
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
  while (true) {
    const {value,done}=await reader.read()
    if (done) break
    const lines=(pending+value).split('\n')
    pending=lines.pop()
    for (const line of lines) {
      const event=JSON.parse(line)
      if (event.error) throw Error(event.error)
      handle(event)
    }
  }
}
