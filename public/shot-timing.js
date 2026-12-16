import {episodePlan} from './plan.js'

export const shotId=(episode,index)=>episode.shotTiming?episode.shotTiming.ids[index]:index
export const shotDirection=(episode,index)=>episode.directions[shotId(episode,index)]
export function setShotDirection(episode,index,value){
  const id=shotId(episode,index)
  if(value)episode.directions[id]=value
  else delete episode.directions[id]
}

// Compare intervals within each story beat, so shortening or lengthening the
// episode never moves a direction from one beat into another.
function beatIntervals(schedule,part){
  const shots=schedule.shots.map((shot,index)=>({...shot,index})).filter(shot=>shot.part===part)
  const first=shots[0].start
  const last=shots.at(-1)
  const duration=Math.min(last.start+last.frames,schedule.target)-first
  return shots.map(({index,start,frames})=>({
    index,start:(start-first)/duration,end:(Math.min(start+frames,schedule.target)-first)/duration
  }))
}

export function previewTiming(episode,seconds,cadence){
  const old=episodePlan(episode.seconds,episode.cadence)
  const plan=episodePlan(seconds,cadence)
  if(seconds===episode.seconds&&cadence===episode.cadence)return null
  const ids=Array(plan.shots.length).fill(null)
  const matched=new Set()
  const moves=[]
  const directions={}
  const unmatched=[...(episode.shotTiming?.unmatched??[])]
  let next=episode.shotTiming?.next??Math.max(old.shots.length,...Object.keys(episode.directions).map(key=>Number(key)+1))

  function match(from,to){
    const id=shotId(episode,from)
    const direction=shotDirection(episode,from)
    ids[to]=id
    matched.add(from)
    if(hasShotData(episode,from)){
      if(direction?.trim())directions[id]=direction
      if(from!==to||old.shots[from].start!==plan.shots[to].start)moves.push({from,to,direction:direction||'ตัวละครหรือเสียง'})
    }
  }

  // Preserve the first and last images on their respective story boundaries.
  match(0,0)
  match(old.shots.length-1,plan.shots.length-1)
  for(let part=0;part<3;part++){
    const before=beatIntervals(old,part),after=beatIntervals(plan,part)
    const candidates=[]
    let i=0,j=0
    while(i<before.length&&j<after.length){
      const a=before[i],b=after[j]
      const overlap=Math.min(a.end,b.end)-Math.max(a.start,b.start)
      if(overlap>1e-9)candidates.push({
        from:a.index,to:b.index,authored:Number(!!episode.speech?.[shotId(episode,a.index)]||!!shotDirection(episode,a.index)?.trim()||episode.castIds?.[shotId(episode,a.index)]!=null),
        distance:Math.abs(a.start+a.end-b.start-b.end),overlap
      })
      if(a.end<=b.end)i++
      if(b.end<=a.end)j++
    }
    candidates.sort((a,b)=>b.authored-a.authored||a.distance-b.distance||b.overlap-a.overlap||a.from-b.from||a.to-b.to)
    for(const {from,to} of candidates)if(!matched.has(from)&&ids[to]===null)match(from,to)
  }

  const detached=[]
  const listed=new Set(unmatched.map(entry=>entry.id))
  const positions=new Map(episode.shotTiming?.ids.map((id,i)=>[id,i]))
  for(const id of authoredIds(episode)){
    const direction=episode.directions[id]||''
    const index=episode.shotTiming?positions.get(id)??-1:id
    if(matched.has(index)||listed.has(id))continue
    const shot=old.shots[index]
    detached.push({id,direction,number:index>=0?index+1:id+1,part:shot?.part??null,start:shot?.start??null})
    next=Math.max(next,id+1)
  }
  for(let i=0;i<ids.length;i++)if(ids[i]===null)ids[i]=next++
  return {beforeCount:old.shots.length,afterCount:plan.shots.length,moves,detached,
    changes:{seconds,cadence,directions,shotTiming:{ids,next,unmatched:[...unmatched,...detached]}}}
}

export function shotSeed(base,id){
  // Preserve existing seeds for legacy shots. New IDs use the upper range.
  return id<3000?base+id:1100000000+(id%900000000+base*8191)%900000000
}

// Move references, never duplicate the direction, voice, or portrait data.
export function moveShot(episode,count,from,to){
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<0||from>=count||to>=count||from===to)return
  if(!episode.shotTiming){
    const ids=Array.from({length:count},(_,i)=>i)
    const unmatched=[]
    let next=count
    for(const id of authoredIds(episode)){
      if(id<count)continue
      const direction=episode.directions[id]||''
      unmatched.push({id,number:id+1,part:null,start:null,direction})
      delete episode.directions[id]
      next=Math.max(next,id+1)
    }
    episode.shotTiming={ids,next,unmatched}
  }
  const ids=episode.shotTiming.ids
  ids.splice(to,0,ids.splice(from,1)[0])
}

function authoredIds(episode){
  return new Set([episode.directions,episode.speech,episode.castIds].flatMap(map=>Object.keys(map||{}).map(Number)))
}

export function hasShotData(episode,index){
  const id=shotId(episode,index)
  return !!episode.directions[id]?.trim()||episode.castIds?.[id]!=null||!!episode.speech?.[id]
}
