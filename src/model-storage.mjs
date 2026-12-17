import {createHash} from 'node:crypto'
import {opendir,lstat,open} from 'node:fs/promises'
import {homedir} from 'node:os'
import {join,resolve,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'

const app=fileURLToPath(new URL('..',import.meta.url))
const roots=()=>[
  process.env.TELA_MODELS||join(homedir(),'.tela','models'),
  process.env.COMFYUI_MODELS||join(homedir(),'ComfyUI','models'),
  ...['models','runtime/assets','runtime/image/model','runtime/voice/model','runtime/sync/LatentSync/checkpoints'].map(p=>join(app,p))
]
const stamp=s=>[s.dev,s.ino,s.size,s.ctimeNs,s.mtimeNs].join('/')
export async function inspectStorage(signal,report){
  const seen=new Set(),sizes=new Map(),groups=[]
  let skipped=0,count=0,total=0,bytes=0,last=0
  async function walk(dir,depth=0){
    signal.throwIfAborted()
    if(depth>32){skipped++;return}
    try{
      const info=await lstat(dir,{bigint:true})
      if(!info.isDirectory()){skipped++;return}
      for await(const entry of await opendir(dir)){
        signal.throwIfAborted()
        const path=join(dir,entry.name)
        if(entry.isDirectory()&&!entry.name.startsWith('.'))await walk(path,depth+1)
        if(!entry.isFile()||!/[.](gguf|safetensors|onnx|ckpt|pt|pth|bin)$/i.test(path))continue
        const stat=await lstat(path,{bigint:true}).catch(()=>null)
        if(!stat?.isFile()||!stat.ino){skipped++;continue}
        const size=Number(stat.size)
        if(size<1048576)continue
        const id=stat.dev+'/'+stat.ino
        if(seen.has(id))continue
        seen.add(id)
        if(!sizes.has(size))sizes.set(size,[])
        sizes.get(size).push({path,stamp:stamp(stat),shared:stat.nlink>1n})
        count++
      }
    }catch(e){
      signal.throwIfAborted()
      if(depth||e.code!=='ENOENT')skipped++
    }
  }
  for(const root of new Set(roots().filter(isAbsolute).map(p=>resolve(p))))await walk(root)
  for(const [size,files] of sizes)if(files.length>1)total+=files.length*size
  const buffer=Buffer.allocUnsafe(1024*1024)
  for(const [size,files] of sizes){
    if(files.length<2)continue
    const hashes=new Map()
    for(const file of files){
      signal.throwIfAborted()
      let handle
      try{
        handle=await open(file.path,'r')
        if(stamp(await handle.stat({bigint:true}))!==file.stamp){skipped++;continue}
        const hash=createHash('sha256')
        let remaining=size
        while(remaining){
          signal.throwIfAborted()
          const {bytesRead}=await handle.read(buffer,0,Math.min(buffer.length,remaining),null)
          if(!bytesRead)break
          hash.update(buffer.subarray(0,bytesRead))
          remaining-=bytesRead
          bytes+=bytesRead
          if(Date.now()-last>400){
            report({label:'ตรวจไฟล์ขนาดตรงกัน',bytes,size:total})
            last=Date.now()
          }
        }
        if(remaining||stamp(await handle.stat({bigint:true}))!==file.stamp){skipped++;continue}
        const key=hash.digest('hex')
        if(!hashes.has(key))hashes.set(key,[])
        hashes.get(key).push(file)
      }catch{signal.throwIfAborted();skipped++}
      finally{await handle?.close()}
    }
    for(const [digest,files] of hashes){
      if(files.length<2)continue
      const valid=[]
      for(const f of files){
        signal.throwIfAborted()
        const end=await lstat(f.path,{bigint:true}).catch(()=>null)
        if(end&&stamp(end)===f.stamp)valid.push({path:f.path,shared:f.shared})
        else skipped++
      }
      if(valid.length>1)groups.push({digest,size,files:valid,
        potential:size*Math.min(valid.length-1,valid.filter(f=>!f.shared).length)})
    }
  }
  report({storage:{groups,count,skipped,bytes}})
}
