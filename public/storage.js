// Keep the image out of the per-keystroke update and commit related records together.
// Revision checks prevent an older tab from splicing its episode into a new import.
export async function openSeries(){
  const db=await new Promise((resolve,reject)=>{
    const open=indexedDB.open('aigen.series',1)
    open.onupgradeneeded=()=>open.result.createObjectStore('records')
    open.onsuccess=()=>resolve(open.result)
    open.onerror=()=>reject(open.error)
  })
  db.onversionchange=()=>db.close()
  const tx=db.transaction('records')
  const store=tx.objectStore('records')
  const head=store.get('header'),picture=store.get('picture'),rows=store.getAll(IDBKeyRange.bound(0,499))
  // Numeric episode keys sort before the string metadata keys.
  await complete(tx)
  let project=null,revision=null
  if(head.result){
    const {versionId,count,...fields}=head.result
    const episodes=rows.result
    if(!versionId||episodes.length!==count||typeof picture.result!=='string')throw Error('Invalid stored project')
    project={...fields,reference:picture.result,episodes}
    revision=versionId
  }
  return {project,save(value,index){
    const {episodes,reference,...fields}=value
    const full=index===undefined||!revision
    const previous=revision
    const versionId=crypto.randomUUID()
    // Snapshot only what changed, before returning control to the editor.
    const changes=structuredClone(full?episodes:[episodes[index]])
    const count=episodes.length
    const tx=db.transaction('records','readwrite')
    const store=tx.objectStore('records')
    const current=store.get('header')
    current.onsuccess=()=>{
      if((current.result?.versionId??null)!==previous){tx.abort();return}
      if(full){store.clear();store.put(reference,'picture')}
      store.put({...fields,count,versionId},'header')
      changes.forEach((ep,i)=>store.put(ep,full?i:index))
    }
    revision=versionId
    return complete(tx)
  }}
}

function complete(tx){
  return new Promise((resolve,reject)=>{
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error||Error('Stale series'))
  })
}
