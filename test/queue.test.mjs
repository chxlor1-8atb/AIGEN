import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile,rm,stat} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {setTimeout as wait} from 'node:timers/promises'
import {execFileSync} from 'node:child_process'
import {createQueue} from '../src/queue.mjs'
import {chooseBudget,fallbackBudget} from '../src/memory.mjs'
import {episodePlan,planVideo} from '../public/plan.js'
import {processEpisode} from '../src/checkpoints.mjs'

const sample=(episode=1)=>({
  plan:planVideo('tela',8,0),format:'int8',budget:'adaptive',
  board:{episode,batch:3,seed:7312,schedule:episodePlan(5),prompts:['one','two','three'],
    picture:{ratio:0,resolution:'native',audio:false},smoothing:'light'}
})
async function workspace(t){
  const root=await mkdtemp(join(tmpdir(),'aigen-test-'))
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}))
  return root
}
async function until(queue,condition){
  for(let i=0;i<250;i++){
    const jobs=await queue.list('owner')
    if(condition(jobs))return jobs
    await wait(10)
  }
  assert.fail('Unexpected queue state '+JSON.stringify(await queue.list('owner')))
}

test('adaptive VRAM reserves headroom, has a floor and honors manual limits',()=>{
  const pick=vramFreeMiB=>chooseBudget('adaptive',{vramFreeMiB})
  assert.equal(pick(undefined),'auto')
  for(const low of [0,1024,4095])assert.throws(()=>pick(low),/VRAM/)
  assert.equal(pick(4096),'3072mb')
  assert.equal(pick(9216),'7936mb')
  assert.equal(pick(16384),'14336mb')
  assert.equal(chooseBudget('12gb',{vramFreeMiB:8192}),'12gb')
  assert.equal(chooseBudget('auto',{vramFreeMiB:8192}),'auto')
  assert.equal(fallbackBudget('7936mb'),'6144mb')
  assert.equal(fallbackBudget('3072mb'),undefined)
  assert.equal(fallbackBudget('auto'),undefined)
})

test('queue deduplicates in-flight work, respects foreground ownership and serializes jobs',async t=>{
  const root=await workspace(t)
  const order=[]
  let busy=true,running=0,peak=0
  const queue=createQueue({root,acquire:()=>!busy,worker:async({input,commit})=>{
    peak=Math.max(peak,++running)
    order.push(input.board.episode)
    await wait(15)
    await commit({hashes:['a'.repeat(64)]})
    running--
  }})
  t.after(()=>queue.close())
  const first=sample()
  const [a,b]=await Promise.all([queue.add('owner',first),queue.add('owner',sample())])
  assert.equal(a.id,b.id)
  first.board.episode=88
  const other=await queue.add('owner',sample(2))
  assert.notEqual(other.id,a.id)
  assert.deepEqual(await queue.list('stranger'),[])
  await assert.rejects(queue.control('stranger',a.id,'remove'),{status:404})
  await wait(25)
  assert.deepEqual(order,[])
  busy=false
  queue.kick()
  await until(queue,items=>items.every(j=>j.status==='done'))
  assert.deepEqual(order,[1,2])
  assert.equal(peak,1)
  await assert.rejects(queue.control('owner',a.id,'repair',3),{status:409})
  await queue.control('owner',a.id,'remove')
  await assert.rejects(stat(join(root,a.id)),{code:'ENOENT'})
})

test('pause, restart, resume and repair retain durable input and checkpoint progress',async t=>{
  const root=await workspace(t)
  let queue=createQueue({root,worker:async({commit,signal})=>{
    await commit({hashes:['a'.repeat(64)]})
    await wait(30000,null,{signal})
  }})
  const {id}=await queue.add('owner',{...sample(),image:Buffer.from('source')})
  await until(queue,items=>items[0].done===1)
  await assert.rejects(queue.control('owner',id,'remove'),{status:409})
  await queue.control('owner',id,'pause')
  await until(queue,items=>items[0].status==='paused')
  queue.close()
  const calls=[]
  queue=createQueue({root,worker:async({job,input})=>{
    calls.push([job.hashes.length,job.repair,input.image.toString()])
  }})
  t.after(()=>queue.close())
  assert.equal((await queue.list('owner'))[0].done,1)
  await queue.control('owner',id,'resume')
  await until(queue,items=>items[0].version===1)
  await queue.control('owner',id,'repair',1)
  await until(queue,items=>items[0].version===2)
  assert.deepEqual(calls,[[1,null,'source'],[1,1,'source']])
})

