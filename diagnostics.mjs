// Never send raw process output, paths, prompts or command arguments to the log.
export function errorCode(error){
  if(['GPU_OOM','ENOSPC','ENOENT','EACCES','EPERM'].includes(error?.code))return error.code
  const message=String(error?.message||'')
  for(const [pattern,code] of [[/VRAM|out of memory/i,'GPU_OOM'],[/พื้นที่ว่าง|ดิสก์/,'ENOSPC'],
    [/LatentSync/,'SYNC'],[/CosyVoice/,'VOICE'],[/SDXL/,'IMAGE'],[/ไทล์/,'SCALE'],[/Ollama/,'WRITER'],
    [/Tela|โมเดล|Render exited/,'MODEL'],[/video|audio|frame|episode|ffmpeg|เฟรม/i,'MEDIA']]){
    if(pattern.test(message))return code
  }
  return 'ERROR'
}

export function errorSite(error){
  return String(error?.stack||'').match(/\/(?:render|checkpoints|queue|pipeline|models|video-api|memory|h3|writer|server|episode-files|tela-engine)\.mjs:\d+:\d+/)?.[0]
}
