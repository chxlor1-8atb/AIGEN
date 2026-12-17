import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {planVideo,durations} from '../public/plan.js'
import {telaArguments,renderZoom} from '../src/render.mjs'

test('bounded schedules cover the timeline, including partial final chunks',()=>{
  for (const engine of ['mp4','tela']) {
    for (const seconds of durations) {
      const p = planVideo(engine,seconds,0)
      assert.ok(p.span <= 96)
      const capacity = p.span + (p.count-1)*(p.span-p.overlap)
      assert.ok(capacity >= p.frames)
      assert.ok(capacity-(p.span-p.overlap) < p.frames)
      if (engine === 'tela') {
        assert.equal((p.frames-5)%17,0)
        assert.ok(Math.abs(p.frames-24*seconds) <= 8)
      } else assert.equal(p.frames,24*seconds)
    }
  }
  assert.equal(planVideo('mp4',30,1).count,8)
  assert.equal(planVideo('tela',30,2).count,11)
  assert.throws(()=>planVideo('tela',600,0))
  assert.throws(()=>planVideo('mp4',8,3))
  assert.throws(()=>planVideo('other',8,0))
})

test('one H3 INT8 render, pinned overlap, optional opening image and VRAM cap',()=>{
  const plan = planVideo('tela',8,2)
  const args = telaArguments('video work',plan,true,'14gb')
  const param = key => args[args.indexOf(key)+1]
  assert.equal(args[0],'render')
  assert.match(param('--checkpoint'),/fl2va_pruned_int8_convrot/)
  assert.equal(param('--frames'),'192')
  assert.equal(param('--size'),'576x1024')
  assert.equal(param('--window-frames'),'90')
  assert.equal(param('--window-overlap'),'22')
  assert.equal(param('--window-blend'),'pin')
  assert.equal(param('--cfg'),'1.0')
  assert.equal(param('--vram-budget'),'14gb')
  assert.equal(param('--first-frame'),join('video work','source.png'))
  assert.equal(param('--prompt'),'@'+join('video work','prompt.txt'))
  assert.equal(param('-o'),join('video work','video.mp4'))
  const text = telaArguments('work',plan,false,'auto')
  assert.ok(!text.includes('--first-frame') && !text.includes('--vram-budget'))
})

test('cancelled jobs never start the next encoder', async()=>{
  const signal = AbortSignal.abort()
  await assert.rejects(renderZoom({dir:tmpdir(),plan:planVideo('mp4',8,0),signal,report:()=>{}}),
    {name:'AbortError'})
})

test('FFmpeg joins short chunks without a camera reset, missing frames or timestamp gaps', async t=>{
  if (process.env.TEST_FFMPEG !== '1') return t.skip('Run with TEST_FFMPEG=1 and FFmpeg + ffprobe')
  const dir = await mkdtemp(join(tmpdir(),'studio-check-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const plan = planVideo('mp4',15,0)
  // A small test chart cuts test time without changing the temporal path.
  execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','testsrc2=size=320x180',
    '-frames:v','1','-threads','1',join(dir,'source.png')])
  const events = []
  await renderZoom({dir,plan,signal:new AbortController().signal,report:e=>events.push(e)})
  const clip = join(dir,'video.mp4')
  const probe = JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries',
    'stream=codec_name,avg_frame_rate,duration:frame=best_effort_timestamp_time','-of','json',clip]))
  assert.equal(probe.streams.length,1)
  assert.equal(probe.streams[0].codec_name,'h264')
  assert.equal(probe.streams[0].avg_frame_rate,'24/1')
  assert.equal(Number(probe.streams[0].duration),15)
  assert.equal(probe.frames.length,360)
  probe.frames.forEach((f,i)=>assert.ok(Math.abs(f.best_effort_timestamp_time-i/24)<0.00001))
  assert.equal(events.at(-1).fraction,1)
  assert.ok(events.every((e,i)=>i===0 || e.fraction>=events[i-1].fraction))
  // A reset would cause a large difference in luminance between adjacent frames.
  execFileSync('ffmpeg',['-loglevel','error','-i',clip,'-vf',
    'signalstats,metadata=print:key=lavfi.signalstats.YDIF:file=diff.txt','-f','null','-'],{cwd:dir})
  const delta = [...(await readFile(join(dir,'diff.txt'),'utf8')).matchAll(/YDIF=(.+)/g)].map(m=>Number(m[1]))
  for (const i of [96,192,288]) assert.ok(delta[i] > 0 && delta[i] < 5,'seam '+i+' difference '+delta[i])
})
