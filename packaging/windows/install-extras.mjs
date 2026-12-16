import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createWriteStream,existsSync} from 'node:fs'
import {mkdir,mkdtemp,statfs,rename,rm} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {pipeline} from 'node:stream/promises'

const root=fileURLToPath(new URL('./runtime/',import.meta.url))
const run=promisify(execFile)
const exec=(exe,args,cwd)=>run(exe,args,{cwd,windowsHide:true,timeout:1800000,maxBuffer:16*1024*1024})
const git='https://github.com/'
const vfi='1dc610da0a3785753c8746eea1ffda77db1b2665'
const assets={
  '7zr.exe':[git+'ip7z/7zip/releases/download/26.06/7zr.exe',600064,'e80db2dad715a6c5adabe292d31ed54e11f4e9b99ca349827b50573b175891bc'],
  'ffmpeg.zip':[git+'GyanD/codexffmpeg/releases/download/9.1/ffmpeg-9.1-essentials_build.zip',119467219,'b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd'],
  'comfy.7z':[git+'Comfy-Org/ComfyUI/releases/download/v0.49.0/ComfyUI_windows_portable_nvidia.7z',2061674932,'e9b0c0ca2cb171082f814489e106e377aaa20034aa3a9acb3ffd32667e95405d'],
  'vfi.zip':['https://codeload.github.com/Fannovel16/ComfyUI-Frame-Interpolation/zip/'+vfi,16856416,'78ae1561848f395435ed07c6616a71813967317f1e4bd51bf28221e24030d7bc'],
  'rife49.pth':[git+'Fannovel16/ComfyUI-Frame-Interpolation/releases/download/models/rife49.pth',21345274,'e55fd00f3cc184e3c65961f4bb827a9da022e78eed36b055242c0ac30000d533']
}
async function get(tmp,name){
  const [url,size,digest]=assets[name]
  const response=await fetch(url,{signal:AbortSignal.timeout(7200000)})
  if(!response.ok)throw Error(name+' HTTP '+response.status)
  const hash=createHash('sha256')
  let bytes=0,percent=-1
  const file=join(tmp,name)
  await pipeline(response.body,async function*(stream){
    for await(const chunk of stream){
      bytes+=chunk.length
      if(bytes>size)throw Error(name+' size')
      hash.update(chunk)
      const next=Math.floor(bytes*20/size)*5
      if(next!==percent){percent=next;console.log(name+' '+percent+'%')}
      yield chunk
    }
  },createWriteStream(file,{flags:'wx'}))
  if(bytes!==size||hash.digest('hex')!==digest)throw Error(name+' SHA-256')
  return file
}
async function install(name){
  if(!['ffmpeg','comfy'].includes(name))throw Error('Unknown package')
  const target=join(root,name)
  if(existsSync(target))return
  const fs=await statfs(root)
  if(fs.bavail*fs.bsize<(name==='comfy'?16:1)*1024**3)throw Error('Insufficient disk space')
  const tmp=await mkdtemp(join(root,'extras-'))
  try{
    const zip=async name=>{
      const archive=await get(tmp,name)
      await exec(join(process.env.SystemRoot,'System32','tar.exe'),['-xf',archive],tmp)
    }
    if(name==='ffmpeg'){
      await zip('ffmpeg.zip')
      const folder=join(tmp,'ffmpeg-9.1-essentials_build')
      for(const bin of ['ffmpeg.exe','ffprobe.exe'])if(!existsSync(join(folder,'bin',bin)))throw Error(bin)
      await rename(folder,target)
      return
    }
    const unpack=await get(tmp,'7zr.exe')
    const archive=await get(tmp,'comfy.7z')
    await exec(unpack,['x','-y','-bso0','-bsp0',archive],tmp)
    const folder=join(tmp,'ComfyUI_windows_portable')
    if(!existsSync(join(folder,'ComfyUI','main.py')))throw Error('ComfyUI layout')
    await zip('vfi.zip')
    const node=join(folder,'ComfyUI','custom_nodes','ComfyUI-Frame-Interpolation')
    await rename(join(tmp,'ComfyUI-Frame-Interpolation-'+vfi),node)
    const weights=join(node,'ckpts','rife')
    await mkdir(weights,{recursive:true})
    await rename(await get(tmp,'rife49.pth'),join(weights,'rife49.pth'))
    await exec(join(folder,'python_embeded','python.exe'),['-s','-m','pip','install','--disable-pip-version-check','--only-binary=:all:','-r',join(node,'requirements-no-cupy.txt')],folder)
    await rename(folder,target)
  }finally{await rm(tmp,{recursive:true,force:true,maxRetries:3})}
}
install(process.argv[2]).catch(e=>{console.error(e.message);process.exitCode=1})
