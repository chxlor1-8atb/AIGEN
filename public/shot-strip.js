import {shotId,shotDirection,moveShot} from './shot-timing.js'
import {timecode} from './plan.js'

const $=id=>document.getElementById(id)
const names=['เปิดฉาก','จุดเปลี่ยน','ส่งต่อ']
const pageSize=6
export function shotStrip(getState,select,commit){
  let history,drag,revision,previous
  const list=$('shotStrip')
  function reset(){
    previous=null
    history={past:[],future:[]}
    revision=getState().episode.shotTiming
  }
  function go(i){
    const {shots}=getState()
    if(i>=0&&i<shots.length)select(i)
  }
  function move(from,to,mode='move'){
    const {episode,shots,locked}=getState()
    if(locked||from===to||!shots[from]||!shots[to])return
    if(mode==='move'&&shots[from].part!==shots[to].part&&
       !confirm('ย้ายข้ามช่วงเรื่อง? คำกำกับ ตัวละครและเสียงจะย้ายตาม ส่วนเหตุการณ์หลักและเวลาใช้ค่าของตำแหน่งใหม่'))return
    moveShot(episode,shots.length,from,to)
    revision=episode.shotTiming
    if(mode==='move'){
      history.past.push({from,to})
      if(history.past.length>50)history.past.shift()
      history.future=[]
    }
    commit(to)
  }
  function replay(undo){
    const src=undo?history.past:history.future
    const dest=undo?history.future:history.past
    if(!src.length||getState().locked||getState().episode.shotTiming!==revision)return
    const op=src.pop()
    dest.push(op)
    move(undo?op.to:op.from,undo?op.from:op.to,'history')
  }
  $('shotUndo').onclick=()=>replay(true)
  $('shotRedo').onclick=()=>replay(false)
  $('shotLeft').onclick=()=>{const {k}=getState();move(k,k-1)}
  $('shotRight').onclick=()=>{const {k}=getState();move(k,k+1)}
  $('stripBack').onclick=()=>go(Math.max(0,getState().k-pageSize))
  $('stripNext').onclick=()=>go(Math.min(getState().shots.length-1,getState().k+pageSize))
  function render(){
    const {episode,shots,k,cast,reference,locked,target}=getState()
    if(!history||revision!==episode.shotTiming)reset()
    const page=Math.floor(k/pageSize)*pageSize
    const stamp=[episode,locked,k,shots,cast,reference,episode.event,...episode.shots]
    for(let i=page;i<Math.min(page+pageSize,shots.length);i++){
      const id=shotId(episode,i)
      stamp.push(id,episode.directions[id],episode.castIds?.[id],episode.speech?.[id]?.slot)
    }
    if(previous&&stamp.length===previous.length&&stamp.every((v,i)=>v===previous[i]))return
    previous=stamp
    $('stripBack').disabled=page===0
    $('stripNext').disabled=page+pageSize>=shots.length
    $('shotLeft').disabled=locked||k===0
    $('shotRight').disabled=locked||k===shots.length-1
    $('shotUndo').disabled=locked||!history.past.length
    $('shotRedo').disabled=locked||!history.future.length
    $('stripCount').textContent=(page+1)+'–'+Math.min(shots.length,page+pageSize)+' / '+shots.length
    list.replaceChildren()
    for(let i=page;i<Math.min(page+pageSize,shots.length);i++){
      const {part,start,frames}=shots[i]
      const id=shotId(episode,i),role=cast?.[episode.castIds?.[id]],speech=episode.speech?.[id]
      const card=document.createElement('button')
      card.type='button'
      card.draggable=!locked
      card.setAttribute('aria-pressed',String(i===k))
      const note=(tag,value)=>{
        const text=document.createElement(tag)
        text.textContent=value
        card.append(text)
      }
      note('b',String(i+1).padStart(2,'0')+' · '+names[part])
      const photo=role?.photo||reference
      if(photo){
        const img=document.createElement('img')
        img.alt=role?.photo?'ภาพอ้างอิง '+role.name:'ภาพเปิดของเรื่อง'
        img.draggable=false
        img.src=photo
        card.append(img)
      }else note('em',timecode(Math.floor(start/24)))
      note('small',timecode(Math.floor(start/24))+' · '+(Math.min(frames,target-start)/24).toFixed(1)+' วิ')
      note('span',shotDirection(episode,i)||episode.shots[part]||episode.event||names[part])
      note('small',(role?.name||'ตัวเอก')+(speech?' · เสียง '+(speech.slot||'หลัก'):''))
      card.onclick=()=>{go(i);list.querySelector('[aria-pressed=true]')?.focus({preventScroll:true})}
      card.ondragstart=e=>{
        drag={episode,i}
        e.dataTransfer.effectAllowed='move'
        e.dataTransfer.setData('text/plain',String(i+1))
      }
      card.ondragover=e=>{
        if(!locked&&drag?.episode===episode){e.preventDefault();card.classList.add('dropShot')}
      }
      card.ondragleave=()=>card.classList.remove('dropShot')
      card.ondragend=()=>{drag=null;list.querySelectorAll('.dropShot').forEach(b=>b.classList.remove('dropShot'))}
      card.ondrop=e=>{
        e.preventDefault()
        card.classList.remove('dropShot')
        if(drag?.episode===episode)move(drag.i,i)
        drag=null
      }
      list.append(card)
    }
  }
  return {render,reset}
}
