/** Aggregate timing only. Never store frames, landmark positions or identity. */
export type PreviewHealth={
 fps:number
 p95Ms:number
 longGaps:number
 frames:number
 trackedPercent:number|null
 renderedPercent:number
}
export function createPreviewMeter(){
 let start=-1,last=-1,previousMedia=-1,tracked=0,rendered=0
 const gaps:number[]=[]
 function reset(){
  start=last=previousMedia=-1
  tracked=rendered=0
  gaps.length=0
 }
 function sample(now:number,mediaTime:number,face:boolean|null,filtered:boolean):PreviewHealth|null{
  if(!Number.isFinite(now)||!Number.isFinite(mediaTime))return null
  if(now<last||mediaTime<previousMedia)reset()
  if(previousMedia===mediaTime||now===last)return null
  previousMedia=mediaTime
  if(start<0){start=last=now;return null}
  const gap=now-last
  last=now
  gaps.push(gap)
  if(face)tracked++
  if(filtered)rendered++
  const elapsed=now-start
  if(elapsed<1200&&gaps.length<360)return null
  const frames=gaps.length
  gaps.sort((a,b)=>a-b)
  const result={
   fps:Math.round(1000*frames/elapsed),
   p95Ms:Math.ceil(gaps[Math.ceil(.95*frames)-1]),
   longGaps:gaps.filter(ms=>ms>=100).length,
   frames,
   trackedPercent:face===null?null:Math.round(100*tracked/frames),
   renderedPercent:Math.round(100*rendered/frames),
  }
  start=now;tracked=rendered=0;gaps.length=0
  return result
 }
 return {reset,sample}
}
