// Split at chapter headings first, then paragraphs or sentence boundaries.
// Keep original prose separate from the short editable prompt fields.
const heading=/^(?:#{1,4}\s+|(?:บท|ตอน|ภาค)(?:ที่)?\s*[๐-๙0-9]+|chapter\s+\d+|第[一二三四五六七八九十百千零〇两\d]+[章回节])/iu
export function splitBook(raw){
  const text=raw.replace(/\r\n?/g,'\n').trim()
  if(!text||text.includes('\0'))throw Error('เลือกไฟล์ข้อความ UTF-8 ที่มีเนื้อหา')
  const rows=[]
  let section='',title=''
  function flush(){
    while(section.trim()){
      if(rows.length>=500)throw Error('เกิน 500 ตอน กรุณาแบ่งต้นฉบับเป็นหลายโครงการ')
      let cut=section.length
      if(cut>2400){
        const segment=section.slice(0,2400)
        const breaks=['\n','。','！','？','. ','! ','? ',' '].map(s=>segment.lastIndexOf(s)+1)
        cut=breaks.find(i=>i>=1400)||2400
        if(/[\uD800-\uDBFF]/.test(section[cut-1]))cut--
      }
      const manuscript=section.slice(0,cut).trim()
      section=section.slice(cut).trimStart()
      const clean=s=>s.replace(/\|/g,' ').replace(/\s+/g,' ').trim()
      const event=clean(manuscript).slice(0,280).replace(/[\uD800-\uDBFF]$/,'')
      if(!event)throw Error('พบตอนที่ไม่มีข้อความ')
      rows.push({manuscript,event,arc:title||'ภาค '+(1+Math.floor(rows.length/10))})
    }
    section=''
  }
  for(const line of text.split('\n')){
    if(heading.test(line.trim())){
      flush()
      title=line.trim().replace(/\|/g,' ').slice(0,80).replace(/[\uD800-\uDBFF]$/,'')
    }
    section+=line+'\n'
    if(section.length>1200001)throw Error('ต้นฉบับยาวเกิน 500 ตอน')
  }
  flush()
  return rows
}
