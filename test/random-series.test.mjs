import test from 'node:test'
import assert from 'node:assert/strict'
import {newProject,assess,context,validateProject} from '../public/story.js'

test('seeded 120-episode replay after retiming and editing past events',()=>{
  let state=27183
  const pick=n=>((state=(Math.imul(state,1664525)+1013904223)>>>0)%n)
  const project=newProject()
  const items=[]
  let points=0,level=1
  for(const [i,e] of project.episodes.entries()){
    e.use=items.length&&pick(3)?items[pick(items.length)]:''
    e.receive=pick(3)?'token-'+i:''
    if(e.receive)items.push(e.receive)
    e.event='[event-'+i+']'
    e.seconds=5+pick(600)
    e.gain=pick(101)
    points+=e.gain
    e.advance=points>=100
    if(e.advance){points-=100;level++}
    assert.deepEqual(assess(project,i).after,{points,level,items:[...items]})
  }
  for(let pass=0;pass<20;pass++){
    const i=pick(119)
    project.episodes[i].fact='revision-'+pass
    project.episodes[i].seconds=5+pick(900)
    const restored=validateProject(JSON.parse(JSON.stringify(project)))
    const next=context(restored,i+1)
    assert.equal(next.priorEnding,'revision-'+pass)
    assert.ok(!JSON.stringify(context(restored,i)).includes('[event-'+(i+1)+']'))
    const result=assess(restored,119)
    assert.deepEqual(result.errors,[])
    assert.deepEqual(result.after,{points,level,items})
    restored.episodes[i].use='unknown'
    assert.ok(assess(restored,119).errors.length)
  }
})
