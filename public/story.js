import {episodePlan} from './plan.js'
import {shotId,shotDirection,shotSeed} from './shot-timing.js'
// Twelve arcs. The last action of one arc is the opening beat of the next.
// These are editable plot beats, not generated footage.
const arcs = [
 ['เสียงของคนไร้ชื่อ','หอคัดตำราร้าง','แผ่นหยกแตก',
 'เปิดสมุดที่เขียนชื่อตนเองผิด|ป้ายชื่อแม่จางหายเมื่อระฆังดัง|ระบบให้สิบแต้มเมื่อคัดชื่อคนแปลกหน้า|พบลายมือแม่ใต้หน้าที่เพิ่งคัด|เด็กเฝ้าหอลืมชื่อพี่สาวต่อหน้าเขา|วางป้ายสองแผ่นซ้อนกันจนเห็นรอยลบ|ยอมเสียสิทธิ์สอบเพื่อคัดชื่อที่กำลังเลือน|แสงสีฟ้าของระบบไหลลงใต้พื้นหอ|รื้อแผ่นไม้ตามเสียงเคาะสามครั้ง|ประกบแผ่นหยกแตกจนเห็นแผนที่บ่อน้ำ'],
 ['เงาใต้บ่อ','บ่อน้ำหลังสำนัก','กระดิ่งดิน',
 'ก้มมองบ่อน้ำแล้วเห็นเงาแม่ยืนแทนเงาตัวเอง|หย่อนเชือกลงไปแต่ปลายเชือกกลับแห้งสนิท|เงาชี้ให้หมุนรอกทวนเข็ม|เผยบันไดดินซ่อนในผนังบ่อ|นับขั้นบันไดแล้วพบว่าขั้นที่สิบหายไป|ระบบขอชื่อหนึ่งชื่อเป็นค่าผ่านทาง|เขียนคำว่าไม่มีชื่อบนฝ่ามือแล้วยื่นให้เงา|เงาคืนภาพเด็กเฝ้าหอที่ยังจำพี่สาวได้|เสียงกระดิ่งดังจากในภาพ|รับกระดิ่งดินที่มีตราตลาดแลกฝัน'],
 ['ราคาความฝัน','ตลาดโคมกระดาษ','ใบเสร็จสีชาด',
 'เขย่ากระดิ่งเรียกพ่อค้าหน้ากากกระดาษ|เห็นฝันของแม่ถูกแขวนขายในโคม|พบป้ายราคาที่เปลี่ยนทุกครั้งที่กะพริบตา|ลองจับชีพจรให้ตรงกับแสงโคม|เห็นหญิงขนโคมแอบซ่อนป้ายชื่อ|ตามเธอผ่านม่านลูกปัดย้อนแสง|เธอชี้รอยนิ้วมือบนโต๊ะแลกแต้ม|ทาบนิ้วตนเองแล้วโต๊ะเผยยอดหักสิบปี|พ่อค้าพยายามกลบหลักฐานด้วยหมึก|ดึงใบเสร็จสีชาดออกจากหมึกทันก่อนจาง'],
 ['สำนักที่ถูกลืม','ลานสอบกลางฝน','ตราศิษย์คนที่ศูนย์',
 'น้ำฝนเผยเลขศูนย์บนใบเสร็จ|พบเบาะว่างอยู่นอกแถวผู้เข้าสอบ|นั่งลงแล้วทุกคนหันมองทะลุร่างเขา|ลองเดินผ่านม่านที่คนอื่นผ่านไม่ได้|เห็นอาจารย์คัดชื่อผู้สอบตกลงสมุดดำ|ปิดสมุดแล้วฝนหยุดอยู่กลางอากาศ|ตามหยดฝนย้อนขึ้นไปพบเงาเด็กเฝ้าหอ|เด็กชี้ให้สังเกตตราที่หายไปจากอกเสื้อ|ยอมออกจากม่านเพื่อให้ทุกคนมองเห็นอีกครั้ง|รับตราศิษย์คนที่ศูนย์จากมืออาจารย์'],
 ['ผู้เขียนกฎ','โรงหล่ออักษร','แม่พิมพ์กลับด้าน',
 'กดตราศิษย์ลงบนขี้ผึ้งอุ่น|รอยตรากลายเป็นรหัสเรียกช่างหล่อ|ช่างหล่อชูแบบอักษรของระบบขึ้นเทียบแสง|พบรอยแก้กฎในบรรทัดจ่ายรางวัล|เงาลายมือแม่ปรากฏบนแบบเก่า|ช่างหล่อเผยว่ามีแบบซ้อนอีกชั้น|ใช้ไอน้ำแยกกระดาษสองแผ่นออกจากกัน|พบข้อห้ามจ่ายแต้มด้วยชื่อคนอื่น|ระฆังเตือนทำให้แบบเก่าเริ่มละลาย|หล่อแม่พิมพ์กลับด้านเก็บข้อความเดิมไว้'],
 ['หนี้หนึ่งร้อยชื่อ','คลังบัญชีใต้เขา','กุญแจหินเกลือ',
 'พิมพ์กฎเดิมลงบนประตูคลัง|ประตูเผยบัญชีฝึกตนของศิษย์ทั้งสำนัก|มองเห็นด้ายจากคะแนนของตนโยงไปยังร้อยป้าย|จับเส้นที่สั่นตรงกับชีพจรแม่|พบชื่อแม่อยู่ฝั่งเจ้าหนี้|ลองส่งแต้มใหม่เข้าไหสำรองแทนการเบิกจากใคร|ไหส่องแสงเมื่อเด็กเฝ้าหอช่วยถือ|ค้นพบว่าแรงใจที่มอบให้โดยสมัครใจใช้แทนชื่อได้|ชวนศิษย์ที่ตามมาช่วยกันเปิดตู้เกลือ|หยิบกุญแจหินเกลือสลักรูปเรือไร้ฝั่ง'],
 ['แม่น้ำทวนคืน','ท่าเรือหมอกขาว','เข็มทิศไร้เงา',
 'ไขโซ่เรือแล้วเห็นสายน้ำไหลย้อน|ชายชราส่งไม้พายที่ลอยเองได้|ภาพวัยเด็กของผู้โดยสารลอยขึ้นข้างเรือ|ประคองภาพของแม่ไว้บนผิวน้ำ|ภาพเผยว่าแม่เคยพาคนไร้ชื่อข้ามแม่น้ำ|เงานายทะเบียนปิดทางน้ำ|ระบบเสนอทางลัดแลกความทรงจำวัยเด็ก|วางไม้พายให้เรือไหลตามกระแสแทน|หมอกแหวกออกเป็นทางเมื่อทุกคนเรียกชื่อกัน|รับเข็มทิศไร้เงาจากชายชราก่อนขึ้นฝั่ง'],
 ['เงาของผู้ดูแล','สวนกระจกพันบาน','เศษกระจกจันทรา',
 'เข็มทิศชี้ไปยังกระจกที่ไม่มีเงา|ใบหน้าอีกคนปรากฏเมื่อหันหลังให้กระจก|อีกฝ่ายเลียนการหายใจช้ากว่าหนึ่งจังหวะ|หยุดหายใจชั่วครู่เพื่อฟังเสียงจากอีกฝั่ง|เสียงแม่เรียกเงานั้นว่าผู้ดูแลคนแรก|ผู้ดูแลเปิดภาพวันที่สำนักเกือบดับสูญ|เห็นนายทะเบียนเปลี่ยนวิธีเก็บแต้มในคืนนั้น|ลองยื่นมือผ่านกระจกส่งแสงจากไหสำรอง|เงาจับมือเขาและยอมเปิดทาง|เก็บเศษกระจกจันทราที่ฉายภาพห้องพิจารณา'],
 ['คำให้การของเงา','ศาลาผู้รักษากฎ','ม้วนคำให้การ',
 'ฉายภาพจากกระจกกลางวงผู้เฒ่า|นายทะเบียนอ้างว่าเป็นความฝันที่ซื้อมา|หญิงขนโคมเปิดโคมของตนให้เห็นรอยต่อ|เปรียบเทียบเงาในโคมกับภาพกระจก|เด็กเฝ้าหอชี้เงาพี่สาวในหมู่พยาน|ผู้เฒ่าคนหนึ่งยอมวางป้ายชื่อปลอมลง|เสียงจากหลายป้ายเริ่มทับกันจนแยกไม่ออก|กำหนดลมหายใจให้พยานเล่าทีละคน|มือของนายทะเบียนสั่นเมื่อได้ยินชื่อลูกตน|ม้วนคำให้การปิดผนึกเองพร้อมแผนผังแกนระบบ'],
 ['สิบลมหายใจ','ห้องแกนปราณ','เมล็ดปราณต้นกำเนิด',
 'คลี่แผนผังทาบวงแหวนแกนปราณ|วงแหวนขยับตามลมหายใจสิบคน|พบช่องว่างหนึ่งช่องตรงตำแหน่งชื่อแม่|อาจารย์เผยว่าแม่ค้ำแกนแทนคนที่หายไป|แตะวงแหวนแล้วได้ยินเสียงแม่บอกให้หยุด|ลองถอนมือและเห็นแสงทั้งสำนักริบหรี่|วางไหสำรองไว้ข้างวงแหวน|พยานส่งแสงเข้าวงทีละคนโดยสมัครใจ|แกนเปิดออกเผยต้นอ่อนที่หันหาแสงคน|รับเมล็ดปราณต้นกำเนิดก่อนวงแหวนคลายตัว'],
 ['สวนที่ทุกคนจำได้','สวนหลังหอคัดตำรา','ดอกคืนชื่อ',
 'วางเมล็ดลงในหลุมเดิมที่แม่เคยขุด|ต้นอ่อนงอกเพียงครึ่งใบแล้วหยุด|เด็กเฝ้าหอเล่าเรื่องพี่สาวให้ต้นอ่อนฟัง|ใบที่สองคลี่ออกเป็นภาพของคนเล่า|ศิษย์ทั้งสำนักทยอยเล่าชีวิตคนไร้ชื่อ|นายทะเบียนมาพร้อมโคมของลูกที่ดับสนิท|เขาวางโคมลงแล้วเล่าความจริงเป็นครั้งแรก|ต้นไม้ผลิดอกที่ยังขาดกลีบกลาง|เล่าถึงวันที่แม่สอนให้เขาคัดชื่อตัวเอง|รับดอกคืนชื่อเมื่อกลีบสุดท้ายเปิดออก'],
 ['เจ้าของชื่อ','หอคัดตำรายามรุ่งสาง','สมุดหน้าใหม่',
 'วางดอกไม้บนหน้าที่เคยเขียนชื่อตนผิด|กลีบดอกแยกไปเกาะป้ายร้อยใบ|เด็กเฝ้าหอจำพี่สาวได้ก่อนเห็นใบหน้า|นายทะเบียนคืนป้ายชื่อสุดท้ายด้วยตนเอง|แม่ก้าวออกจากเงาหลังชั้นหนังสือ|ระบบเสนอให้เป็นเจ้าของบัญชีทุกคน|หันหน้าสมุดออกไปให้ทุกคนเห็นยอดที่แท้จริง|เขียนกฎให้เจ้าของชื่อเป็นผู้ยินยอมเท่านั้น|คืนพู่กันให้แม่ลงชื่อรับรองคู่กัน|เปิดสมุดหน้าใหม่ให้เด็กเฝ้าหอเขียนชื่อพี่สาวด้วยมือตนเอง']
]

