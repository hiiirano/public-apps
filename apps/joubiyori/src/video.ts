import {art, type Q} from './logic'
function wrap(c:CanvasRenderingContext2D,s:string,w:number){
 const lines:string[]=[]
 let line=''
 for(const ch of s){
  if(c.measureText(line+ch).width>w&&line&&!/[、。！？）」]/.test(ch)){lines.push(line);line=''}
  line+=ch
 }
 return [...lines,line]
}
export async function record(q:Q,progress:(pct:number)=>void,signal:AbortSignal){
 if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream)throw Error('この端末は録画に対応していません。MacのChromeでお試しください。')
 const mime=['video/mp4;codecs=avc1.42E01F','video/mp4','video/webm;codecs=vp9','video/webm'].find(x=>MediaRecorder.isTypeSupported(x))
 if(!mime)throw Error('この端末では動画の保存形式を利用できません。')
 const cv=document.createElement('canvas')
 cv.width=720;cv.height=1280
 const c=cv.getContext('2d')!,k=art(q)
 const img=new Image()
 img.src=k<0?'./assets/ferry.webp':'./assets/scenes.webp'
 await img.decode()
 await document.fonts.ready
 const white='#ffffff',navy='#102f44',orange='#ffcf69'
 const fill=(x:number,y:number,w:number,h:number,col:string)=>{c.fillStyle=col;c.fillRect(x,y,w,h)}
 const font=(size:number)=>{c.font='bold '+size+'px "Hiragino Sans","Yu Gothic","Noto Sans JP",sans-serif'}
 const text=(s:string,x:number,y:number,size:number,col=navy)=>{font(size);c.fillStyle=col;c.fillText(s,x,y,610)}
 const paragraph=(s:string,top:number,sz:number,max:number)=>{
  let lines:string[]=[]
  do{font(sz);lines=wrap(c,s,574);if(lines.length*sz*1.48<max)break;sz--}while(sz>=23)
  lines.forEach((l,i)=>text(l,52,top+sz+sz*1.48*i,sz))
 }
 const duration=21,flip=10
 const draw=(t:number)=>{
  const reveal=t>=flip
  fill(0,0,720,1280,'#f6f6ef')
  fill(0,0,720,150,navy)
  text('行政書士試験   /   '+q.law,45,104,34,white)
  const crop=(x:number,y:number,w:number,h:number)=>{
    const r=Math.min(w/720,h/396)
    c.drawImage(img,x+(w-720*r)/2,y+(h-396*r)/2,720*r,396*r,0,150,720,396)
  }
  if(k<0){
    if(reveal)crop(435,805,680,390)
    else if(t<4)crop(0,0,655,366)
    else crop(52,440,666,337)
  }else{
    const w=img.naturalWidth/2,h=img.naturalHeight/3
    crop((k%2)*w+4,Math.floor(k/2)*h+4,w-8,h-8)
  }
  fill(0,546,720,112,reveal?'#0b6c65':navy)
  if(reveal)text('正解は  '+(q.yes?'○  正しい':'×  誤り'),52,619,44,white)
  else{text('○ か × か？',52,619,44,white);text(String(Math.ceil(flip-t))+' 秒',515,618,38,orange)}
  paragraph(reveal?q.why:q.ask,700,42,365)
  fill(52,1092,590,3,'#d7ddda')
  text(reveal?q.law+q.num:'条文日和　｜　今日の一問',52,1153,30,'#136460')
  text('試験学習用  ・  2026年12月23日基準',52,1197,21,'#526572')
  fill(0,0,720*t/duration,10,orange)
 }
 draw(0)
 const stream=cv.captureStream(24),chunks:Blob[]=[]
 try{
  if(signal.aborted||document.hidden)throw Error('画面を表示したままお試しください。')
  const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:2900000})
  const blob=await new Promise<Blob>((ok,fail)=>{
   let timer=0,early=false
   const stop=()=>{clearInterval(timer);document.removeEventListener('visibilitychange',cancel);signal.removeEventListener('abort',cancel);if(rec.state!=='inactive')rec.stop()}
   const cancel=()=>{early=true;stop()}
   rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
   rec.onstop=()=>early||!chunks.length?fail(Error('録画を中断しました。画面を開いたまま再試行してください。')):ok(new Blob(chunks,{type:mime.split(';')[0]}))
   rec.onerror=()=>{cancel();fail(Error('録画に失敗しました。別のブラウザでお試しください。'))}
   rec.start()
   signal.addEventListener('abort',cancel)
   document.addEventListener('visibilitychange',cancel)
   const start=performance.now()
   timer=window.setInterval(()=>{
     const t=(performance.now()-start)/1000
     draw(t);progress(Math.floor(t*100/duration))
     if(t>=duration)stop()
   },100)
  })
  return {url:URL.createObjectURL(blob),ext:mime.startsWith('video/mp4')?'mp4':'webm'}
 }finally{stream.getTracks().forEach(t=>t.stop())}
}
