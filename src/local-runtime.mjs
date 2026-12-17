import {selectedComfy} from './model-location.mjs'
import {existsSync} from 'node:fs'
import {join,delimiter} from 'node:path'
import {fileURLToPath} from 'node:url'

const runtime=fileURLToPath(new URL('../runtime/',import.meta.url))
const ff=join(runtime,'ffmpeg','bin')
if(process.platform==='win32'&&existsSync(join(ff,'ffmpeg.exe')))
  process.env.PATH=ff+delimiter+process.env.PATH
export const portable=join(runtime,'comfy')
export const managed=process.platform==='win32'&&!process.env.COMFYUI_MODELS&&
  existsSync(join(portable,'python_embeded','python.exe'))&&existsSync(join(portable,'ComfyUI','main.py'))
if(selectedComfy)process.env.COMFYUI_MODELS=selectedComfy
else if(managed)process.env.COMFYUI_MODELS=join(portable,'ComfyUI','models')
