import {spawnSync} from 'node:child_process'
import {existsSync} from 'node:fs'
import {cp,mkdir,mkdtemp,rename,rm,stat,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const source=join(root,'vendor','tela','native')
const build=join(root,'.build','tela')
const runtime=join(root,'.runtime')
const target=join(runtime,'tela')
const exe=process.platform==='win32'?'tela.exe':'tela'
const jobs=process.env.AIGEN_BUILD_JOBS||'2'
const arch=process.env.AIGEN_CUDA_ARCH||'native'

function cmake(...args){
  const result=spawnSync('cmake',args,{cwd:root,stdio:'inherit'})
  if(result.error?.code==='ENOENT')throw Error('CMake 3.28+ is required on PATH.')
  if(result.error)throw result.error
  if(result.status!==0)throw Error('CMake failed. See output above. Check Ninja, CUDA Toolkit 12.8+ (nvcc) and your C++20 compiler.')
}

async function install(){
  await mkdir(runtime,{recursive:true})
  const staging=await mkdtemp(join(runtime,'install-'))
  const next=join(staging,'tela'),backup=join(staging,'previous')
  let preserve=false
  try{
    cmake('--install',build,'--prefix',next)
    if(!(await stat(join(next,'bin',exe))).isFile())throw Error('Tela CLI missing from installation.')
    await cp(join(root,'LICENSES'),join(next,'LICENSES'),{recursive:true})
    await cp(join(root,'THIRD_PARTY.md'),join(next,'THIRD_PARTY.md'))
    await writeFile(join(next,'.aigen-runtime'),'AIGEN managed Tela build\n')
    // Keep manual installations or runtimes containing user models intact.
    const keepOld=existsSync(target)&&(!existsSync(join(target,'.aigen-runtime'))||existsSync(join(target,'models')))
    // Only replace the old managed runtime after installation has completed.
    if(existsSync(target)){
      await rename(target,backup)
      preserve=true
    }
    try{await rename(next,target)}
    catch(err){
      if(preserve){
        console.warn('Restoring previous runtime from '+backup)
        await rename(backup,target)
        preserve=false
      }
      throw err
    }
    preserve=keepOld
    if(keepOld)console.log('Previous installation retained in '+backup)
  }finally{
    if(!preserve)await rm(staging,{recursive:true,force:true,maxRetries:3})
  }
}

try{
  if(!/^(?:[1-9]|1[0-6])$/.test(jobs))throw Error('AIGEN_BUILD_JOBS must be an integer from 1 to 16.')
  if(!/^(native|\d{2,3}(;\d{2,3})*)$/.test(arch))throw Error('Use native or CUDA architecture numbers such as 86;89;120.')
  if(!existsSync(join(source,'CMakeLists.txt')))throw Error('Missing vendor/tela/native. Extract the complete engine-local source archive.')
  cmake('-S',source,'-B',build,'-G','Ninja','-DCMAKE_BUILD_TYPE=Release',
    '-DCMAKE_CUDA_ARCHITECTURES='+arch,'-DTELA_TESTS=OFF','-DTELA_ROOFLINE_BENCH=OFF')
  cmake('--build',build,'--parallel',jobs,'--target','tela-cli','tela','tela_w4a4')
  await install()
  console.log('Tela installed in .runtime/tela. Restart AIGEN to use it.')
  if(process.env.TELA_BIN)console.warn('Your TELA_BIN setting overrides the local build.')
}catch(err){
  console.error(err.message)
  process.exitCode=1
}
