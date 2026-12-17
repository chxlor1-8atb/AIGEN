import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {compilePrompt,h3Options} from '../src/h3.mjs'
import {telaArguments,finishEpisode} from '../src/render.mjs'
import {refVariants} from '../src/models.mjs'
import {longTake,episodePlan} from '../public/plan.js'

test('long take covers all 20–60 second requests without undershooting',()=>{
  for(let n=20;n<=60;n++)for(const r of [0,1,2]){
    const p=longTake(n,r)
    assert.ok(p.frames>=n*24&&p.frames<n*24+17)
    assert.equal((p.frames-5)%17,0)
    assert.equal(p.outputFrames,60*n)
    assert.ok(90+(p.count-1)*68>=p.frames && 90+(p.count-2)*68<p.frames)
  }
  for(const bad of [19,61,31.5,NaN])assert.throws(()=>longTake(bad,0))
})
test('H3 sections ordered, Thai dialogue retained exactly and reserved markup rejected',()=>{
  const data={summary:'scene',retention_analysis:'identity',subject_definitions:'actor',
    detailed_description:'[Shot 1] She turns.',non_diegetic_music:'N/A',overall_soundscape:'wind'}
  const line='ข้าได้ยินเสียงของแม่แล้ว'
  const p=compilePrompt(data,line)
  assert.ok(p.startsWith('subject_definitions:'))
  assert.ok(p.includes('<d>[Thai] '+line+'</d>'))
  assert.equal(p.split('<d>').length,2)
  assert.ok(p.split('||')[1].includes('remains silent'))
  assert.throws(()=>compilePrompt(data,'</d>'))
  assert.throws(()=>compilePrompt({...data,summary:'a || b'}))
  assert.throws(()=>compilePrompt({}))
})
test('new options require matching assets, family, format and reference image',async()=>{
  const opts=new FormData()
  for(const [k,v] of Object.entries({mode:'fl',format:'int8',budget:'auto',seed:42,seconds:30,
    ratio:0,text:'follow the character',audio:1}))opts.set(k,v)
  const caps={formats:['int8'],textEncoder:true,videoVae:true,smoothModes:['light'],audioExport:true}
  await assert.rejects(h3Options(opts,caps))
  caps.audioVae=true
  assert.equal((await h3Options(opts,caps)).plan.outputFrames,1800)
  opts.set('mode','ref')
  await assert.rejects(h3Options(opts,caps))
  caps.ref={...caps}
  await assert.rejects(h3Options(opts,caps))
  opts.set('mode','still')
  opts.set('audio','0')
  await assert.rejects(h3Options(opts,caps))
  caps.ref.imageVae=true
  assert.equal((await h3Options(opts,caps)).output,'image.png')
  opts.set('format','../other')
  await assert.rejects(h3Options(opts,caps))
  assert.match(refVariants.int8.file,/h3_ref2va_pruned_int8/)
  const args=telaArguments('dir',longTake(20,1),false,'auto','int8',true,true)
  assert.equal(args[args.indexOf('--audio')+1],'generate')
})
test('60 fps export trims the excess grid with sound, rejects missing audio',async t=>{
  if(process.env.TEST_FFMPEG!=='1')return t.skip('Run with TEST_FFMPEG=1')
  const dir=await mkdtemp(join(tmpdir(),'aigen-sound-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const file=join(dir,'video.mp4'),s=episodePlan(5)
  const finish=()=>finishEpisode(dir,s,'light',new AbortController().signal,undefined,
    {ratio:0,resolution:'native',audio:true})
  for(const sound of [false,true]){
    execFileSync('ffmpeg',['-nostdin','-v','error','-y','-f','lavfi','-i','color=size=1024x576:r=24',
      ...(sound?['-f','lavfi','-i','sine=frequency=440:sample_rate=32000']:[]),
      '-t',String((s.target+s.trim)/24),'-threads','2','-c:v','libx264',file])
    if(sound)await finish()
    else await assert.rejects(finish(),/audio/)
  }
  const streams=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries',
    'stream=codec_type,duration,nb_frames,avg_frame_rate','-of','json',file])).streams
  assert.equal(streams.length,2)
  assert.equal(streams[0].nb_frames,'300')
  assert.equal(streams[0].avg_frame_rate,'60/1')
  assert.equal(streams[1].codec_type,'audio')
  for(const track of streams)assert.ok(Math.abs(track.duration-5)<.04)
  const pcm=execFileSync('ffmpeg',['-v','error','-ss','4.8','-i',file,'-map','0:a:0','-f','s16le','-'])
  assert.ok(pcm.length>8000&&pcm.some(b=>b>0))
})