export function newProject(){
  const episodes=arcs.flatMap(([arc,place,token,beats],a)=>beats.split('|').map((event,i)=>({
    arc,place,event,seconds:60,cadence:8,directions:{},shots:['','',''],fact:'',gain:10,advance:i===9,
    receive:i===9?token:'',use:i===0&&a?arcs[a-1][2]:''
  })))
  return {version:1,title:'บัญชีสวรรค์คืนชื่อ',hero:'หลินอวี้ ชายวัย 23 ปี ผมดำรวบสูง ปานรูปหยดน้ำใต้ตาซ้าย เสื้อคลุมคราม ขอบเงิน',
    style:'แฟนตาซีจีน ภาพยนตร์แสงธรรมชาติ ละอองปราณสีฟ้า สัญลักษณ์ระบบเป็นวงแสงรอบข้อมือซ้าย',
    rules:'ตามหาชื่อที่หายไปของแม่ ระบบให้แต้มจากการค้นพบความจริง ห้ามแลกชื่อผู้อื่นเพื่อเพิ่มพลัง',
    seed:7312,reference:'',approved:0,episodes}
}

export function originalSeries({title,hero,place,event,count,seconds}){
  if(!Number.isInteger(count)||count<1||count>500)throw Error('กำหนดจำนวนตอนตั้งแต่ 1 ถึง 500')
  if(![title,hero,place,event].every(s=>s.trim()&&!s.includes('|')))throw Error('ระบุรายละเอียดให้ครบโดยไม่มีเครื่องหมาย |')
  return validateProject({version:1,original:true,title,hero,
    style:'ภาพยนตร์ แสงธรรมชาติ คงรูปลักษณ์และสีประจำตัว',
    rules:'รักษาลำดับเหตุการณ์ ความทรงจำ และสิ่งของจากตอนก่อนหน้า',
    seed:crypto.getRandomValues(new Uint32Array(1))[0]%1000000000,reference:'',approved:0,
    episodes:Array.from({length:count},(_,i)=>({
      arc:'ภาค '+(Math.floor(i/10)+1),place,event:i?'':event,seconds,cadence:8,
      gain:0,advance:false,use:'',receive:'',fact:'',shots:['','',''],directions:{}
    }))})
}

