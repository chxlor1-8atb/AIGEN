import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createWriteStream,existsSync} from 'node:fs'
import {cp,readFile,writeFile,mkdir,mkdtemp,statfs,rename,rm} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {pipeline} from 'node:stream/promises'

const root=fileURLToPath(new URL('./runtime/',import.meta.url))
const run=promisify(execFile)
const exec=(exe,args,cwd)=>run(exe,args,{cwd,windowsHide:true,timeout:1800000,maxBuffer:16*1024*1024})
const git='https://github.com/'
const vfi='1dc610da0a3785753c8746eea1ffda77db1b2665'
const assets={
  'OllamaSetup.exe':[git+'ollama/ollama/releases/download/v0.40.22/OllamaSetup.exe',2044830112,'540e14f8a23d49aa0af3fdcd558e920834482b0c8dfcb8d61ae6356a923dd988'],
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
const sources={
  voice:['FunAudioLLM/CosyVoice','06becc8476ae40d1cb9afe8143e7311e650a301c',1633724,'0d15ae0e3da2fe31fd063122143d65d6906882f18dbcd013bc4603f722a0fa0b'],
  matcha:['shivammehta25/Matcha-TTS','dd9105b34bf2be2230f4aa1e4769fb586a3c824e',525858,'75701744385a813822b2561b02562e4efe5e241d0142c21969642fcb15f61c15'],
  sync:['bytedance/LatentSync','a229c3948406bc2cf6eaf4873e662e70c6a04746',8562500,'3a1eddcd604eebc4d3b104f3f649101dbe58bb2e1c52e80cf0845c335aebcb69']
}
assets['uv.zip']=[git+'astral-sh/uv/releases/download/0.13.16/uv-x86_64-pc-windows-msvc.zip',16127513,'340717c4fb84fe07e4ffe8fa44c2108626992f7a0c8607dfe780ff7cb915c351']
async function setupStage(name,tmp,extract){
  const folder=join(root,name)
  await mkdir(folder,{recursive:true})
  const env=join(folder,'env')
  const py=join(env,'Scripts','python.exe')
  const uv=join(tmp,'uv.exe')
  const runStage=async(exe,args)=>{
    console.log('Installing '+name+' · '+args[0])
    await run(exe,args,{cwd:folder,windowsHide:true,timeout:7200000,maxBuffer:32*1024*1024,
      env:{...process.env,UV_CACHE_DIR:join(root,'uv-cache'),UV_PYTHON_INSTALL_DIR:join(root,'python'),UV_LINK_MODE:'copy',UV_NO_PROGRESS:'1',HF_HUB_DISABLE_TELEMETRY:'1'}})
  }
  await extract('uv.zip')
  if(!existsSync(py))await runStage(uv,['venv','--managed-python','--python','3.10',env])
  const pip=(...args)=>runStage(uv,['pip','install','--python',py,...args])
  async function source(key,dest){
    if(existsSync(join(dest,'README.md')))return
    const [repo,sha,size,digest]=sources[key]
    assets[key+'.zip']=['https://codeload.github.com/'+repo+'/zip/'+sha,size,digest]
    await extract(key+'.zip')
    const tree=join(tmp,repo.split('/')[1]+'-'+sha)
    await mkdir(join(dest,'..'),{recursive:true})
    await cp(tree,dest,{recursive:true,force:false})
  }
  const config={}
  const model=join(folder,'model')
  if(name!=='scale'){
    await pip('--index-url','https://download.pytorch.org/whl/cu128','torch==2.7.1','torchvision==0.22.1','torchaudio==2.7.1')
  }
  if(name==='image'){
    await pip('diffusers==0.35.1','transformers==4.55.4','peft==0.17.1','accelerate','safetensors','sentencepiece')
    await runStage(py,['-c',`from huggingface_hub import snapshot_download
snapshot_download('stabilityai/stable-diffusion-xl-base-1.0',local_dir='model',allow_patterns=['model_index.json','scheduler/*','tokenizer/*','tokenizer_2/*','text_encoder/config.json','text_encoder_2/config.json','unet/config.json','vae/config.json','text_encoder/*.fp16.safetensors','text_encoder_2/*.fp16.safetensors','unet/*.fp16.safetensors','vae/*.fp16.safetensors'])`])
    Object.assign(config,{imagePython:py,sdxl:model})
  }else if(name==='voice'){
    const repo=join(folder,'CosyVoice')
    await source('voice',repo)
    await source('matcha',join(repo,'third_party','Matcha-TTS'))
    await pip('numpy==1.26.4','conformer==0.3.2','diffusers==0.32.2','hydra-core','HyperPyYAML==1.2.3','inflect','librosa==0.10.2','lightning==2.2.4','matplotlib','modelscope','onnx','onnxruntime','openai-whisper','soundfile','transformers==4.51.3','x-transformers==2.11.24','wget','wetext','pyarrow','setuptools<81','ruamel.yaml<0.19','protobuf<5')
    await runStage(py,['-c',"from huggingface_hub import snapshot_download; snapshot_download('FunAudioLLM/Fun-CosyVoice3-0.5B-2512',local_dir='model')"])
    Object.assign(config,{voicePython:py,cosyRepo:repo,cosyModel:model})
  }else if(name==='sync'){
    const repo=join(folder,'LatentSync')
    await source('sync',repo)
    const requirements=(await readFile(join(repo,'requirements.txt'),'utf8')).split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!/^(#|--|torch|gradio)/.test(x))
    await pip(...requirements,'opencv-contrib-python==4.9.0.80','jax==0.4.30','jaxlib==0.4.30','albumentations==1.4.3')
    await runStage(py,['-c',`from huggingface_hub import snapshot_download
snapshot_download('ByteDance/LatentSync-1.6',local_dir='LatentSync/checkpoints',allow_patterns=['whisper/tiny.pt','latentsync_unet.pt'])
snapshot_download('stabilityai/sd-vae-ft-mse',allow_patterns=['config.json','diffusion_pytorch_model.safetensors'])`])
    Object.assign(config,{syncPython:py,syncRepo:repo,syncConfig:join(repo,'configs','unet','stage2_512.yaml'),syncCheckpoint:join(repo,'checkpoints','latentsync_unet.pt')})
  }else{
    await pip('av','numpy','opencv-python-headless','onnxruntime')
    Object.assign(config,{scalePython:py})
  }
  await writeFile(join(folder,'settings.tmp'),JSON.stringify(config))
  await rename(join(folder,'settings.tmp'),join(folder,'settings.json'))
}

async function install(name){
  const stage=['image','voice','sync','scale'].includes(name)
  if(!stage&&!['ffmpeg','comfy','ollama'].includes(name))throw Error('Unknown package')
  if(name==='ollama'){
    const installed=join(process.env.LOCALAPPDATA,'Programs','Ollama','ollama.exe')
    if(existsSync(installed))return
    try{
      const res=await fetch('http://127.0.0.1:11434/api/version',{signal:AbortSignal.timeout(2500),redirect:'error'})
      if(res.ok&&typeof (await res.json()).version==='string')return
    }catch{}
  }
  const target=join(root,name)
  if(existsSync(stage?join(target,'settings.json'):target))return
  const fs=await statfs(root)
  if(fs.bavail*fs.bsize<(stage&&name!=='scale'?28:name==='comfy'?16:name==='ollama'?10:1)*1024**3)throw Error('Insufficient disk space')
  const tmp=await mkdtemp(join(root,'extras-'))
  try{
    const zip=async name=>{
      const archive=await get(tmp,name)
      await exec(join(process.env.SystemRoot,'System32','tar.exe'),['-xf',archive],tmp)
    }
    if(name==='ollama'){
      const setup=await get(tmp,'OllamaSetup.exe')
      await exec(setup,['/SILENT','/NORESTART'],tmp)
      return
    }
    if(stage){await setupStage(name,tmp,zip);return}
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
    await exec(join(folder,'python_embeded','python.exe'),['-s','-m','pip','install','--no-cache-dir','--disable-pip-version-check','--only-binary=:all:','-r',join(node,'requirements-no-cupy.txt')],folder)
    await rename(folder,target)
  }finally{await rm(tmp,{recursive:true,force:true,maxRetries:3})}
}
install(process.argv[2]).catch(e=>{console.error(e.message);process.exitCode=1})
