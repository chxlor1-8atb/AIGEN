// Shared by the renderers and the UI. All positions are frame counts, never wall time.
export const sizes = [[1280,720],[1024,1024],[720,1280]]
const h3Sizes = [[1024,576],[768,768],[576,1024]]
export const durations = [4,8,15,30,60]

export function planVideo(engine, seconds, ratio) {
  if (!['mp4','tela'].includes(engine) || !durations.includes(seconds) ||
      ![0,1,2].includes(ratio)) throw Error('Invalid video options')
  const fps = 24
  const ai = engine === 'tela'
  // H3 uses a 17k + 5 frame grid. Each 90-frame window advances 68 frames.
  const frames = ai ? 17 * Math.round((seconds * fps - 5) / 17) + 5 : seconds * fps
  const span = ai ? 90 : 4 * fps
  const overlap = ai ? 22 : 0
  const count = 1 + Math.max(0, Math.ceil((frames - span) / (span - overlap)))
  const [width,height] = (ai ? h3Sizes : sizes)[ratio]
  return {engine, frames, fps, width, height, span, overlap, count}
}
