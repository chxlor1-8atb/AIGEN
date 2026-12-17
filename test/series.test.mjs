import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {newProject,assess,context,boardFor,beats,validateProject,cueSheet} from '../public/story.js'
import {previewTiming,shotDirection,shotId} from '../public/shot-timing.js'
import {episodePlan,episodeSize,planVideo} from '../public/plan.js'
import {targetFor,checkWeights} from '../src/models.mjs'
import {telaArguments,finishEpisode} from '../src/render.mjs'

test('120-episode plan carries state across the full season and JSON round-trip',()=>{
  const p=validateProject(JSON.parse(JSON.stringify(newProject())))
  assert.equal(p.episodes.length,120)
  assert.equal(new Set(p.episodes.map(e=>e.event)).size,120)
  assert.equal(new Set(p.episodes.map(e=>e.arc)).size,12)
  const last=assess(p,119)
  assert.deepEqual(last.errors,[])
  assert.equal(last.after.level,13)
  assert.equal(last.after.points,0)
  assert.equal(last.after.items.length,12)
  p.episodes[98].shots[2]='ป้ายเรืองแสง'
  assert.equal(beats(p,99)[0],'ป้ายเรืองแสง')
  assert.equal(context(p,99).priorEnding,'ป้ายเรืองแสง')
  assert.equal(context(p,99).before.level,10)
  assert.equal(context(p,99).after.level,11)
  assert.ok(!JSON.stringify(context(p,99)).includes(p.episodes[100].event))
})

test('invalid item, early advancement and broken locked prefix are detected',()=>{
  const p=newProject()
  p.episodes[0].use=p.episodes[9].receive
  p.episodes[0].advance=true
  assert.equal(assess(p,1).errors.length,2)
  p.approved=3
  assert.throws(()=>validateProject(p))
  assert.throws(()=>validateProject({...newProject(),reference:'https://example.com/image'}))
})

test('per-episode duration and deterministic shot seeds are independent',()=>{
  const p=newProject()
  const other=boardFor(p,2)
  p.episodes[1].seconds=337
  p.episodes[1].directions[0]='กล้องเลื่อนมาที่ฝ่ามือ'
  const ep=boardFor(p,1)
  assert.match(ep.prompts[0],/กล้องเลื่อนมาที่ฝ่ามือ/)
  assert.ok(ep.prompts.every(s=>s.includes(p.hero)))
  assert.equal(ep.prompts.length,episodePlan(337).shots.length)
  assert.equal(ep.seed,p.seed+10000)
  assert.deepEqual(boardFor(p,2),other)
  assert.match(cueSheet(p,1),/ --> 00:05:37,000/)
  p.episodes[1].seconds=10800
  assert.match(cueSheet(p,1),/ --> 03:00:00,000/)
})

test('all supported durations fit the H3 grid and reach the requested final frame',()=>{
  for(const cadence of [4,8,15]){
    for(let seconds=5;seconds<=10800;seconds++){
      const {target,trim,shots,outputFrames,outputFps}=episodePlan(seconds,cadence)
      assert.equal(outputFps,60)
      assert.equal(outputFrames,seconds*60)
      const last=shots.at(-1)
      assert.ok(shots.length>=3 && trim>=0 && trim<17)
      assert.equal(last.start+last.frames-trim,target)
      assert.equal(target,seconds*24)
      assert.ok(last.frames<=362 && shots[0].frames>=39)
      if(seconds%100===0 || seconds<60){
        assert.deepEqual([...new Set(shots.map(s=>s.part))],[0,1,2])
        let frames=0
        for(const s of shots){
          assert.equal((s.frames-5)%17,0)
          assert.equal(s.start,frames)
          frames+=s.frames
        }
      }
    }
  }
  for(const bad of [4,5.1,-1,10801,NaN])assert.throws(()=>episodePlan(bad))
  assert.throws(()=>episodePlan(60,0))
})

test('episode sizes keep H3 proportions and bound the number of pixels for each preset',()=>{
  for(const ratio of [0,1,2]){
    const {width,height}=planVideo('tela',8,ratio)
    assert.deepEqual(episodeSize(ratio,'native'),{width,height})
    for(const [preset,pixels] of [['hd',1280*720],['fullhd',1920*1080]]){
      const size=episodeSize(ratio,preset)
      assert.equal(size.width*height,size.height*width)
      assert.equal(size.width*size.height,pixels)
    }
  }
  for(const value of ['__proto__','hd,scale=2:2','4k',['hd'],null])assert.throws(()=>episodeSize(0,value))
  for(const ratio of [-1,3,'1',null])assert.throws(()=>episodeSize(ratio,'hd'))
})

