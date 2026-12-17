import {readFile,stat} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'

const configFile=new URL('../pipeline.local.json',import.meta.url)
export async function stageConfig(){
  const config={}
  for(const name of ['image','voice','sync','scale','reference']){
    const file=new URL('../runtime/'+name+'/settings.json',import.meta.url)
    const data=await readFile(file,'utf8').catch(err=>{if(err.code!=='ENOENT')throw err})
    if(data)Object.assign(config,JSON.parse(data))
  }
  for(const [key,name] of [['lora','style.safetensors'],['upscaler','span.onnx']]){
    const file=fileURLToPath(new URL('../runtime/assets/'+name,import.meta.url))
    if(await stat(file).catch(()=>null))config[key]=file
  }
  const custom=await readFile(configFile,'utf8').catch(err=>{if(err.code!=='ENOENT')throw err})
  if(custom)Object.assign(config,JSON.parse(custom.replace(/^\uFEFF/,'')))
  return config
}
