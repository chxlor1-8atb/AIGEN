import {assess} from './story.js'

// Only use the always-resident episode summaries. Never fetch every shot or portrait.
export function continuityRows(project){
  const rows=[]
  assess(project,project.episodes.length-1,state=>{
    const e=project.episodes[state.episode-1]
    const changes=(e.memory||[]).map(({key,value})=>key+' → '+(value||'เลิกใช้'))
    const required=(e.requires||[]).map(({key,value})=>key+' = '+value)
    const details=[e.use&&'ใช้ '+e.use,e.receive&&'ได้รับ '+e.receive,e.fact,
      ...required.map(s=>'ต้องมี '+s),...changes].filter(Boolean)
    rows.push({...state,arc:e.arc,place:e.place,event:e.event,details,
      approved:state.episode<=project.approved,seconds:e.seconds})
  })
  return rows
}

export function initContinuity(getProject,open,download){
  const $=id=>document.getElementById(id)
  const dialog=$('continuity')
  let rows=[],results=[],page=0
  const size=18
  function display(){
    const start=page*size
    $('auditRows').replaceChildren()
    const count=results.length
    $('auditCount').textContent=count?'แสดง '+(start+1)+'–'+Math.min(start+size,count)+' จาก '+count+' ตอน':'ไม่พบตอนที่ตรงกัน'
    $('auditBack').disabled=!page
    $('auditNext').disabled=start+size>=count
    for(const row of results.slice(start,start+size)){
      const card=document.createElement('button')
      card.type='button'
      const append=(tag,text)=>{
        const el=document.createElement(tag)
        el.textContent=text
        card.append(el)
      }
      append('b','EP '+row.episode+' · '+row.arc+' · '+row.place)
      append('small',(row.approved?'อนุมัติแล้ว':'ร่าง')+' · ขั้น '+row.level+' · '+row.points+' แต้ม')
      append('span',row.event)
      if(row.details.length)append('small',row.details.join(' · '))
      if(row.errors.length)append('strong',row.errors.join(' / '))
      card.onclick=()=>{dialog.close();open(row.episode-1)}
      $('auditRows').append(card)
    }
    $('auditRows').scrollTop=0
  }
  function filter(){
    page=0
    const query=$('auditQuery').value.trim().toLowerCase()
    results=rows.filter(row=>(!$('auditOnly').checked||row.errors.length)&&
      (!query||[row.arc,row.place,row.event,...row.details,...row.errors].some(s=>s.toLowerCase().includes(query))))
    display()
  }
  $('auditQuery').oninput=$('auditOnly').onchange=filter
  $('auditBack').onclick=()=>{page--;display()}
  $('auditNext').onclick=()=>{page++;display()}
  $('auditClose').onclick=()=>dialog.close()
  $('auditDownload').onclick=()=>download('AIGEN-continuity.json',{title:getProject().title,episodes:results})
  $('auditOpen').onclick=()=>{
    rows=continuityRows(getProject())
    const issues=rows.filter(row=>row.errors.length).length
    $('auditTotal').textContent=rows.length+' ตอน · พบข้อขัดแย้ง '+issues+' ตอน'
    $('auditQuery').value=''
    $('auditOnly').checked=!!issues
    filter()
    dialog.showModal()
  }
  dialog.onclose=()=>{rows=[];results=[];$('auditRows').replaceChildren()}
}
