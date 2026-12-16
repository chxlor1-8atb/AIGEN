// Only an explicit adaptive selection overrides Tela's own VRAM default.
// Keep the model, sampler, seed, window geometry and resolution untouched.
export function chooseBudget(requested,info){
  if(requested!=='adaptive')return requested
  const free=info.vramFreeMiB
  if(!Number.isFinite(free))return 'auto'
  const reserve=Math.max(1024,Math.ceil(free/8))
  const limit=Math.floor((free-reserve)/256)*256
  if(limit<3072)throw new Error('VRAM ว่างน้อยเกินไปสำหรับงบแบบปรับอัตโนมัติ กรุณาปิดงานอื่นแล้วลองใหม่')
  return limit+'mb'
}

export function fallbackBudget(budget){
  const match=/^(\d+)(mb|gb)$/.exec(budget)
  if(!match)return
  const current=Number(match[1])*(match[2]==='gb'?1024:1)
  const reduced=Math.max(3072,Math.floor(current*0.8/256)*256)
  if(reduced<current)return reduced+'mb'
}

// A lower host ceiling can move weights to the spill directory. Leave that
// decision to Tela when the disk is unavailable or its free space is unknown.
export function hostBudget(requested,info,env=process.env){
  if(requested&&requested!=='auto')return requested
  const free=info.ramAvailableMiB
  if(env.TELA_RAM_BUDGET||!Number.isFinite(free)||free<6144||
     !info.spillWritable||!(info.spillFreeMiB>=65536))return 'auto'
  const reserve=Math.max(2048,Math.min(8192,Math.ceil(free/8)))
  return Math.floor((free-reserve)/512)*512+'mb'
}
