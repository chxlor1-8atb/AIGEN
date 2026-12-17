import {createHash,randomUUID} from 'node:crypto'
import {link,mkdtemp,rm,stat,statfs} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createReadStream} from 'node:fs'
import {pipeline} from 'node:stream/promises'

const MiB=1024**2
const remove=dir=>rm(dir,{recursive:true,force:true,maxRetries:3})
  .catch(err=>console.error('Temporary episode cleanup failed',err.code))

// Only a user-requested re-export may bypass Tela. No paths, keys or content
// from another tab are discoverable via the status API.
function fingerprint({image,plan,format,board}){
  const {seed,shotSeeds,schedule,prompts,picture}=board
  const hash=createHash('sha256').update(JSON.stringify([
    plan.width,plan.height,plan.span,plan.overlap,format,seed,schedule.seconds,
    schedule.cadence,schedule.shots.map(s=>s.frames),prompts,picture.audio,...(shotSeeds?[shotSeeds]:[])
  ]))
  if(image)hash.update(image)
  return hash.digest('hex')
}

// Only one raw episode per local server. Hard links do not duplicate the media.
// Hold a separate link while encoding so expiry cannot break an in-flight job.
export function sourceCache({maxMiB=1024,ttl=15*60*1000}={}){
  let last
  async function drop(id){
    if(!last||last.id!==id)return
    const old=last
    last=undefined
    clearTimeout(old.timer)
    await remove(old.dir)
  }
  return {
    drop,
    clear:()=>drop(last?.id),
    async retain(raw,options){
      const size=(await stat(raw)).size
      if(!size||!Number.isFinite(maxMiB)||size>maxMiB*MiB)return
      const {bavail,bsize}=await statfs(tmpdir())
      if(bavail*bsize<Math.max(512*MiB,size))return
      const dir=await mkdtemp(join(tmpdir(),'aigen-source-'))
      const path=join(dir,'original.mp4')
      try{
        await link(raw,path)
        const id=randomUUID(),key=fingerprint(options)
        if(last)await drop(last.id)
        const timer=setTimeout(()=>void drop(id),ttl)
        timer.unref()
        last={dir,path,id,key,timer,expires:Date.now()+ttl}
        return {id,expires:last.expires,size}
      }catch(err){await remove(dir);throw err}
    },
    async attach(id,options,dir){
      if(!last||last.id!==id||Date.now()>=last.expires||last.key!==fingerprint(options))return false
      await link(last.path,join(dir,'video.mp4'))
      return true
    }
  }
}

export function rangeFor(header,size){
  if(header===undefined)return {start:0,end:size-1}
  const m=/^bytes=(\d*)-(\d*)$/i.exec(header)
  if(!m||(!m[1]&&!m[2]))return null
  const start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]))
  const end=m[1]&&m[2]?Math.min(size-1,Number(m[2])):size-1
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end)return null
  return {start,end}
}

// Keep the last two finished episodes for seeking and direct downloads.
// The timer is paused while a read is in flight.
export function episodeFiles(ttl=30*60*1000){
  const files=new Map()
  function discard(path){
    const item=files.get(path)
    if(!item)return
    files.delete(path)
    clearTimeout(item.timer)
    if(!item.readers)void remove(item.dir)
  }
  function expire(path,item){
    item.timer=setTimeout(()=>discard(path),ttl)
    item.timer.unref()
  }
  return {
    clear(){for(const path of files.keys())discard(path)},
    add(dir,size){
      while(files.size>=2)discard(files.keys().next().value)
      const path='/api/video/'+randomUUID()
      const item={dir,size,readers:0}
      files.set(path,item)
      expire(path,item)
      return path
    },
    async serve(req,res){
      const path=req.url,item=files.get(path)
      if(!item)return false
      if(req.method==='DELETE'){
        discard(path)
        res.writeHead(204).end()
        return true
      }
      if(!['GET','HEAD'].includes(req.method))return false
      const {size,dir}=item
      const range=rangeFor(req.headers.range,size)
      if(!range){
        res.writeHead(416,{'Content-Range':'bytes */'+size}).end()
        return true
      }
      const {start,end}=range
      const headers={'Content-Type':'video/mp4','Content-Length':end-start+1,
        'Accept-Ranges':'bytes','Cache-Control':'private, no-store'}
      if(req.headers.range)headers['Content-Range']='bytes '+start+'-'+end+'/'+size
      res.writeHead(req.headers.range?206:200,headers)
      if(req.method==='HEAD'){res.end();return true}
      clearTimeout(item.timer)
      item.readers++
      try{await pipeline(createReadStream(join(dir,'video.mp4'),{start,end}),res)}
      catch{res.destroy()}
      finally{
        if(!--item.readers){
          if(files.has(path))expire(path,item)
          else await remove(dir)
        }
      }
      return true
    }
  }
}
