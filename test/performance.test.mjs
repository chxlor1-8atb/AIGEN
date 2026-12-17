import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {Readable} from 'node:stream'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'
import {mkdtemp,stat,readFile,writeFile,mkdir,rm,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {episodeFiles,rangeFor,sourceCache} from '../src/episode-files.mjs'
import {episodePlan,planVideo,windowCount} from '../public/plan.js'
import {newProject,shotText,boardFor,context,writerContext} from '../public/story.js'
import {execFileSync} from 'node:child_process'
import {telaArguments,finishEpisode} from '../src/render.mjs'

async function workspace(t){
  const dir=await mkdtemp(join(tmpdir(),'aigen-test-'))
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}))
  return dir
}

test('window estimates use padded shot lengths and do not change sampling quality',()=>{
  const schedule=episodePlan(600,8)
  const plan=planVideo('tela',8,0)
  assert.equal(windowCount(schedule),225)
  assert.deepEqual([73,90,107].map(span=>windowCount(schedule,span)),[300,225,150])
  for(const bad of [22,74,'107',null,{},NaN])assert.throws(()=>windowCount(schedule,bad))
  const base=telaArguments('.',plan,false,'auto','int8',true)
  const low=telaArguments('.',{...plan,span:73,ram:'16gb'},false,'auto','int8',true)
  assert.ok(!base.includes('--ram-budget'))
  for(const [key,value] of Object.entries({'--window-frames':'73','--ram-budget':'16gb','--steps':'30','--crf':'14','--window-overlap':'22'})){
    assert.equal(low[low.indexOf(key)+1],value)
  }
  assert.equal(schedule.outputFrames,36000)
})

test('checking a long board covers off-screen edits and agrees with exported prompts',()=>{
  const p=newProject(),e=p.episodes[0]
  e.seconds=10800
  const {shots}=episodePlan(e.seconds,e.cadence)
  e.directions[shots.length-1]='มองไปที่ยอดเขา'
  let text=shotText(p,0)
  assert.equal(text.invalid(shots),false)
  const {prompts}=boardFor(p,0)
  assert.equal(prompts.at(-1),text.prompt(shots.at(-1),shots.length-1))
  assert.ok(prompts.at(-1).endsWith('มองไปที่ยอดเขา'))
  e.directions[shots.length-1]='ก'.repeat(1500)
  assert.equal(text.invalid(shots),true)
  p.style=' @file'
  e.directions={}
  assert.equal(shotText(p,0).invalid(shots),true)
})

test('re-export reuses one raw file only for the same render inputs, video survives expiry',async t=>{
  const dir=await workspace(t)
  const raw=join(dir,'source.mp4')
  await writeFile(raw,'encoded media')
  const options={image:Buffer.from('one'),plan:planVideo('tela',8,0),format:'int8',
    board:{seed:10,schedule:episodePlan(8),prompts:['a','b','c'],picture:{audio:false,resolution:'hd'}}}
  const cache=sourceCache()
  t.after(()=>cache.clear())
  assert.equal(await sourceCache({maxMiB:0}).retain(raw,options),undefined)
  const {id,size}=await cache.retain(raw,options)
  assert.equal(size,13)
  assert.equal(await cache.attach('other',options,dir),false)
  for(const mutate of [
    o=>o.image[0]++, o=>o.board.seed++, o=>o.board.prompts[1]='edit', o=>o.board.shotSeeds=[10,17,12],
    o=>o.plan.span=73, o=>o.format='int4', o=>o.board.picture.audio=true,
    o=>o.plan.width++, o=>o.board.schedule.shots[0].frames+=17
  ]){
    const other=structuredClone(options)
    mutate(other)
    assert.equal(await cache.attach(id,other,dir),false)
  }
  options.board.smoothing='motion'
  options.board.picture={resolution:'fullhd',clarity:true,audio:false}
  assert.equal(await cache.attach(id,options,dir),true)
  const attached=join(dir,'video.mp4')
  assert.equal((await stat(attached)).ino,(await stat(raw)).ino)
  const next=await cache.retain(raw,options)
  assert.notEqual(next.id,id)
  assert.equal(await cache.attach(id,options,dir),false)
  await cache.drop(next.id)
  const short=sourceCache({ttl:10})
  const item=await short.retain(raw,options)
  await wait(30)
  assert.equal(await short.attach(item.id,options,dir),false)
  await unlink(raw)
  assert.equal(await readFile(attached,'utf8'),'encoded media')
})