test('GPU selection and storyboard render flags',()=>{
  for(const cc of [86,89,120,121]){
    const f=targetFor(cc)
    assert.equal(f,cc>=120?'nvfp4':'int4')
    const args=telaArguments('work',planVideo('tela',8,0),true,'12gb',f,true)
    assert.ok(args.includes('--shots') && !args.includes('--prompt'))
    assert.ok(args.includes('minimax-h3-fl2va-'+f+'.safetensors'))
    assert.ok(args.includes(f==='int4'?'dit=w4a8':'dit=nvfp4'))
    assert.ok(args.includes('--first-frame'))
  }
  assert.equal(targetFor(75),null)
  assert.equal(targetFor(undefined),null)
})

test('SafeTensors check refuses wrong format and truncated output',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'aigen-test-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const path=join(dir,'tiny.safetensors')
  const header=Buffer.from(JSON.stringify({__metadata__:{format:'tela_w4a4_v1',self_contained:'true'},
    weight:{shape:[4],dtype:'U8',data_offsets:[0,4]}}))
  const prefix=Buffer.alloc(8)
  prefix.writeBigUInt64LE(BigInt(header.length))
  const data=Buffer.concat([prefix,header,Buffer.alloc(4)])
  await writeFile(path,data)
  await checkWeights(path,'int4')
  await assert.rejects(checkWeights(path,'nvfp4'))
  await writeFile(path,data.subarray(0,-1))
  await assert.rejects(checkWeights(path,'int4'))
})

test('final MP4 meets the requested duration after H3 rounding',async t=>{
  if(process.env.TEST_FFMPEG!=='1')return t.skip('Run with TEST_FFMPEG=1')
  const dir=await mkdtemp(join(tmpdir(),'aigen-frames-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const {target,trim}=episodePlan(61)
  assert.ok(trim>0)
  const file=join(dir,'video.mp4')
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=size=128x72:r=24','-frames:v',String(target+trim),'-threads','2',file])
  await finishEpisode(dir,episodePlan(61),'light',new AbortController().signal)
  const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_entries','stream=nb_read_frames,duration,avg_frame_rate','-of','json',file]))
  assert.equal(Number(probe.streams[0].duration),61)
  assert.equal(Number(probe.streams[0].nb_read_frames),3660)
  assert.equal(probe.streams[0].avg_frame_rate,'60/1')
})

test('HD portrait export keeps square pixels and exact timing with sharpening enabled',async t=>{
  if(process.env.TEST_FFMPEG!=='1')return t.skip('Run with TEST_FFMPEG=1')
  const dir=await mkdtemp(join(tmpdir(),'aigen-portrait-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const file=join(dir,'video.mp4')
  const schedule=episodePlan(5)
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=90x160:r=24',
    '-frames:v',String(schedule.target+schedule.trim),'-threads','1','-c:v','libx264',file])
  const render=(ratio,resolution='hd')=>finishEpisode(dir,schedule,'light',new AbortController().signal,undefined,
    {ratio,resolution,clarity:true})
  await assert.rejects(render(0),/aspect ratio/)
  await assert.rejects(render(2,'native'),/native episode size/)
  await render(2)
  const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_entries',
    'stream=width,height,sample_aspect_ratio,nb_read_frames,avg_frame_rate,duration','-of','json',file]))
  const video=probe.streams[0]
  assert.deepEqual([video.width,video.height],[720,1280])
  assert.equal(video.sample_aspect_ratio,'1:1')
  assert.equal(video.avg_frame_rate,'60/1')
  assert.equal(Number(video.nb_read_frames),300)
  assert.equal(Number(video.duration),5)
})

test('example project imports and its 22 directions match the published SRT',async()=>{
  const {readFile}=await import('node:fs/promises')
  const read=name=>readFile(new URL('../examples/'+name,import.meta.url),'utf8')
  const p=validateProject(JSON.parse(await read('AIGEN-120-episodes.json')))
  assert.equal(p.episodes[0].seconds,210)
  assert.equal(p.episodes[1].seconds,600)
  assert.equal(boardFor(p,0).prompts.length,22)
  assert.equal(Object.keys(p.episodes[0].directions).length,22)
  assert.equal(cueSheet(p,0),(await read('AIGEN-EP01.srt')).replaceAll('\r\n','\n'))
})

