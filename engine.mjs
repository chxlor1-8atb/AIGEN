import {existsSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

// Port of Tela Studio's installation and model discovery (AofAcoustic,
// see LICENSES/Tela-Studio-MIT.txt). Never execute its UI or read its settings.
const root=fileURLToPath(new URL('.',import.meta.url))
export function locateEngine(env=process.env,exists=existsSync,platform=process.platform){
  const name=platform==='win32'?'tela.exe':'tela'
  const configured=env.TELA_BIN?.trim()
  const options=[
    ['bundled',join(root,'.runtime','tela','bin',name)],
    ['installed',env.TELA_INSTALL_DIR&&resolve(env.TELA_INSTALL_DIR,'bin',name)],
    ['portable',join(root,'app','bin',name)]
  ]
  const [source,command]=configured?
    ['configured',/[\\/]/.test(configured)?resolve(configured):configured]:
    options.find(([,path])=>path&&exists(path))||['path','tela']
  const dirs=[join(root,'models')]
  const home=dirname(dirname(command))
  if(source==='installed'||source==='portable')dirs.push(resolve(home,'..','models'))
  if(env.TELA_INSTALL_DIR)dirs.push(resolve(env.TELA_INSTALL_DIR,'..','models'))
  const models=env.TELA_MODELS||env.COMFYUI_MODELS?undefined:
    dirs.find(path=>exists(join(path,'diffusion_models')))
  return {source,command,models}
}
