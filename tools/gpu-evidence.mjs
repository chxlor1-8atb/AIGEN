// Run separately from the app, using licensed reference and mask fixtures.
import {readFile,mkdir,mkdtemp,stat,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {modelStatus} from '../src/models.mjs'
import {renderH3,h3Options} from '../src/h3.mjs'
import {monitor} from '../src/resources.mjs'
import {chooseBudget} from '../src/memory.mjs'
import {capabilities} from '../src/render.mjs'

const [folder,format]=process.argv.slice(2)
if(!folder||!['int8','int4','nvfp4'].includes(format))throw Error('Usage: node tools/gpu-evidence.mjs FIXTURE_DIR FORMAT')
const root=resolve(folder)
const status=await capabilities()
if(!status.gpu||!status.audioExport||!status.ref?.formats.includes(format)||!status.formats.includes(format))
  throw Error('Physical GPU, FFmpeg and both checkpoint families are required')
const cases=[]
for(const mode of ['fl','ref','fixVideo']){
  const fields=new FormData()
  for(const [k,v] of Object.entries({mode,format,budget:'auto',text:'A ceramic artist smiles softly in a quiet studio.',seed:7312,ratio:0,seconds:20,audio:mode==='fixVideo'?0:1}))fields.set(k,v)
  const attach=async(key,file)=>{
    const path=join(root,file)
    if((await stat(path)).size>18*1024**2)throw Error('Oversized fixture')
    fields.set(key,new Blob([await readFile(path)]),file)
  }
  if(mode==='ref')await attach('source','portrait.png')
  if(mode==='fixVideo'){
    await attach('source','face.mp4')
    await attach('mask','mask.mp4')
  }
  cases.push(await h3Options(fields,status))
}
const output=await mkdtemp(join(root,'evidence-'))
console.log(output)
for(const options of cases){
  const dir=join(output,options.mode)
  await mkdir(dir)
  const info=await modelStatus()
  const budget=chooseBudget('adaptive',info)
  const meter=monitor()
  let completed=false
  try{
    meter.stage('render')
    await renderH3({...options,dir,budget,signal:AbortSignal.timeout(6*3600000),report:()=>{}})
    completed=true
  }finally{
    const report={completed,mode:options.mode,format,budget,gpu:info.gpu,driver:info.driver,
      engine:info.telaEngine,metrics:meter.stop(),humanReview:'pending'}
    await writeFile(join(dir,'evidence.json'),JSON.stringify(report,null,2))
  }
}