export function assess(project,index,visit){
  const memory=new Map()
  let points=0,level=1
  const items=new Set()
  const errors=[]
  let before
  function snapshot(){return {points,level,items:[...items]}}
  for(let i=0;i<=index;i++){
    const e=project.episodes[i]
    if(i===index) before=snapshot()
    const start=errors.length
    const problem=msg=>errors.push('ตอน '+(i+1)+' · '+msg)
    for(const {key,value} of e.requires||[]){
      const active=memory.get(key)
      if(active?.value!==value)problem(key+' ต้องเป็น “'+value+'” แต่'+
        (active?'ตอน '+active.episode+' ระบุ “'+active.value+'”':'ยังไม่มีสถานะนี้'))
    }
    for(const {key,value} of e.memory||[]){
      if(value)memory.set(key,{value,episode:i+1})
      else memory.delete(key)
    }
    if(!e.arc.trim()||!e.event.trim()||!e.place.trim())problem('กรอกภาค สถานที่ และเหตุการณ์')
    if(e.use.trim()&&!items.has(e.use.trim()))problem('ยังไม่มี '+e.use.trim()+' ให้ใช้งาน')
    if(e.receive.trim()&&items.has(e.receive.trim()))problem('ได้รับของซ้ำ '+e.receive.trim())
    if(e.receive.trim())items.add(e.receive.trim())
    if(!Number.isInteger(e.gain)||e.gain<0||e.gain>100)problem('แต้มต้องเป็นจำนวนเต็ม 0 ถึง 100')
    else points+=e.gain
    if(e.advance){
      if(points<100)problem('แต้มไม่ครบ 100 สำหรับเลื่อนขั้น')
      else {
        points-=100
        level++
      }
    }
    visit?.({episode:i+1,points,level,errors:errors.slice(start)})
  }
  return {before,after:snapshot(),errors}
}

