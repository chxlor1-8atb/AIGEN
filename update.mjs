import {createHash} from 'node:crypto'
import {createWriteStream} from 'node:fs'
import {readFile,rm,mkdir,readdir,statfs,rename} from 'node:fs/promises'
import {pipeline} from 'node:stream/promises'
import {spawn} from 'node:child_process'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('.',import.meta.url))
const stage=join(root,'runtime','updates')
const repo='chxlor1-8atb/AIGEN'
const prefix='v0.1.0-preview.'
const headers={'User-Agent':'AIGEN-Studio-Update',Accept:'application/vnd.github+json'}
let offered,ready,working=false
export let restarting=false
export async function installedBuild(){
  if(process.platform!=='win32'||!process.env.LOCALAPPDATA||process.argv.includes('--browser')||
     resolve(root).toLowerCase()!==join(process.env.LOCALAPPDATA,'Programs','AIGEN Studio').toLowerCase())return 0
  if(await readFile(join(root,'.aigen-setup'),'utf8').catch(()=>'')!=='AIGEN-Setup-v1')return 0
  const build=Number(await readFile(join(root,'runtime','build.txt'),'utf8').catch(()=>''))
  return Number.isSafeInteger(build)&&build>0?build:0
}
export async function cleanupUpdates(build){
  if(!build)return
  for(const name of await readdir(stage).catch(()=>[])){
    const match=/^setup-(\d+)\.exe$/.exec(name)
    if(match&&Number(match[1])<=build)await rm(join(stage,name),{force:true}).catch(()=>{})
  }
}
async function latest(current,signal){
  const r=await fetch('https://api.github.com/repos/'+repo+'/releases?per_page=100',{headers,signal,redirect:'error'})
  if(!r.ok)throw Error('ติดต่อ GitHub ไม่สำเร็จ ('+r.status+') ลองใหม่ภายหลัง')
  let next=current,release
  for(const entry of await r.json()){
    const match=/^v0\.1\.0-preview\.([1-9]\d{0,7})$/.exec(entry.tag_name)
    if(!entry.draft&&match&&Number(match[1])>next){next=Number(match[1]);release=entry}
  }
  if(!release)return
  const asset=release.assets.find(a=>a.name==='AIGEN-Setup.exe'&&a.state==='uploaded')
  // Some publishers can push a package but cannot upload release assets.
  // Accept only a fixed path at an exact commit, never a URL from release notes.
  if(!asset){
    const record=/^AIGEN-Setup-v1 ([0-9a-f]{40}) ([1-9][0-9]{0,8}) ([0-9a-f]{64})$/m.exec(release.body||'')
    if(!record||Number(record[2])>512*1024**2)throw Error('รุ่นใหม่ยังไม่มีข้อมูลยืนยันตัวติดตั้ง')
    return {next,size:Number(record[2]),digest:'sha256:'+record[3],
      url:'https://raw.githubusercontent.com/'+repo+'/'+record[1]+'/downloads/AIGEN-Setup.exe'}
  }
  if(!/^sha256:[a-f0-9]{64}$/.test(asset.digest)||!Number.isSafeInteger(asset.size)||
     asset.size<1||asset.size>512*1024**2)throw Error('รุ่นใหม่ยังไม่มีตัวติดตั้งพร้อม SHA-256 บน GitHub')
  return {next,size:asset.size,digest:asset.digest,url:'https://github.com/'+repo+'/releases/download/'+prefix+next+'/AIGEN-Setup.exe'}
}
async function download(asset,signal,report){
  await mkdir(stage,{recursive:true})
  const disk=await statfs(stage)
  if(disk.bavail*disk.bsize<asset.size+512*1024**2)throw Error('พื้นที่ไม่พอ กรุณาเหลือพื้นที่เพิ่มอีก 512 MiB หลังดาวน์โหลด')
  const file=join(stage,'setup-'+asset.next+'.exe')
  const part=file+'.part'
  const response=await fetch(asset.url,{signal})
  if(!response.ok||new URL(response.url).protocol!=='https:')throw Error('ดาวน์โหลดตัวติดตั้งไม่สำเร็จ')
  let bytes=0,percent=-1
  const hash=createHash('sha256')
  try{
    await rm(part,{force:true})
    await pipeline(response.body,async function*(chunks){
      for await(const chunk of chunks){
        bytes+=chunk.length
        if(bytes>asset.size)throw Error('ขนาดไฟล์เกินที่ประกาศ')
        hash.update(chunk)
        const value=Math.floor(100*bytes/asset.size)
        if(value!==percent)report({percent:percent=value})
        yield chunk
      }
    },createWriteStream(part,{flags:'wx',flush:true}),{signal})
    if(bytes!==asset.size||'sha256:'+hash.digest('hex')!==asset.digest)
      throw Error('ขนาดหรือ SHA-256 ไม่ตรง ยกเลิกการติดตั้งแล้ว')
    await rename(part,file)
    return file
  }finally{await rm(part,{force:true}).catch(()=>{})}
}
export async function updateRequest(req,res,build,canRestart){
  const report=data=>res.write(JSON.stringify(data)+'\n')
  if(req.method!=='POST'||req.headers.origin!=='http://127.0.0.1:3000'||
    req.headers['sec-fetch-site']!=='same-origin'||req.headers['x-aigen-update']!=='1'||!build||working||restarting){
    res.writeHead(409).end();return
  }
  working=true
  const controller=new AbortController()
  res.on('close',()=>controller.abort())
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(300000)])
  res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store'})
  try{
    if(req.url==='/api/update/check'){
      ready=offered=null
      offered=await latest(build,signal)
      report({current:build,next:offered?.next,size:offered?.size})
    }else if(req.url==='/api/update/download'&&offered&&String(offered.next)===req.headers['x-aigen-build']){
      ready=null
      const file=await download(offered,signal,report)
      ready={...offered,file}
      report({verified:ready.next})
    }else if(req.url==='/api/update/install'&&ready&&String(ready.next)===req.headers['x-aigen-build']){
      const hash=createHash('sha256')
      const {createReadStream}=await import('node:fs')
      for await(const chunk of createReadStream(ready.file,{signal}))hash.update(chunk)
      if('sha256:'+hash.digest('hex')!==ready.digest)throw Error('ไฟล์เปลี่ยนไป กรุณาตรวจรุ่นใหม่')
      if(!canRestart())return report({waiting:true})
      signal.throwIfAborted()
      restarting=true
      await new Promise((resolve,reject)=>{
        const child=spawn(ready.file,['/AIGENUPDATE'],{detached:true,stdio:'ignore',cwd:stage})
        child.once('error',reject)
        child.once('spawn',()=>{child.unref();resolve()})
      })
      report({restart:true})
    }else throw Error('กรุณาตรวจรุ่นใหม่อีกครั้ง')
  }catch(err){
    restarting=false
    report({error:/[ก-๙]/.test(err.message)?err.message:'อัปเดตไม่สำเร็จ ตรวจอินเทอร์เน็ต สิทธิ์ และพื้นที่ว่าง'})
  }finally{working=false;res.end()}
}
