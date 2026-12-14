import {mkdtemp,rm,stat,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createReadStream} from 'node:fs'
import {pipeline} from 'node:stream/promises'
import {planVideo,episodePlan,episodeSize} from './public/plan.js'
import {renderZoom,renderTela,capabilities,execute} from './render.mjs'

import {convertModel} from './models.mjs'
import {writer,draftShots} from './writer.mjs'

const limits = 18 * 1024 * 1024
export let engines = capabilities()
let busy = false
const pending = new Map()

async function readOptions(req) {
  const headers = {'Content-Type':req.headers['content-type']}
  if (!headers['Content-Type']?.startsWith('multipart/form-data;')) throw Error()
  const parts = []
  let size = 0
  for await (const part of req) {
    size += part.length
    if (size > limits) throw Error()
    parts.push(part)
  }
  const form = await new Response(Buffer.concat(parts),{headers}).formData()
  const ratio = Number(form.get('ratio'))
  const plan = planVideo(form.get('engine'), Number(form.get('seconds')), ratio)
  const text = form.get('text')
  const budget = form.get('budget')
  const image = form.get('image')
  const status = await engines
  if (!['auto','8gb','12gb','14gb'].includes(budget) || !form.has('ratio')) throw Error()
  const format = form.get('format') || 'int8'
  let board
  if (form.has('board')) {
    const {prompts,seed,seconds,cadence,smoothing='light',resolution='native',clarity=false} = JSON.parse(form.get('board'))
    episodeSize(ratio,resolution)
    if ((resolution!=='native' && !status.upscale) || typeof clarity!=='boolean' || (clarity && !status.clarity)) throw Error()
    const schedule=episodePlan(seconds,cadence)
    if (!status.smoothModes.includes(smoothing) || plan.engine!=='tela' || cadence!==Number(form.get('seconds')) ||
        !Number.isInteger(seed) || seed<0 || seed>2000000000 ||
        !Array.isArray(prompts) || prompts.length!==schedule.shots.length ||
        prompts.some(p=>typeof p!=='string'||!p.trim()||p.length>1500||p.trimStart().startsWith('@')||p.includes('|'))) throw Error()
    board={prompts,seed,schedule,smoothing,picture:{ratio,resolution,clarity}}
  }
  if (plan.engine === 'tela') {
    if (!status.formats.includes(format) || status.telaIssue || (!board && (typeof text !== 'string' || !text.trim() || text.length > 1500))) throw Error()
  } else if (!status.mp4 || !image) throw Error()
  let png
  if (image) {
    png = Buffer.from(await image.arrayBuffer())
    if (png.subarray(0,8).toString('hex') !== '89504e470d0a1a0a' ||
        png.toString('ascii',12,16) !== 'IHDR' || png.readUInt32BE(16) !== plan.width ||
        png.readUInt32BE(20) !== plan.height) throw Error()
  }
  return {plan,text,budget,image:png,format,board}
}

const discard = dir => rm(dir,{recursive:true,force:true,maxRetries:3})
  .catch(err => console.error('Temporary video cleanup failed',err.code))

// Keep only the compressed output for a one-use, same-origin download.
function handOff(dir,size) {
  const path = '/api/video/'+crypto.randomUUID()
  const timer = setTimeout(() => {
    pending.delete(path)
    void discard(dir)
  },120000)
  timer.unref()
  pending.set(path,{dir,size,timer})
  return path
}

export async function videoRequest(req,res) {
  const fail = (status,message) => {
    res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8'})
    res.end(message)
  }
  if (req.headers['sec-fetch-site'] !== 'same-origin') return fail(403,'Forbidden')
  if (req.method === 'GET' && pending.has(req.url)) {
    const {dir,size,timer} = pending.get(req.url)
    pending.delete(req.url)
    clearTimeout(timer)
    res.writeHead(200,{'Content-Type':'video/mp4','Content-Length':size,'Cache-Control':'no-store'})
    try { await pipeline(createReadStream(join(dir,'video.mp4')),res) }
    catch { res.destroy() }
    finally { await discard(dir) }
    return
  }
  const convert=req.url==='/api/convert'
  const draft=req.url==='/api/draft' && writer
  if (req.method !== 'POST' || !(convert || draft || req.url==='/api/video')) return fail(404,'ไม่พบไฟล์วิดีโอ')
  if (busy || pending.size >= 3) return fail(409,'เครื่องกำลังประมวลผลงานอื่นอยู่ ลองอีกครั้งเมื่อเสร็จ')
  if (Number(req.headers['content-length']) > limits) return fail(413,'ไฟล์ภาพใหญ่เกินไป')
  busy = true
  const controller = new AbortController()
  res.on('close',() => controller.abort())
  let dir,heartbeat
  const report = data => {
    if (!res.destroyed) res.write(JSON.stringify(data)+'\n')
  }
  try {
    if ((convert||draft) && req.headers['content-type']!=='application/json') return fail(400,'Invalid request')
    if (draft) {
      const shots=await draftShots(req,controller.signal).catch(()=>null)
      if (!shots) return fail(502,'ตรวจสอบ Ollama และจำนวนช็อตในคำตอบ แล้วลองอีกครั้ง')
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'})
      return res.end(JSON.stringify({shots}))
    }
    const options = convert ? {} : await readOptions(req).catch(() => null)
    if (!options) return fail(400,'ตรวจสอบภาพและเครื่องมือที่เลือก')
    res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store','X-Accel-Buffering':'no'})
    heartbeat = setInterval(()=>report({}),15000)
    if (convert) {
      report({label:'กำลังตรวจ GPU และไฟล์ต้นฉบับ'})
      const converted=await convertModel(execute,controller.signal,report)
      engines=capabilities()
      const status=await engines
      if (!status.formats.includes(converted)) throw Error('Tela did not detect the converted model')
      report({converted,status})
      return
    }
    dir = await mkdtemp(join(tmpdir(),'aigen-'))
    if (options.image) await writeFile(join(dir,'source.png'),options.image)
    const render = options.plan.engine === 'tela' ? renderTela : renderZoom
    await render({...options,dir,signal:controller.signal,report})
    const {size} = await stat(join(dir,'video.mp4'))
    if (!size) throw Error('Empty video')
    await Promise.all(['source.png','prompt.txt','shots.json','clips.txt'].map(name=>rm(join(dir,name),{force:true})))
    controller.signal.throwIfAborted()
    report({file:handOff(dir,size)})
    dir = undefined
  } catch (err) {
    if (!controller.signal.aborted) {
      console.error('Video render failed',err.message)
      report({error:convert?'แปลงไม่สำเร็จ ตรวจพื้นที่ว่าง สิทธิ์เขียนไฟล์และผล tela doctor ก่อนลองใหม่':'สร้างวิดีโอไม่สำเร็จ ตรวจสอบ FFmpeg หรือรัน tela doctor สำหรับโหมด AI'})
    }
  } finally {
    clearInterval(heartbeat)
    if (dir) await discard(dir)
    busy = false
    res.end()
  }
}