for (const mode of ['light','motion']) {
  test('60 fps '+mode+' interpolates on a moving chart, protects a hard cut and has no timestamp gaps',async t=>{
    if(process.env.TEST_FFMPEG!=='1')return t.skip('Run with TEST_FFMPEG=1')
    const dir=await mkdtemp(join(tmpdir(),'aigen-motion-'))
    t.after(()=>rm(dir,{recursive:true,force:true}))
    const file=join(dir,'video.mp4')
    const schedule=episodePlan(7)
    assert.equal(schedule.trim,0)
    // A moving bright block on black, followed by a hard cut to white at 4 seconds.
    const chart='nullsrc=size=128x72:rate=24,geq=lum=if(gte(N\\,96)\\,235\\,if(between(X\\,mod(5*N\\,88)+8\\,mod(5*N\\,88)+32)\\,200\\,16)):cb=128:cr=128'
    execFileSync('ffmpeg',['-v','error','-f','lavfi','-i',chart,'-frames:v','168','-threads','1','-c:v','libx264','-crf','0',file])
    const signal = new AbortController().signal
    const log=[]
    await finishEpisode(dir,schedule,mode,signal,n=>log.push(n))
    assert.equal(log[0],0)
    assert.equal(log.at(-1),1)
    assert.ok(log.every((n,i)=>i===0||n>=log[i-1]))
    const stamps=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','frame=best_effort_timestamp_time','-of','json',file])).frames
    assert.equal(stamps.length,420)
    stamps.forEach((frame,i)=>assert.ok(Math.abs(Number(frame.best_effort_timestamp_time)-i/60)<.00001))
    const pixels=execFileSync('ffmpeg',['-v','error','-i',file,'-f','rawvideo','-pix_fmt','gray','-'],{maxBuffer:6000000})
    const row=i=>pixels.subarray((i*72+32)*128,(i*72+33)*128)
    const center=i=>row(i).reduce((sum,v,x)=>sum+v*x,0)/row(i).reduce((sum,v)=>sum+v,0)
    // Frame 11 falls between original frames 4 and 5. Duplicating either frame fails.
    assert.ok(center(11)>center(10)+0.5 && center(11)<center(10)+4.5)
    for(let i=237;i<243;i++){
      const luma=row(i).reduce((sum,v)=>sum+v,0)/128
      assert.ok(luma<60 || luma>230,'unexpected cross-fade at '+i)
    }
  })
}

test('episode openings, history and writer context share the same ending',()=>{
  const p=newProject()
  const previous=p.episodes[9]
  previous.fact='เห็นแผนที่'
  previous.shots[2]='ได้รับแผ่นหยก'
  const current=context(p,10)
  assert.equal(beats(p,10)[0],'ได้รับแผ่นหยก')
  assert.equal(current.priorEnding,'ได้รับแผ่นหยก')
  assert.equal(current.recent.at(-1),'ได้รับแผ่นหยก')
  assert.equal(current.milestones.at(-1),'ได้รับแผ่นหยก')
  assert.deepEqual(current.recentFacts,[{episode:10,fact:'เห็นแผนที่'}])
  p.episodes[10].shots[0]='เปิดด้วยภาพที่กำหนดเอง'
  assert.equal(beats(p,10)[0],'เปิดด้วยภาพที่กำหนดเอง')
  previous.shots[2]='  '
  assert.equal(context(p,10).priorEnding,'เห็นแผนที่')
  previous.fact=''
  assert.equal(context(p,10).priorEnding,previous.event)
})

test('promotion spends 100 points only when eligible and invalid gains are ignored',()=>{
  for(const [gain,level,points] of [[10,1,10],[99,1,99],[100,2,0],[-20,1,0],[101,1,0],[0.5,1,0],[NaN,1,0]]){
    const p=newProject()
    Object.assign(p.episodes[0],{advance:true,gain})
    const result=assess(p,0)
    assert.equal(result.after.level,level)
    assert.equal(result.after.points,points)
    assert.equal(result.errors.length===0,gain===100)
    assert.deepEqual(assess(p,1).before,result.after)
  }
  const p=newProject()
  p.episodes[0].gain=1
  Object.assign(p.episodes[1],{advance:true,gain:100})
  assert.deepEqual(assess(p,1).after,{points:1,level:2,items:[]})
})

