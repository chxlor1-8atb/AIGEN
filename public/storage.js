// Version 2 keeps only the small story records in memory. This sentinel is
// deliberately distinct from an episode whose directions have been cleared.
const unloaded=Object.freeze({})
const unpack=data=>Object.hasOwn(data,'directions')?data:{directions:data}
const range=()=>IDBKeyRange.bound(0,499)
const stale=()=>Error('ข้อมูลเปลี่ยนในอีกแท็บ กรุณาสำรองงานแล้วโหลดหน้าใหม่')

function complete(tx){
  return new Promise((resolve,reject)=>{
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error||stale())
  })
}

function upgrade(open){
  const db=open.result
  const details=db.createObjectStore('directions')
  if(!db.objectStoreNames.contains('records')){
    db.createObjectStore('records')
    return
  }
  // Upgrade v1 atomically, reading one episode at a time. A failed upgrade
  // leaves the original store intact.
  const rows=open.transaction.objectStore('records').openCursor(range())
  rows.onsuccess=()=>{
    const row=rows.result
    if(!row)return
    const {directions,...episode}=row.value
    if(!directions || typeof directions!=='object' || Array.isArray(directions)){
      open.transaction.abort()
      return
    }
    details.put(directions,row.key)
    row.update(episode)
    row.continue()
  }
}

export async function openSeries(){
  const db=await new Promise((resolve,reject)=>{
    const open=indexedDB.open('aigen.series',2)
    open.onupgradeneeded=()=>upgrade(open)
    open.onsuccess=()=>resolve(open.result)
    open.onerror=()=>reject(open.error)
  })
  db.onversionchange=()=>db.close()
  const stores=['records','directions']
  const tx=db.transaction(stores)
  const store=tx.objectStore('records')
  const portraits=store.get('portraits')
  const head=store.get('header'),picture=store.get('picture'),rows=store.getAll(range())
  const previous=store.getKey('previousSeries')
  const keys=tx.objectStore('directions').getAllKeys(),rowKeys=store.getAllKeys(range())
  await complete(tx)
  let project=null,revision=null
  if(head.result){
    const {versionId,count,...fields}=head.result
    if(!versionId||rows.result.length!==count||keys.result.length!==count||
        keys.result.some((key,i)=>key!==i||rowKeys.result[i]!==i)||typeof picture.result!=='string')throw Error('Invalid stored project')
    const episodes=rows.result.map(e=>({...e,directions:unloaded}))
    project={...fields,reference:picture.result,episodes}
    project.cast?.forEach((c,i)=>{c.photo=portraits.result?.[i]||c.photo||''})
    revision=versionId
  }
  // Queue writes even across an episode switch. Never publish the next
  // revision before the transaction is durable in IndexedDB.
  let pending=Promise.resolve(),retryAll=false,retryReplace=false
  function guard(tx){
    const current=tx.objectStore('records').get('header')
    current.onsuccess=()=>{
      if((current.result?.versionId??null)!==revision)tx.abort()
    }
  }
  const saved=new WeakSet()
  const edits=new WeakMap()
  function save(value,index,replace=false,backup){
    const {episodes,reference,...fields}=value
    const photos=fields.cast?.map(c=>c.photo)||[]
    if(fields.cast)fields.cast=fields.cast.map(({photo,...info})=>info)
    const versionId=crypto.randomUUID(),count=episodes.length
    const full=replace||!revision||retryReplace
    const all=full||index===undefined||retryAll
    const changed=all?episodes.slice():[episodes[index]]
    const rows=changed.map(({directions,shotTiming,speech,...ep},offset)=>{
      const i=all?offset:index
      if(directions===unloaded && (full||!all))throw Error('Missing shot data')
      return {i,ep:structuredClone(ep),directions:directions===unloaded?null:structuredClone(shotTiming||speech?{directions,shotTiming,speech}:directions)}
    })
    for(const ep of changed){saved.delete(ep);edits.set(ep,versionId)}
    const write=async()=>{
      // A quota failure must never let a queued single-episode write attach
      // the new header to an older or partly imported project.
      if((retryAll&&!all)||(retryReplace&&!full))throw Error('Full save required')
      const tx=db.transaction(stores,'readwrite')
      guard(tx)
      const main=tx.objectStore('records'),shots=tx.objectStore('directions')
      if(full){main.clear();shots.clear()}
      // Commit the previous JSON and the new series together. The original
      // remains accessible even if a browser blocks the automatic download.
      if(backup)main.put(backup,'previousSeries')
      if(all){main.put(reference,'picture');main.put(photos,'portraits')}
      main.put({...fields,count,versionId},'header')
      for(const row of rows){
        main.put(row.ep,row.i)
        if(row.directions)shots.put(row.directions,row.i)
      }
      await complete(tx)
      revision=versionId
      retryAll=retryReplace=false
    }
    const result=pending.then(write)
    pending=result.catch(()=>{if(!backup){retryAll=true;retryReplace||=full}})
    return result.then(()=>{
      for(const ep of changed)if(edits.get(ep)===versionId)saved.add(ep)
    })
  }

  return {
    project,save,
    hasPrevious:previous.result!==undefined,
    async previous(){
      await pending
      const tx=db.transaction('records')
      const value=tx.objectStore('records').get('previousSeries')
      await complete(tx)
      if(!value.result)throw Error('ไม่มีข้อมูลสำรองของเรื่องก่อนหน้า')
      return value.result
    },
    hasDetails:ep=>ep.directions!==unloaded,
    dirty(ep){saved.delete(ep);edits.delete(ep)},
    release(ep){
      if(saved.has(ep)){
        ep.directions=unloaded
        delete ep.shotTiming
        delete ep.speech
      }
    },
    async load(ep,i){
      if(ep.directions!==unloaded)return
      await pending
      const tx=db.transaction(stores)
      guard(tx)
      const data=tx.objectStore('directions').get(i)
      await complete(tx)
      if(!data.result)throw Error('อ่านรายละเอียดของตอนไม่ได้')
      Object.assign(ep,unpack(data.result))
      saved.add(ep)
    },
    // Read unloaded rows only for the backup. Avoid a second, project-sized
    // JSON string or replacing the currently edited draft with an older copy.
    async backup({episodes,...fields}){
      await pending
      const parts=[JSON.stringify(fields).slice(0,-1),',"episodes":[']
      const add=(i,directions)=>{
        const ep=episodes[i]
        if(ep.directions===unloaded&&!directions)throw Error('Missing episode')
        const record=ep.directions===unloaded?{...ep,...unpack(directions)}:ep
        parts.push(new Blob([i?',':'',JSON.stringify(record)]))
      }
      if(episodes.every(e=>e.directions!==unloaded)){
        episodes.forEach((_,i)=>add(i))
      }else{
        const tx=db.transaction(stores)
        guard(tx)
        const details=tx.objectStore('directions')
        // Keep one read pending. In-memory edits always win over stored rows.
        let next=0
        const readNext=()=>{
          while(next<episodes.length&&episodes[next].directions!==unloaded)add(next++)
          if(next===episodes.length)return
          const i=next++
          const request=details.get(i)
          request.onsuccess=()=>{
            try{add(i,request.result);readNext()}
            catch{tx.abort()}
          }
        }
        const done=complete(tx)
        readNext()
        await done
      }
      parts.push(']}')
      return new Blob(parts,{type:'application/json'})
    }
  }
}