test('streaming supports seeking, direct downloads, eviction, deletion and idle expiry',async t=>{
  const dir=await workspace(t)
  const files=episodeFiles()
  t.after(()=>files.clear())
  const server=createServer(async(req,res)=>{
    if(!await files.serve(req,res))res.writeHead(404).end()
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close()})
  async function add(name){
    const folder=join(dir,name)
    await mkdir(folder)
    await writeFile(join(folder,'video.mp4'),'0123456789')
    return 'http://127.0.0.1:'+server.address().port+files.add(folder,10)
  }
  const first=await add('a')
  const meta=await fetch(first,{method:'HEAD'})
  assert.equal(meta.headers.get('accept-ranges'),'bytes')
  assert.equal(meta.headers.get('content-length'),'10')
  assert.equal(await meta.text(),'')
  const partial=await fetch(first,{headers:{Range:'bytes=2-5'}})
  assert.equal(partial.status,206)
  assert.equal(partial.headers.get('content-range'),'bytes 2-5/10')
  assert.equal(await partial.text(),'2345')
  const invalid=await fetch(first,{headers:{Range:'bytes=10-'}})
  assert.equal(invalid.status,416)
  assert.equal(invalid.headers.get('content-range'),'bytes */10')
  assert.equal(await (await fetch(first)).text(),'0123456789')
  assert.deepEqual(rangeFor('bytes=-2',10),{start:8,end:9})
  assert.deepEqual(rangeFor('bytes=7-20',10),{start:7,end:9})
  for(const header of ['bytes=-','bytes=-0','bytes=9-8','bytes=1-3,5-6','invalid'])assert.equal(rangeFor(header,10),null)
  const second=await add('b')
  await add('c')
  assert.equal((await fetch(first)).status,404)
  assert.equal((await fetch(second,{method:'DELETE'})).status,204)
  assert.equal((await fetch(second)).status,404)
  const quick=episodeFiles(10)
  const path=quick.add(join(dir,'unused'),1)
  await wait(30)
  assert.equal(await quick.serve({url:path},{}),false)
})

test('Ollama stays warm only between detail batches and releases on completion or cancellation',async t=>{
  const old=process.env.AIGEN_OLLAMA_MODEL
  process.env.AIGEN_OLLAMA_MODEL='test-model'
  t.after(()=>{
    if(old===undefined)delete process.env.AIGEN_OLLAMA_MODEL
    else process.env.AIGEN_OLLAMA_MODEL=old
  })
  const {draftShots,releaseWriter}=await import('../writer.mjs?test')
  const calls=[]
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    const {keep_alive,model}=JSON.parse(options.body)
    calls.push([new URL(url).pathname,keep_alive])
    assert.equal(model,'test-model')
    return Response.json({message:{content:JSON.stringify({shots:['ก','ข','ค']})}})
  })
  const draft=(more,detail=true)=>draftShots(Readable.from([JSON.stringify({detail,more,context:'test'})]),new AbortController().signal)
  await assert.rejects(draft(true,false))
  await draft(true)
  await draft(false)
  await releaseWriter()
  await draft(false,false)
  await draft(true)
  await releaseWriter()
  await releaseWriter()
  assert.deepEqual(calls,[['/api/chat','15s'],['/api/chat',0],['/api/chat',0],['/api/chat','15s'],['/api/generate',0]])
})

test('compact long writer requests without losing current props, rules or the prior ending',()=>{
  const p=newProject()
  const small=context(p,0)
  assert.deepEqual(JSON.parse(writerContext(small)),small)
  for(const [i,e] of p.episodes.entries()){
    e.receive='ของชิ้น '+i+' ก'.repeat(23)
    e.use=''
  }
  p.episodes[119].use=p.episodes[2].receive
  p.episodes[119].event='มองดู'+p.episodes[3].receive
  const data=context(p,119)
  const original=JSON.stringify(data)
  assert.ok(original.length>12061)
  const targets=[{shot:5,beat:2}]
  const text=writerContext(data,{targets})
  assert.ok(text.length<10000)
  const value=JSON.parse(text)
  assert.deepEqual(value.targets,targets)
  for(const key of ['uses','reward','priorEnding','hero','rules','event','consequence','recent'])
    assert.deepEqual(value[key],data[key])
  assert.ok(value.before.items.includes(data.uses))
  assert.ok(value.before.items.includes(p.episodes[3].receive))
  assert.ok(value.after.items.includes(data.reward))
  assert.equal(value.after.level,data.after.level)
  assert.equal(JSON.stringify(data),original)
  assert.throws(()=>writerContext(data,{parts:['ก'.repeat(10000)]}),/10,000/)
})

test('reject a wrong source clock before encoding or retaining it',async t=>{
  if(process.env.TEST_FFMPEG!=='1')return t.skip('Run with TEST_FFMPEG=1')
  const dir=await workspace(t)
  const file=join(dir,'video.mp4')
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=size=128x72:r=30','-t','5','-threads','1',file])
  const before=await stat(file)
  await assert.rejects(finishEpisode(dir,episodePlan(5),'light',new AbortController().signal),/24 fps/)
  assert.equal((await stat(file)).size,before.size)
})