export function endingFor(episode){
  return episode.shots[2].trim()||episode.fact.trim()||episode.event
}

export function beats(p,i) {
  const e=p.episodes[i]
  const previous=p.episodes[i-1]
  const opening=previous ? endingFor(previous) : p.original?'เปิดฉากที่ '+e.place:'วงแสงสีฟ้าตื่นขึ้นบนข้อมือเป็นครั้งแรก'
  return [e.shots[0]||opening,e.shots[1]||e.event,endingFor(e)]
}

export function memoryBefore(project,index){
  const active=new Map()
  for(let i=0;i<index;i++){
    for(const {key,value} of project.episodes[i].memory||[]){
      active.delete(key)
      if(value)active.set(key,{key,value,episode:i+1})
    }
  }
  return [...active.values()].reverse()
}

export function context(p,i){
  const {before,after}=assess(p,i)
  const e=p.episodes[i]
  const firstRecent=Math.max(0,i-3)
  const recentEpisodes=p.episodes.slice(firstRecent,i)
  const recent=recentEpisodes.map(endingFor)
  const recentFacts=recentEpisodes
    .map((episode,j)=>({episode:firstRecent+j+1,fact:episode.fact,ending:recent[j]}))
    .filter(({fact,ending})=>fact.trim()&&fact.trim()!==ending)
    .map(({episode,fact})=>({episode,fact}))
  const slots=e.shotTiming?e.shotTiming.ids.map(id=>e.castIds?.[id]):Object.values(e.castIds||{})
  const roles=[...new Set(slots)].map(slot=>p.cast?.[slot]).filter(Boolean)
  const focus=[e.event,e.place,e.arc,e.fact,...roles.map(c=>c.name)].join(' ')
  const required=new Set(e.requires?.map(c=>c.key))
  const ranked=[[],[],[]]
  for(const fact of memoryBefore(p,i)){
    const group=ranked[required.has(fact.key)?0:focus.includes(fact.key)?1:2]
    if(group.length<12)group.push(fact)
  }
  const memory=ranked.flat().slice(0,12)
  const cast=roles.map(({name,history,relation})=>({name,history,relation}))
  return {...(e.manuscript?{manuscript:e.manuscript}:{}),...(memory.length?{memoryBefore:memory}:{}),...(e.memory?.length?{updatesAtEnd:e.memory}:{}),
    ...(cast.length?{cast}:{}),title:p.title,hero:p.hero,style:p.style,rules:p.rules,episode:i+1,arc:e.arc,place:e.place,
    recent,...(recentFacts.length?{recentFacts}:{}),
    priorEnding:recent.at(-1)||'',before,after,uses:e.use,reward:e.receive,
    event:e.event,consequence:e.fact,
    milestones:p.episodes.slice(0,i).filter(ep=>ep.advance).slice(-12).map(endingFor)}
}

