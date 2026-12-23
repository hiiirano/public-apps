import {strict as assert} from 'node:assert'
import {test} from 'node:test'
import raw from '../assets/articles.json'
import {index} from './logic'
import {decode,questionURL,findQuestion} from './local'
test('Only article commentary for the 80 quiz references is in the release',()=>{
 const refs=new Set(Object.values(index).map(q=>q.ref))
 assert.equal(refs.size,80)
 for(const [id,a] of Object.entries(raw)){
  assert.equal(Object.hasOwn(a,'plain'),refs.has(id))
  assert.ok(!('ex' in a))
 }
})
test('Deep links never contain a note, answer, extra parameters, or a hash',()=>{
 const url=questionURL('01a','https://test.invalid/q/?secret=123#id')
 assert.equal(url,'https://test.invalid/q/?q=01a')
 assert.equal(findQuestion(url),'01a')
 assert.equal(findQuestion(url+'bad'),'')
 assert.equal(findQuestion('https://test.invalid/?q=constructor'),'')
})
test('Malformed events are ignored',()=>{
 const row={kind:'star',id:'01a',at:12,uid:'test',value:'1'}
 assert.deepEqual(decode(JSON.stringify([row,null,{...row,kind:'constructor'},{...row,deck:['bad']} ])),[row])
})
