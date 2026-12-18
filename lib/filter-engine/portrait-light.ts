// IDs and shader branches are stable across live preview and recording.
export function portraitLightMode(id?:string):number {
  switch(id){
    case 'spk-window-key':return 1
    case 'spk-satin-light':return 2
    case 'spk-shadow-fill':return 3
    case 'spk-adaptive-fill':return 4
    default:return 0
  }
}

// Positive values mean the first cheek is darker. Ignore small differences,
// crushed blacks and clipped readings. The median resists single-pixel glints.
export function cheekBalance(pixels:Uint8ClampedArray):number {
  if(pixels.length!==72)return 0
  const median=(start:number)=>{
    const samples:number[]=[]
    for(let y=0;y<3;y++)for(let x=start;x<start+3;x++){
      const i=4*(6*y+x)
      if(pixels[i+3]!==255)continue
      samples.push((.299*pixels[i]+.587*pixels[i+1]+.114*pixels[i+2])/255)
    }
    return samples.length<6?0:samples.sort((a,b)=>a-b)[Math.floor(samples.length/2)]
  }
  const a=median(0),b=median(3)
  if(Math.min(a,b)<.055||Math.max(a,b)>.975)return 0
  const delta=(b-a)/(a+b)
  return Math.sign(delta)*Math.min(1,Math.max(0,Math.abs(delta)-.035)*3)
}

export function approachBalance(current:number,target:number,elapsedMs:number):number{
  return current+(target-current)*(1-Math.exp(-Math.max(0,Math.min(elapsedMs,100))/220))
}

type Cheek={x:number;y:number}
export function sampleCheeks(ctx:CanvasRenderingContext2D,video:HTMLVideoElement,
  face:{leftBlush:Cheek;rightBlush:Cheek;width:number}):number{
  const w=video.videoWidth,h=video.videoHeight
  const side=h*face.width*.105
  if(!Number.isFinite(side)||side<5)return 0
  const l=face.leftBlush,r=face.rightBlush
  if(Math.hypot((l.x-r.x)*w,(l.y-r.y)*h)<side*2)return 0
  try{
    for(const [index,point] of [l,r].entries()){
      const x=point.x*w-side/2,y=point.y*h-side/2
      if(!Number.isFinite(x+y)||x<0||y<0||x+side>w||y+side>h)return 0
      ctx.drawImage(video,x,y,side,side,index*3,0,3,3)
    }
    return cheekBalance(ctx.getImageData(0,0,6,3).data)
  }finally{ctx.clearRect(0,0,6,3)}
}

// Use elapsed time rather than frame counts across 30/60 Hz and slow phones.
export function lightEnvelope(now:number,seen:number,since:number,ttl:number):number{
 if(![now,seen,since,ttl].every(Number.isFinite)||now<seen||since>seen||ttl<=0)return 0
 const age=now-seen
 if(age>=ttl)return 0
 const ease=(v:number)=>{const x=Math.max(0,Math.min(1,v));return x*x*(3-2*x)}
 return ease((now-since)/110)*ease((ttl-age)/Math.min(85,ttl*.35))
}

type Pose={center:Cheek;width:number}
export function discontinuousPose(before:Pose|null,after:Pose,aspect:number):boolean{
 if(!before||!(before.width>0&&after.width>0&&aspect>0))return true
 const shift=Math.hypot((before.center.x-after.center.x)*aspect,before.center.y-after.center.y)
 return shift>Math.min(before.width,after.width)*.55||
   Math.max(before.width,after.width)>Math.min(before.width,after.width)*1.6
}
