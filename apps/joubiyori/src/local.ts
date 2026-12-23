import {index, type Act} from './logic'
export const KEY='joubiyori.records.v1'
export function decode(data:string):Act[]{
 const rows:unknown=JSON.parse(data)
 if(!Array.isArray(rows))throw new Error('invalid log')
 return rows.filter((a:Act)=>{
  if(!a||!Object.hasOwn(index,a.id)||!Number.isSafeInteger(a.at)||a.at<=0||typeof a.uid!=='string'||typeof a.value!=='string'||a.value.length>900)return false
  if(a.deck&&(!Array.isArray(a.deck)||a.deck.length!==5||!a.deck.includes(a.id)||new Set(a.deck).size!==5||a.deck.some(id=>!Object.hasOwn(index,id))))return false
  switch(a.kind){
   case 'star': case 'answer': return ['0','1'].includes(a.value)
   case 'note':return true
   default:return false
  }
 })
}
export function questionURL(id:string,url:string){
 if(!Object.hasOwn(index,id)) throw new Error('Unknown question')
 const loc=new URL(url)
 loc.search='';loc.hash=''
 loc.searchParams.set('q',id)
 return loc.href
}
export function findQuestion(url:string){
 const id=new URL(url).searchParams.get('q')||''
 return Object.hasOwn(index,id)?id:''
}
