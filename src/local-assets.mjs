import {fileURLToPath} from 'node:url'
import {mkdir,rename,rm,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'

export async function voiceReference(req){
  const slot=req.headers['x-aigen-voice']??'0'
  if(!/^[0-6]$/.test(slot))throw Error('เลือกช่องเสียง 0–6')
  const size=Number(req.headers['content-length'])
  if(!Number.isSafeInteger(size)||size<44||size>16*1024*1024)throw Error('ใช้ WAV ขนาดไม่เกิน 16 MiB')
  const voiceText=decodeURIComponent(req.headers['x-aigen-transcript']||'').trim()
  if(!voiceText||voiceText.length>500)throw Error('ใส่ข้อความที่ตรงกับเสียงอ้างอิง')
  const chunks=[]
  for await(const chunk of req)chunks.push(chunk)
  const wav=Buffer.concat(chunks)
  if(wav.toString('ascii',0,4)!=='RIFF'||wav.toString('ascii',8,12)!=='WAVE')throw Error('ไฟล์ต้องเป็น WAV')
  const root=fileURLToPath(new URL('../runtime/reference/',import.meta.url))
  await mkdir(root,{recursive:true})
  const voiceWav=join(root,randomUUID()+'.wav')
  const settings=join(root,slot==='0'?'settings.json':'voice-'+slot+'.json')
  const {readFile}=await import('node:fs/promises')
  const old=await readFile(settings,'utf8').then(JSON.parse).catch(()=>null)
  await writeFile(voiceWav,wav,{flag:'wx',mode:0o600})
  try{
    await writeFile(settings+'.tmp',JSON.stringify({voiceWav,voiceText}),{mode:0o600})
    await rename(settings+'.tmp',settings)
  }catch(e){await rm(voiceWav,{force:true});throw e}
  if(old?.voiceWav?.startsWith(root)&&/^[a-f0-9-]{36}\.wav$/.test(old.voiceWav.slice(root.length)))
    await rm(old.voiceWav,{force:true}).catch(()=>{})
}
