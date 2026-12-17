// Fixed-size digests permit bounded-memory offline checks and HTTP range repairs.
import {createHash,randomUUID} from 'node:crypto'
import {lstat,open,readFile,rename,rm,writeFile,statfs} from 'node:fs/promises'
import {join} from 'node:path'

const block=16*1024*1024
const sha=()=>createHash('sha256')
const suffix='.aigen.json'
export function blockIndex(){
  let hash=sha(),used=0
  const chunks=[]
  return {
    add(data){
      while(data.length){
        const n=Math.min(block-used,data.length)
        hash.update(data.subarray(0,n))
        data=data.subarray(n)
        used+=n
        if(used===block){chunks.push(hash.digest('hex'));hash=sha();used=0}
      }
    },
    async save({dest,url,digest,size}){
      if(used)chunks.push(hash.digest('hex'))
      const file=dest+suffix,tmp=file+'.'+randomUUID()
      await writeFile(tmp,JSON.stringify({url,digest,size,block,chunks}),{flag:'wx'})
      await rename(tmp,file)
    }
  }
}
async function inspect(dest,repo,dir,name,signal,report){
  const file=dest+suffix
  const meta=await lstat(file).catch(e=>{if(e.code!=='ENOENT')throw e})
  if(!meta)return
  if(!meta.isFile()||meta.size>512*1024)throw Error('ข้อมูลตรวจไฟล์ผิดปกติ · '+name)
  const {url,digest,size,chunks,block:unit}=JSON.parse(await readFile(file,'utf8'))
  const prefix='https://huggingface.co/'+repo+'/resolve/'
  const path=repo.startsWith('ostris/')?name:(repo.startsWith('Comfy-Org/Wan_')?'split_files/':'')+dir+'/'+name
  if(typeof url!=='string'||!url.startsWith(prefix)||!url.endsWith('/'+path)||
     !/^[a-f0-9]{40}$/.test(url.slice(prefix.length,-path.length-1))||
     !Number.isSafeInteger(size)||size<1||size>60e9||unit!==block||
     !Array.isArray(chunks)||chunks.length!==Math.ceil(size/block)||
     ![digest,...chunks].every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)))
    throw Error('ข้อมูลเวอร์ชันไม่ถูกต้อง · '+name)
  const original=await lstat(dest).catch(e=>{if(e.code!=='ENOENT')throw e})
  if(original&&(!original.isFile()||original.nlink!==1))throw Error('ตรวจชนิดไฟล์ · '+name)
  const bad=[],hash=sha()
  let offset=0,last=0
  if(original){
    const src=await open(dest,'r')
    try{
      const buf=Buffer.allocUnsafe(block)
      for(;offset<size;offset+=block){
        signal.throwIfAborted()
        const n=Math.min(block,size-offset)
        if(offset+n>original.size){bad.push(offset);continue}
        const {bytesRead}=await src.read(buf,0,n,offset)
        if(bytesRead!==n)throw Error('อ่านไฟล์ไม่ครบ · '+name)
        const part=buf.subarray(0,n)
        hash.update(part)
        if(sha().update(part).digest('hex')!==chunks[offset/block])bad.push(offset)
        if(Date.now()-last>500){report({label:'ตรวจ '+name,bytes:offset+n,size});last=Date.now()}
      }
    }finally{await src.close()}
  }else for(;offset<size;offset+=block)bad.push(offset)
  if(!bad.length&&original?.size===size){
    if(hash.digest('hex')!==digest)throw Error('ตรวจข้อมูล SHA-256 · '+name)
    return {name,revision:url.slice(prefix.length,prefix.length+10)}
  }
  return {name,dest,url,digest,size,bad,original}
}
async function restore({name,dest,url,digest,size,bad,original},signal,report){
  const temp=dest+'.'+randomUUID()+'.repair'
  const hash=sha()
  try{
    const out=await open(temp,'wx')
    try{
      const src=original?await open(dest,'r'):null
      try{
        const broken=new Set(bad)
        const data=Buffer.allocUnsafe(block)
        for(let i=0;i<size;i+=block){
          signal.throwIfAborted()
          const n=Math.min(block,size-i)
          if(broken.has(i)){
            const res=await fetch(url,{headers:{Range:'bytes='+i+'-'+(i+n-1)},signal:AbortSignal.any([signal,AbortSignal.timeout(300000)])})
            if(res.status!==206||res.headers.get('content-range')!=='bytes '+i+'-'+(i+n-1)+'/'+size){
              await res.body?.cancel()
              throw Error('ต้นทางไม่รองรับการซ่อมช่วงนี้ · '+name)
            }
            let pos=0
            for await(const chunk of res.body){
              if(pos+chunk.length>n)throw Error('ข้อมูลเกินช่วง')
              data.set(chunk,pos)
              pos+=chunk.length
            }
            if(pos!==n)throw Error('ข้อมูลไม่ครบช่วง')
          }else if((await src.read(data,0,n,i)).bytesRead!==n)throw Error('ไฟล์เปลี่ยนระหว่างซ่อม')
          hash.update(data.subarray(0,n))
          if((await out.write(data,0,n,i)).bytesWritten!==n)throw Error('เขียนไฟล์ซ่อมไม่ครบ')
          report({label:'ซ่อม '+name,bytes:i+n,size})
        }
        await out.sync()
      }finally{await src?.close()}
    }finally{await out.close()}
    if(hash.digest('hex')!==digest)throw Error('SHA-256 ไม่ตรง เก็บต้นฉบับไว้ · '+name)
    const now=await lstat(dest).catch(e=>{if(e.code!=='ENOENT')throw e})
    if(now?.ino!==original?.ino||now?.mtimeMs!==original?.mtimeMs||now?.size!==original?.size)
      throw Error('ไฟล์เปลี่ยนระหว่างซ่อม · '+name)
    signal.throwIfAborted()
    await rename(temp,dest)
  }finally{await rm(temp,{force:true})}
}
export async function maintain(root,items,limit,signal,report,confirmation){
  const found=[],repairs=[]
  for(const [repo,dir,name] of items){
    const result=await inspect(join(root,dir,name),repo,dir,name,signal,report)
    if(result?.bad)repairs.push(result)
    else if(result)found.push(result.name+' · '+result.revision)
  }
  if(!repairs.length)return report({verified:found})
  const disk=await statfs(root),free=disk.bsize*disk.bavail
  let total=0,needed=0,growth=0
  for(const f of repairs){
    total+=f.bad.reduce((sum,i)=>sum+Math.min(block,f.size-i),0)
    needed=Math.max(needed,growth+f.size)
    growth+=Math.max(0,f.size-(f.original?.size||0))
  }
  const space=free>=needed+1024**3
  const ticket=sha().update(JSON.stringify(repairs.map(({dest,digest,bad,original})=>[dest,digest,bad,original?.size,original?.mtimeMs,original?.ino]))).digest('hex')
  if(limit!==total||!space||ticket!==confirmation)return report({ticket,plan:repairs.map(f=>'ซ่อม '+f.name),total,free,space,needed})
  for(const f of repairs)await restore(f,signal,report)
  report({verified:[...found,...repairs.map(f=>f.name+' · ซ่อมแล้ว')]})
}
