import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {executable,localRuntime,selectTela} from '../src/tela-engine.mjs'
import {modelStatus} from '../src/models.mjs'

test('Tela discovery pins explicit, project, then PATH executables and supports spaces',async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'aigen tela test '))
  t.after(()=>rm(cwd,{recursive:true,force:true}))
  const project=join(cwd,'project with spaces')
  const bin=join(cwd,'path with spaces')
  const runtime=join(project,localRuntime)
  const configured=join('configured path',executable)
  const env={PATH:bin}
  for(const path of [join(cwd,configured),runtime,join(bin,executable)]){
    await mkdir(dirname(path),{recursive:true})
    await writeFile(path,'fixture',{mode:0o755})
  }
  const select=override=>selectTela({cwd,project,env:{...env,...override}})
  assert.deepEqual(await select({TELA_BIN:configured}),{source:'override',command:join(cwd,configured)})
  assert.deepEqual(await select(),{source:'local',command:runtime})

  const invalid=await select({TELA_BIN:'missing binary'})
  assert.equal(invalid.source,'override')
  assert.equal(invalid.command,undefined)
  assert.match(invalid.issue,/TELA_BIN/)
  assert.equal((await select({TELA_BIN:''})).source,'override')
  assert.equal((await select({TELA_BIN:bin})).command,undefined)
  await rm(runtime)
  assert.deepEqual(await select(),{source:'path',command:join(bin,executable)})
  assert.equal((await select({PATH:''})).source,'missing')
})

test('Tela doctor exposes source, version and unavailable GPU without leaking private paths',async()=>{
  const command=join(tmpdir(),'private path',executable)
  const data={gpu:{ok:false},media:{ffmpeg:true},models:{dir:command},version:'1.2.3'}
  const engine={source:'local',command}
  const run=async(file,args,options)=>{
    assert.equal(file,command)
    assert.deepEqual(args,['doctor','--json'])
    assert.equal(options.windowsHide,true)
    throw Object.assign(Error('device unavailable'),{code:1,stdout:JSON.stringify(data)})
  }
  const status=await modelStatus(engine,run)
  assert.deepEqual(status.telaEngine,{source:'local',version:'1.2.3',doctor:'no-gpu'})
  assert.deepEqual(status.formats,[])
  assert.ok(!JSON.stringify(status).includes('private path'))
  const failed=await modelStatus(engine,async()=>({stdout:'not JSON'}))
  assert.deepEqual(failed.telaEngine,{source:'local',doctor:'failed'})
  const unavailable=await modelStatus({source:'override',issue:'TELA_BIN'},()=>assert.fail('unexpected spawn'))
  assert.deepEqual(unavailable.telaEngine,{source:'override',doctor:'unavailable'})
})
