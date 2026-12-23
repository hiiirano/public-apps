import qs from './questions.json'
export type Q=(typeof qs)[number]
export type Article={l:number,n:string,h:string,plain?:string,body:string}
export type Act={kind:'answer'|'note'|'star',id:string,at:number,uid:string,value:string,deck?:string[]}
export type RecordQ={count:number,wins:number,level:number,next:number,last:number,wrong:boolean,star:boolean,note:string}
export const index=Object.fromEntries(qs.map(q=>[q.id,q])) as Record<string,Q>
export const day=(at:number)=>Math.floor((at+32400000)/86400000)
export function date(d:number){return new Date(d*86400000).toISOString().slice(0,10)}
export function analyze(log:Act[],today:number){
 const map:Record<string,RecordQ>={},daily:Record<number,number>={},answered:Record<string,Act>={}
 let count=0,wins=0,deck:string[]=[]
 for(const q of qs)map[q.id]={count:0,wins:0,level:0,next:0,last:0,wrong:false,star:false,note:''}
 for(const a of log){
  const v=map[a.id]
  if(!v)continue
  if(a.kind==='answer'){
   const ok=index[a.id].yes===(a.value==='1'),d=day(a.at)
   if(a.deck&&d===today&&answered[a.id])continue
   v.wrong=!ok;v.count++; count++
   if(ok){v.wins++;wins++}
   const sameDay=v.count>1&&day(v.last)===d
   v.level=ok?(sameDay?v.level:Math.min(5,v.level+1)):0
   v.next=d+[1,3,7,14,30,60][v.level];v.last=a.at
   daily[d]=(daily[d]||0)+1
   if(d===today&&a.deck){
    if(deck.length===0)deck=a.deck
    if(deck.includes(a.id)&&!answered[a.id])answered[a.id]=a
   }
  }else if(a.kind==='star')v.star=a.value==='1'
  else if(a.kind==='note')v.note=a.value
 }
 const due=qs.filter(q=>map[q.id].count>0&&map[q.id].next<=today).sort((a,b)=>Number(map[b.id].wrong)-Number(map[a.id].wrong)||map[a.id].next-map[b.id].next)
 if(!deck.length){
  const picks:Q[]=[]
  const add=(q?:Q)=>{if(q&&picks.length<5&&!picks.some(it=>it.ref===q.ref))picks.push(q)}
  for(const q of due){if(picks.length===3)break;add(q)}
  const unseen=qs.filter(q=>!map[q.id].count).sort((a,b)=>a.id[2].localeCompare(b.id[2]))
  const cycle=[0,1,2,3,4]
  const offset=Object.keys(daily).length%5
  for(const i of [...cycle.slice(offset),...cycle.slice(0,offset)]){
    add(unseen.find(q=>q.i===i&&!picks.some(p=>p.ref===q.ref)))
    if(picks.length===5)break
  }
  for(const q of [...unseen,...due,...qs.slice().sort((a,b)=>map[a.id].last-map[b.id].last)])add(q)
  deck=picks.map(q=>q.id)
 }
 return {map,deck,answered,count,wins,daily,due}
}
export function wording(q:Q){return '【行政書士試験｜'+q.law+'】○か×か？\n\n'+q.ask+'\n\n答えは動画で。\n#行政書士試験 #勉強垢'}
export function packageItem(q:Q){
 return {id:q.id,title:q.title+'｜'+q.law+q.num+' #行政書士試験 #Shorts',body:wording(q),description:q.ask+'\n\n根拠　'+q.law+q.num+'（2026年12月23日基準）\n試験学習用のオリジナル問題です。',ask:q.ask,answer:q.yes?'○':'×',why:q.why,ref:q.law+q.num,topic:q.title,subject:q.i,baseDate:'2026-12-23'}
}
export function art(q:Q){
 if(['0-31','0-32'].includes(q.ref))return -1
 return q.i===0&&(Number(q.ref.split('-')[1])>=95||['04','05','07','08'].includes(q.id.slice(0,2)))?5:q.i
}