test('an unclean exit does not restart heavy work or accept altered inputs',async t=>{
  const root=await workspace(t)
  const original=createQueue({root,acquire:()=>false})
  const {id}=await original.add('owner',sample())
  original.close()
  let started=false
  const again=createQueue({root,worker:async()=>{started=true}})
  t.after(()=>again.close())
  assert.equal((await again.list('owner'))[0].status,'paused')
  await writeFile(join(root,id,'input.json'),'{}')
  await again.control('owner',id,'resume')
  await until(again,items=>items[0].status==='failed')
  assert.equal(started,false)
})

test('real FFmpeg segments, verifies, repairs one shot and rebuilds only a corrupt suffix',async t=>{
  if(process.env.TEST_FFMPEG!=='1')return t.skip('Run with TEST_FFMPEG=1')
  const dir=await workspace(t)
  const input=sample()
  input.board.shotSeeds=[7312,1100000001,7313]
  const calls=[]
  const job={hashes:[],batch:3,repair:null,version:0}
  const signal=new AbortController().signal
  const render=async({dir,image,lastFrame,board,budget})=>{
    calls.push([board.shotSeeds,!!image,lastFrame,budget])
    if(calls.length===1)throw Object.assign(Error('OOM'),{code:'GPU_OOM'})
    if(image)assert.ok((await stat(join(dir,'source.png'))).size>100)
    if(lastFrame)assert.ok((await stat(join(dir,'end.png'))).size>100)
    const {shots}=board.schedule
    const keys=shots.slice(1).map(s=>'eq(n,'+(s.start-shots[0].start)+')')
    execFileSync('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i',
      'color=size=1024x576:r=24:c='+(lastFrame?'red':'green'),'-frames:v',
      String(shots.reduce((n,s)=>n+s.frames,0)),'-c:v','libx264','-threads','2',
      ...(keys.length?['-force_key_frames','expr:'+keys.join('+')]:[]),join(dir,'video.mp4')])
  }
  const run=()=>processEpisode({job,dir,input,signal,commit:async patch=>Object.assign(job,patch),progress:()=>{}},
    {render,inspect:async()=>({formats:['int8'],vramFreeMiB:9216})})
  await run()
  const hashes=job.hashes.slice()
  assert.equal(hashes.length,3)
  job.version=1
  job.repair=1
  await run()
  assert.equal(hashes[0],job.hashes[0])
  assert.notEqual(hashes[1],job.hashes[1])
  assert.equal(hashes[2],job.hashes[2])
  const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-of','json',
    '-show_entries','stream=avg_frame_rate,nb_read_frames',join(dir,'episode.mp4')]))
  assert.equal(probe.streams[0].avg_frame_rate,'60/1')
  assert.equal(probe.streams[0].nb_read_frames,'300')
  const bad=join(dir,'clips','1-'+job.hashes[1]+'.mp4')
  const clip=await readFile(bad)
  clip[10]^=1
  await writeFile(bad,clip)
  await assert.rejects(run(),/ไฟล์เดิมไม่ครบ/)
  job.repair=null
  job.repaired=false
  await run()
  assert.deepEqual(calls,[
    [[7312,1100000001,7313],false,false,'7936mb'],[[7312,1100000001,7313],false,false,'6144mb'],
    [[1105000001],true,true,'6144mb'],[[1100000001,7313],true,false,'6144mb']
  ])
})

test('interrupted state write and truncated MP4 do not produce duplicate queue entries',async t=>{
  const root=await workspace(t)
  const original=createQueue({root,worker:async({dir})=>{await writeFile(join(dir,'episode.mp4'),'complete');return {outputBytes:8}}})
  const item=await original.add('owner',sample())
  await until(original,jobs=>jobs[0]?.status==='done')
  original.close()
  await writeFile(join(root,item.id,'state.tmp'),'{')
  await writeFile(join(root,item.id,'episode.mp4'),'short')
  const restored=createQueue({root,acquire:()=>false})
  t.after(()=>restored.close())
  const [job]=await restored.list('owner')
  assert.equal(job.version,0)
  assert.equal(job.status,'failed')
  assert.equal((await restored.add('owner',sample())).id,item.id)
  assert.equal((await restored.list('owner')).length,1)
})
