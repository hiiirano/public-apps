import {strict as assert} from 'node:assert'
import {test} from 'node:test'
import {analyze,index,day,packageItem,art,type Act} from './logic'
import raw from '../assets/articles.json'
const base=Date.parse('2026-12-23T13:00:00+09:00')
const start=day(base)
const deck=analyze([],start).deck
const answer:Act={uid:'a',at:base,kind:'answer',id:'01a',value:'0',deck}
test('All questions and references resolve, no private notes in exports',()=>{
 assert.equal(Object.keys(raw).length,1604)
 assert.equal(Object.keys(index).length,160)
 for(const q of Object.values(index)){
  assert.ok(Object.hasOwn(raw,q.ref)&&q.why&&q.ask&&q.title)
  assert.ok(art(q)>=-1&&art(q)<=5)
  const item=packageItem(q)
  assert.ok(!('note' in item||'last' in item||'star' in item))
  assert.ok(item.body.length<=140)
 }
})
test('JST day and stable deck across tabs',()=>{
 assert.equal(day(Date.parse('2026-12-23T14:59:59Z')),start)
 assert.equal(day(Date.parse('2026-12-23T15:00:00Z')),start+1)
 assert.equal(deck[0],'01a')
 const res=analyze([answer,answer],start)
 assert.equal(res.count,1)
 assert.deepEqual(res.deck,deck)
 assert.equal(res.answered['01a'].value,'0')
 assert.equal(res.map['01a'].next,start+3)
})
test('Retrying a wrong answer does not push it out of tomorrow',()=>{
 const bad={...answer,value:'1'}
 const xs=[bad,{...answer,deck:undefined}]
 assert.equal(analyze(xs,start).map['01a'].next,start+1)
 assert.equal(analyze([bad],start+1).deck[0],'01a')
 assert.equal(analyze(xs,start+1).due.length,1)
})
test('A private note stays in the local model only',()=>{
 const edited=analyze([answer,{...answer,kind:'note',value:'local-only text'}],start)
 assert.equal(edited.map['01a'].note,'local-only text')
 assert.ok(!JSON.stringify(packageItem(index['01a'])).includes('local-only text'))
})
test('No duplicate article in a daily set, all 160 reachable',()=>{
 const events:Act[]=[]
 for(let i=0;i<95;i++){
  const {deck}=analyze(events,start+i)
  assert.equal(deck.length,5)
  assert.equal(new Set(deck.map(id=>index[id].ref)).size,5)
  for(const id of deck)events.push({...answer,at:base+86400000*i,id,deck,value:index[id].yes?'1':'0'})
 }
 assert.equal(new Set(events.map(a=>a.id)).size,160)
})
