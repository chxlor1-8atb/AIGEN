// Run only from Windows Setup. Pin both artifacts from sfumato-ai/tela.
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {createHash} from 'node:crypto'
import {createWriteStream} from 'node:fs'
import {mkdir,mkdtemp,stat,rename,rm} from 'node:fs/promises'
import {pipeline} from 'node:stream/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const run=promisify(execFile)
const system=join(process.env.SystemRoot,'System32')
const root=fileURLToPath(new URL('./runtime/',import.meta.url))
const builds={
  cu128:[605096708,'d80e745293950080f81729f4c6e7c6f33046633016e08e7a13fc7e7b428cfce2'],
  cu134:[480180803,'7b345092fd3275c417b1a3fb90b2b7b94cc9ca97d015395399b573aedf60bc0a']
}
async function install(){
  const target=join(root,'tela-0.5.23')
  if(await stat(join(target,'bin','tela.exe')).then(s=>s.size>0).catch(()=>false))return
  const driver=await run(join(system,'nvidia-smi.exe'),['--query-gpu=driver_version','--format=csv,noheader'],
    {windowsHide:true,timeout:8000}).then(({stdout})=>parseInt(stdout,10)).catch(()=>0)
  const variant=driver>=580?'cu134':'cu128'
  const [size,digest]=builds[variant]
  const tmp=await mkdtemp(join(root,'download-'))
  try{
    const zip=join(tmp,'tela.zip')
    const out=join(tmp,'unpacked')
    const url='https://github.com/sfumato-ai/tela/releases/download/v0.5.23/tela-windows-x86_64-'+variant+'.zip'
    const response=await fetch(url,{signal:AbortSignal.timeout(3600000)})
    if(!response.ok)throw Error('HTTP '+response.status)
    const hash=createHash('sha256')
    let bytes=0,percent=-1
    await pipeline(response.body,async function* (source){
      for await(const chunk of source){
        bytes+=chunk.length
        if(bytes>size)throw Error('Unexpected size')
        hash.update(chunk)
        const next=Math.floor(bytes*20/size)*5
        if(next!==percent){percent=next;console.log('tela.zip '+next+'%')}
        yield chunk
      }
    },createWriteStream(zip,{flags:'wx'}))
    if(bytes!==size||hash.digest('hex')!==digest)throw Error('Invalid SHA256')
    await mkdir(out)
    await run(join(system,'WindowsPowerShell','v1.0','powershell.exe'),
      ['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; Expand-Archive -LiteralPath $env:AIGEN_ARCHIVE -DestinationPath $env:AIGEN_DEST"],
      {windowsHide:true,timeout:900000,env:{...process.env,AIGEN_ARCHIVE:zip,AIGEN_DEST:out}})
    const exe=await stat(join(out,'bin','tela.exe'))
    if(!exe.isFile()||!exe.size)throw Error('Missing Tela')
    await rename(out,target)
  }finally{
    await rm(tmp,{recursive:true,force:true})
  }
}
install().catch(err=>{console.error(err.message);process.exitCode=1})
