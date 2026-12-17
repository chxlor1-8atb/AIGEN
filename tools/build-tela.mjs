import {spawnSync} from 'node:child_process'
import {join} from 'node:path'
import {stat} from 'node:fs/promises'
import {root,localRuntime} from '../src/tela-engine.mjs'

const windows=process.platform==='win32'
const help='Usage: node tools/build-tela.mjs [--jobs N] [--check]'
const flags=process.argv.slice(2)
let jobs=2,check=false
const options=new Set()
for(let i=0;i<flags.length;i++){
  const flag=flags[i]
  if(flag==='--help'){console.log(help);process.exit(0)}
  if(options.has(flag)||!['--jobs','--check'].includes(flag)){console.error(help);process.exit(2)}
  options.add(flag)
  if(flag==='--check')check=true
  else {
    const count=flags[++i]??''
    if(!/^[1-9]\d*$/.test(count)||!Number.isSafeInteger(Number(count))){
      console.error('--jobs must be a positive integer')
      process.exit(2)
    }
    jobs=Number(count)
  }
}

const cuda=process.env.CUDACXX|| (process.env.CUDA_PATH?join(process.env.CUDA_PATH,'bin',windows?'nvcc.exe':'nvcc'):'nvcc')
function probe(command,args=['--version']){
  const result=spawnSync(command,args,{cwd:root,encoding:'utf8',windowsHide:true,timeout:10000})
  if(result.error||result.status!==0)return null
  return (result.stdout+'\n'+result.stderr).trim()
}
function atLeast(output,pattern,major,minor){
  const version=output?.match(pattern)
  return version&&(Number(version[1])>major||Number(version[1])===major&&Number(version[2])>=minor)
}
function run(command,args){
  const result=spawnSync(command,args,{cwd:root,stdio:'inherit',windowsHide:true})
  if(result.error||result.status!==0)throw Error(command+' '+args[0]+' failed: '+(result.error?.code??result.signal??result.status))
}
try{
  const issues=[]
  if(!atLeast(probe('cmake'),/cmake version (\d+)\.(\d+)/,3,28))issues.push('CMake 3.28+ (cmake --version)')
  if(!probe('ctest'))issues.push('CTest (included with CMake)')
  if(!probe('ninja'))issues.push('Ninja (ninja --version)')
  if(!atLeast(probe(cuda),/release (\d+)\.(\d+)/,12,8))issues.push('CUDA Toolkit 12.8+ (nvcc --version; set CUDACXX or CUDA_PATH if needed)')
  if(windows){
    if(!probe('where.exe',['cl.exe'])||!process.env.INCLUDE||!process.env.LIB||
       (process.env.VSCMD_ARG_TGT_ARCH&&process.env.VSCMD_ARG_TGT_ARCH!=='x64'))
      issues.push('MSVC C++ and Windows SDK (run from the VS 2022 x64 Native Tools Command Prompt)')
  }else if(!(process.env.CXX?[process.env.CXX]:['g++-15','g++-14','g++-13','g++','c++']).some(cmd=>probe(cmd))){
    issues.push('C++ compiler supported by CUDA (g++ or CXX)')
  }
  if(issues.length)throw Error('Required tools missing or incompatible:\n  - '+issues.join('\n  - '))
  if(!check){
    const build=join(root,'.build','tela')
    const install=join(root,'.runtime','tela')
    run('cmake',['-S',join(root,'vendor','tela','native'),'-B',build,'-G','Ninja','-DCMAKE_BUILD_TYPE=Release',
      '-DCMAKE_CUDA_ARCHITECTURES=native','-DTELA_TESTS=ON',
      ...(cuda==='nvcc'?[]:['-DCMAKE_CUDA_COMPILER='+cuda])])
    run('cmake',['--build',build,'--parallel',String(jobs)])
    run('ctest',['--test-dir',build,'-L','cpu','--output-on-failure','--no-tests=error'])
    run('cmake',['--install',build,'--prefix',install])
    if(!(await stat(join(root,localRuntime))).isFile())throw Error('Installed Tela executable is missing')
  }
  console.log(check?'Tela build tools are available.':'Installed Tela at '+localRuntime)
}catch(err){
  console.error(err.message)
  process.exitCode=1
}
