import {readFileSync} from 'node:fs'
import {mkdir,writeFile,rename,rm,lstat} from 'node:fs/promises'
import {isAbsolute,join,resolve,parse} from 'node:path'
import {fileURLToPath} from 'node:url'
import {homedir} from 'node:os'
import {randomUUID} from 'node:crypto'

const runtime=fileURLToPath(new URL('./runtime/',import.meta.url))
const config=join(runtime,'model-location.json')
function localPath(path){
  if(typeof path!=='string'||!isAbsolute(path)||/[\x00-\x1f]/.test(path))return false
  if(process.platform==='win32'&&!/^[a-z]:[\\/]/i.test(path))return false
  return resolve(path)!==parse(resolve(path)).root
}
function saved(){
  try{
    const path=JSON.parse(readFileSync(config,'utf8')).tela
    if(localPath(path))return path
  }catch{}
  return ''
}
// Read once at launch so queued work cannot switch model roots mid-render.
export const selectedRoot=saved()
export function locations(){
  return {active:process.env.TELA_MODELS||join(homedir(),'.tela','models'),saved:saved(),
    comfy:process.env.COMFYUI_MODELS||join(homedir(),'ComfyUI','models')}
}
export async function selectRoot(path,mode){
  if(mode==='reset'){
    await rm(config,{force:true})
    return
  }
  if(!localPath(path))throw Error('ใช้พาธเต็มของโฟลเดอร์ models บนดิสก์ในเครื่อง')
  path=resolve(path)
  if(!(await lstat(path).catch(()=>null))?.isDirectory())throw Error('ไม่พบโฟลเดอร์จริงที่เลือก')
  if(mode==='save'){
    const sub=await lstat(join(path,'diffusion_models')).catch(()=>null)
    if(!sub?.isDirectory())throw Error('เลือกโฟลเดอร์ models ที่มี diffusion_models อยู่ภายใน')
    await mkdir(runtime,{recursive:true})
    const temp=config+'.'+randomUUID()
    try{
      await writeFile(temp,JSON.stringify({tela:path}),{flag:'wx',mode:0o600,flush:true})
      await rename(temp,config)
    }finally{await rm(temp,{force:true})}
  }
  return path
}
