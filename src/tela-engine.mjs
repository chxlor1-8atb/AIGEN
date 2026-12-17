import {access,stat} from 'node:fs/promises'
import {constants} from 'node:fs'
import {delimiter,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

export const root=fileURLToPath(new URL('..',import.meta.url))
export const executable=process.platform==='win32'?'tela.exe':'tela'
export const localRuntime=join('.runtime','tela','bin',executable)

async function runnable(path){
  try{
    if(!(await stat(path)).isFile())return false
    await access(path,constants.X_OK)
    return true
  }catch(err){
    if(!['ENOENT','ENOTDIR','EACCES','EPERM'].includes(err.code))throw err
    return false
  }
}

export async function selectTela({env=process.env,project=root,cwd=process.cwd()}={}){
  if(env.TELA_BIN!==undefined){
    const override=env.TELA_BIN.trim()
    const command=resolve(cwd,override)
    return override&&(process.platform!=='win32'||/\.(exe|com)$/i.test(command))&&await runnable(command)
      ?{source:'override',command}:{source:'override',issue:'TELA_BIN ต้องชี้ไปยังไฟล์ Tela ที่เรียกใช้งานได้'}
  }
  const local=join(project,localRuntime)
  if(await runnable(local))return {source:'local',command:local}
  if(process.platform==='win32'){
    for(const version of ['0.5.23','0.5.22']){
      const bundled=join(project,'runtime','tela-'+version,'bin',executable)
      if(await runnable(bundled))return {source:'local',command:bundled}
    }
  }
  if(env.TELA_INSTALL_DIR){
    const installed=resolve(cwd,env.TELA_INSTALL_DIR,'bin',executable)
    if(await runnable(installed))return {source:'installed',command:installed}
  }
  const portable=join(project,'app','bin',executable)
  if(await runnable(portable))return {source:'portable',command:portable}
  const path=env.PATH??env.Path??''
  for(const entry of path.split(delimiter)){
    if(!entry)continue
    const command=resolve(cwd,entry.replace(/^"(.*)"$/,'$1'),executable)
    if(await runnable(command))return {source:'path',command}
  }
  return {source:'missing',issue:'ยังไม่พบ Tela ในโปรเจกต์หรือ PATH'}
}

// Resolve once per server so doctor, rendering, and quantization use one binary.
export const selectedTela=await selectTela()
export function telaCommand(){
  if(!selectedTela.command)throw Error(selectedTela.issue)
  return selectedTela.command
}