// The writer sees only a projection. Never edit the inventory used by assess,
// the timeline, backups or render prompts to fit a model request.
export function writerContext(base,extra={}){
  const current={...base,...extra}
  const limit=10000
  if(base.before.items.length<=12){
    const text=JSON.stringify(current)
    if(text.length<=limit)return text
  }
  const {before,after,milestones,...scene}=current
  const focus=JSON.stringify(scene)
  const items=before.items.filter(item=>item===base.uses.trim()||focus.includes(item))
  const compact={...scene,memoryBefore:scene.memoryBefore?.slice(),inventoryFiltered:true,
    before:{...before,items},after:{...after,items:base.reward.trim()?[...items,base.reward.trim()]:items},
    milestones:milestones.slice()}
  let text=JSON.stringify(compact)
  if(text.length<=limit)return text
  // The current prop and reward also have explicit fields. Keep the most
  // recent history when long names or repeated flashbacks fill the budget.
  compact.before.items=items.filter(item=>item===base.uses.trim())
  compact.after.items=base.reward.trim()?[...compact.before.items,base.reward.trim()]:compact.before.items
  text=JSON.stringify(compact)
  while(text.length>limit && compact.milestones.length){
    compact.milestones.shift()
    text=JSON.stringify(compact)
  }
  while(text.length>limit&&compact.memoryBefore?.length){
    compact.memoryBefore.pop()
    text=JSON.stringify(compact)
  }
  if(text.length>limit)throw Error('ข้อมูลฉากยาวเกิน 10,000 ตัวอักษร โปรดย่อข้อความก่อนให้ AI ช่วยร่าง')
  return text
}

