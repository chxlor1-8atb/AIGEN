import {existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

// Port of Tela Studio's installation and model discovery (AofAcoustic,
// see LICENSES/Tela-Studio-MIT.txt). Never execute its UI or read its settings.
const root=fileURLToPath(new URL('..',import.meta.url))
export function locateModels(env=process.env,exists=existsSync){
  if(env.TELA_MODELS||env.COMFYUI_MODELS)return
  const dirs=[join(root,'models')]
  if(env.TELA_INSTALL_DIR)dirs.push(resolve(env.TELA_INSTALL_DIR,'..','models'))
  return dirs.find(path=>exists(join(path,'diffusion_models')))
}