test('seeded 120-episode edits match a separate replay and exclude future events',()=>{
  let seed=7312
  function pick(limit){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return Math.floor(seed/2**32*limit)
  }
  const p=newProject()
  function edit(ep,i){
    Object.assign(ep,{
      event:'[event-'+i+']',fact:'[fact-'+i+']',
      shots:['','',pick(2)?'[ending-'+i+']':''],
      receive:pick(3)?'prop-'+pick(40):'',
      use:pick(3)?'prop-'+pick(40):'',
      gain:[-1,0,10,99,100,101][pick(6)],advance:pick(2)===1,
      seconds:5+pick(600),cadence:[4,8,15][pick(3)]
    })
  }
  p.episodes.forEach(edit)
  function check(project){
    const inventory=[]
    const states=[{points:0,level:1,items:[]}]
    let errors=0
    for(const [i,ep] of project.episodes.entries()){
      const previous=states.at(-1)
      if(ep.use&&!inventory.includes(ep.use))errors++
      if(ep.receive){
        if(inventory.includes(ep.receive))errors++
        else inventory.push(ep.receive)
      }
      const valid=ep.gain>=0&&ep.gain<=100
      if(!valid)errors++
      const earned=previous.points+(valid?ep.gain:0)
      const promoted=ep.advance&&earned>=100
      if(ep.advance&&!promoted)errors++
      const state={points:earned-100*Number(promoted),level:previous.level+Number(promoted),items:inventory.slice()}
      states.push(state)
      const result=assess(project,i)
      assert.deepEqual(result.before,previous)
      assert.deepEqual(result.after,state)
      assert.equal(result.errors.length,errors)
      const current=context(project,i)
      assert.deepEqual(current.after,state)
      const encoded=JSON.stringify(current)
      assert.ok([...encoded.matchAll(/\[(?:event|fact|ending)-(\d+)\]/g)].every(match=>Number(match[1])<=i))
    }
    return states
  }
  check(p)
  for(let j=0;j<40;j++){
    const index=pick(p.episodes.length)
    edit(p.episodes[index],index)
  }
  const edited=check(p)
  assert.deepEqual(check(validateProject(JSON.parse(JSON.stringify(p)))),edited)
})

test('changing cadence leaves the closing direction and seed on the closing shot',()=>{
  const p=newProject(),episode=p.episodes[0]
  Object.assign(episode,{seconds:600,directions:{0:'Opening',74:'Closing'}})
  const previous=structuredClone(episode)
  const original=boardFor(p,0)
  const preview=previewTiming(episode,600,4)
  assert.deepEqual(episode,previous)
  assert.equal(preview.beforeCount,75)
  assert.equal(preview.afterCount,143)
  assert.deepEqual(preview.detached,[])
  Object.assign(episode,preview.changes)
  const last=preview.afterCount-1
  assert.equal(shotDirection(episode,74),undefined)
  assert.equal(shotDirection(episode,last),'Closing')
  assert.equal(shotId(episode,last),74)
  const revised=boardFor(p,0)
  assert.equal(revised.shotSeeds[last],original.seed+74)
  assert.equal(new Set(revised.shotSeeds).size,143)
  assert.match(revised.prompts[last],/Closing$/)
  assert.match(cueSheet(p,0),/Closing\n$/)
  assert.equal(previewTiming(episode,600,4),null)
  assert.deepEqual(boardFor(validateProject(JSON.parse(JSON.stringify(p))),0),revised)
})

test('shortening preserves the story beat and retains directions that need manual review',()=>{
  const p=newProject(),episode=p.episodes[0]
  episode.directions={0:'Open',1:'Extra opening',3:'Middle',4:'Extra closing',5:'Last',200:'Legacy hidden'}
  const before=episodePlan(episode.seconds,episode.cadence)
  const preview=previewTiming(episode,5,8)
  const after=episodePlan(5,8)
  Object.assign(episode,preview.changes)
  for(const [i,shot] of after.shots.entries()){
    const id=shotId(episode,i)
    assert.equal(shot.part,before.shots[id].part)
  }
  assert.equal(shotDirection(episode,0),'Open')
  assert.equal(shotDirection(episode,1),'Middle')
  assert.equal(shotDirection(episode,2),'Last')
  assert.deepEqual(preview.detached.map(entry=>entry.direction),['Extra opening','Extra closing','Legacy hidden'])
  assert.equal(episode.shotTiming.next,201)
  const expanded=previewTiming(episode,60,8)
  assert.deepEqual(expanded.changes.shotTiming.unmatched,preview.detached)
  assert.ok(expanded.changes.shotTiming.ids.every(id=>[0,3,5].includes(id)||id>=201))
  validateProject(p)
  episode.shotTiming.ids[1]=episode.shotTiming.ids[0]
  assert.throws(()=>validateProject(p),/รหัสช็อต/)
})