export function shotText(p,i,{before,after}=assess(p,i)) {
  const e=p.episodes[i]
  const camera=['ภาพกว้าง กล้องเคลื่อนช้า','ภาพกลางตามการเคลื่อนไหว','ภาพใกล้ เน้นปฏิกิริยาทางสายตา']
  const sections=beats(p,i)
  const angles=['เปิดพื้นที่รอบตัว','ตามสายตาไปยังจุดสนใจ','กล้องเลื่อนเข้าหามือ','กล้องอ้อมไหล่ช้า ๆ','เน้นสีหน้าเมื่อเห็นผล','ถอยกล้องออกช้า ๆ']
  const prefixes=sections.map((section,j)=>{
    const state=j===2?after:before
    const prop=j===2?e.receive:e.use
    return [p.style,p.hero,e.place,'พลังขั้น '+state.level,prop&&'ของในฉาก '+prop,camera[j],section].filter(Boolean).join(' · ')+' · '
  })
  const direction=k=>{
    const id=shotId(e,k)
    const action=shotDirection(e,k)||angles[id%angles.length]
    const role=p.cast?.[e.castIds?.[id]]
    if(!role)return action
    return ['ตัวละครร่วม '+role.name,role.face,role.hair,role.outfit,role.body,action].filter(Boolean).join(' · ')
  }
  return {
    prompt:({part},k)=>prefixes[part]+direction(k),
    invalid:shots=>prefixes.some(s=>s.trimStart().startsWith('@'))||
      shots.some(({part},k)=>prefixes[part].length+direction(k).length>1500)
  }
}

export function boardFor(p,i) {
  const e=p.episodes[i]
  const {shots}=episodePlan(e.seconds,e.cadence)
  const prompts=shots.map(shotText(p,i).prompt)
  const seed=p.seed+i*10000
  const shotSeeds=e.shotTiming?.ids.map(id=>shotSeed(seed,id))
  return {prompts,seed,seconds:e.seconds,cadence:e.cadence,...(shotSeeds?{shotSeeds}:{})}
}

export function validateProject(p) {
  const valid=(s,max)=>typeof s==='string'&&s.length<=max&&!s.includes('|')
  if(p?.version!==1||!Array.isArray(p.episodes)||p.episodes.length<1||p.episodes.length>500||
     !Number.isInteger(p.approved)||p.approved<0||p.approved>p.episodes.length||
     !Number.isInteger(p.seed)||p.seed<0||p.seed>999999999||
     !['title','hero','style','rules'].every(k=>valid(p[k],300))||
     typeof p.reference!=='string'||p.reference.length>900000||
     (p.reference&&!/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(p.reference)))throw Error('ข้อมูลซีรีส์ไม่ถูกต้อง')
  if(p.cast!==undefined&&(!Array.isArray(p.cast)||p.cast.length>6||
     p.cast.some(c=>!c||!valid(c.name,40)||!c.name.trim()||
       !['face','hair','outfit','body','relation','history'].every(key=>valid(c[key],100))||
       typeof c.photo!=='string'||c.photo.length>400000||
       (c.photo&&!/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/=]+$/.test(c.photo)))||
     new Set(p.cast.map(c=>c.name.trim())).size!==p.cast.length))throw Error('ตรวจชื่อและข้อมูลตัวละครร่วม')
  for(const ep of p.episodes){
    for(const m of [ep.draftWriter,ep.detailWriter]){
      if(m!==undefined&&(!m||!valid(m.name,512)||typeof m.digest!=='string'||!/^[a-f0-9]{64}$/.test(m.digest)))
        throw Error('ข้อมูลรุ่น Ollama ไม่ถูกต้อง')
    }
    if(ep.manuscript!==undefined&&(typeof ep.manuscript!=='string'||ep.manuscript.length>2400))throw Error('ตรวจความยาวต้นฉบับ')
    if(ep.requires!==undefined&&(!Array.isArray(ep.requires)||ep.requires.length>12||
      ep.requires.some(c=>!c||!valid(c.key,50)||!c.key.trim()||!valid(c.value,160)||!c.value.trim())||
      new Set(ep.requires.map(c=>c.key)).size!==ep.requires.length))throw Error('ตรวจเงื่อนไขก่อนเริ่มตอน')
    if(ep.memory!==undefined&&(!Array.isArray(ep.memory)||ep.memory.length>12||
      ep.memory.some(c=>!c||!valid(c.key,50)||!c.key.trim()||!valid(c.value,160))||
      new Set(ep.memory.map(c=>c.key)).size!==ep.memory.length))throw Error('ตรวจบันทึกข้ามตอน')
    if(ep.speech!==undefined&&(!ep.speech||typeof ep.speech!=='object'||Array.isArray(ep.speech)||
      Object.entries(ep.speech).some(([id,line])=>!/^(0|[1-9]\d*)$/.test(id)||!Number.isSafeInteger(+id)||
        !line||(line.delivery!==undefined&&!['neutral','calm','joy','sad','angry','tense'].includes(line.delivery))||!Number.isInteger(line.slot)||line.slot<0||line.slot>6||typeof line.zh!=='string'||
        typeof line.th!=='string'||line.zh.length>120||line.th.length>300)))throw Error('ตรวจบทพูดประจำช็อต')
    if(ep.castIds!==undefined&&(!ep.castIds||typeof ep.castIds!=='object'||Array.isArray(ep.castIds)||
       Object.entries(ep.castIds).some(([key,slot])=>!/^(0|[1-9]\d*)$/.test(key)||!Number.isSafeInteger(+key)||
         !Number.isInteger(slot)||slot<0||!p.cast?.[slot])))throw Error('ตรวจตัวละครประจำช็อต')
    if(!Number.isInteger(ep.seconds)||ep.seconds<5||ep.seconds>10800||![4,8,15].includes(ep.cadence))throw Error('เวลาตอนไม่ถูกต้อง')
    if(!ep.directions || typeof ep.directions!=='object'||Array.isArray(ep.directions))
      throw Error('รายละเอียดช็อตไม่ถูกต้อง')
    let ids
    if(ep.shotTiming!==undefined){
      const {ids:list,next,unmatched}=ep.shotTiming??{}
      if(!Array.isArray(list)||list.length!==episodePlan(ep.seconds,ep.cadence).shots.length||
         !Number.isSafeInteger(next)||next<1||next>Number.MAX_SAFE_INTEGER-3000||!Array.isArray(unmatched))
        throw Error('รหัสช็อตไม่ถูกต้อง')
      const validId=id=>Number.isSafeInteger(id)&&id>=0&&id<next
      ids=new Set(list)
      const detached=new Set(unmatched.map(entry=>entry?.id))
      if(ids.size!==list.length||list.some(id=>!validId(id))||detached.size!==unmatched.length||
         unmatched.some(entry=>!entry||!validId(entry.id)||ids.has(entry.id)||!valid(entry.direction,180)||
           !Number.isSafeInteger(entry.number)||entry.number<1||![null,0,1,2].includes(entry.part)||
           (entry.start!==null&&(!Number.isInteger(entry.start)||entry.start<0))))
        throw Error('รหัสช็อตไม่ถูกต้อง')
    }
    if(Object.entries(ep.directions).some(([key,v])=>!/^\d+$/.test(key)||
       (ids?!ids.has(Number(key))||key!==String(Number(key)):Number(key)>=3000)||!valid(v,180)))
      throw Error('รายละเอียดช็อตไม่ถูกต้อง')
    if(!['arc','place','event','use','receive','fact'].every(k=>valid(ep[k],300))||
       !Array.isArray(ep.shots)||ep.shots.length!==3||!ep.shots.every(s=>valid(s,300))||
       !Number.isInteger(ep.gain)||typeof ep.advance!=='boolean')throw Error('ข้อมูลตอนไม่ถูกต้อง')
  }
  if(p.approved&&assess(p,p.approved-1).errors.length)throw Error('ข้อมูลตอนที่อนุมัติขัดกัน')
  return p
}

function srtTime(frame){
  const t=Math.round(frame*1000/24)
  const pad=n=>String(Math.floor(n)).padStart(2,'0')
  return pad(t/3600000)+':'+pad((t/60000)%60)+':'+pad((t/1000)%60)+','+String(t%1000).padStart(3,'0')
}

// Editorial timing guide. Ends exactly at the trimmed output frame.
export function cueSheet(project,index){
  const e=project.episodes[index]
  const {shots,target}=episodePlan(e.seconds,e.cadence)
  const parts=beats(project,index)
  return shots.map(({start,frames,part},k)=>{
    const description=[parts[part],shotDirection(e,k)].filter(Boolean).join(' · ').replace(/\s+/g,' ')
    return [k+1,srtTime(start)+' --> '+srtTime(Math.min(target,start+frames)),description].join('\n')
  }).join('\n\n')+'\n'
}
