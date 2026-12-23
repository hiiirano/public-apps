'use client'
import {useState,useEffect,useRef} from 'react'
import {Copy,Download,Film,Link2,Check} from 'lucide-react'
import {packageItem,type Q,type Act} from './logic'
import {questionURL} from './local'
import {record} from './video'
export function download(name:string,payload:unknown){
 const a=document.createElement('a')
 a.download=name;a.href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}))
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000)
}
export type SaveIt=(kind:Act['kind'],id:string,value:string,deck?:string[])=>Promise<boolean>
function Clip({q}:{q:Q}){
 const [n,setN]=useState(-1),[msg,setMsg]=useState(''),[video,setVideo]=useState<{url:string,ext:string}>()
 const active=useRef<AbortController|null>(null)
 useEffect(()=>()=>{active.current?.abort()},[])
 useEffect(()=>()=>{if(video)URL.revokeObjectURL(video.url)},[video])
 async function run(){
  active.current=new AbortController()
  setMsg('');setN(0)
  try{setVideo(await record(q,setN,active.current.signal))}
  catch(e){setMsg(e instanceof Error?e.message:'この端末では書き出せません。')}
  finally{setN(-1)}
 }
 return <div className="clip">{video?<><video src={video.url} controls playsInline/><a download={'rokuho-'+q.id+'.'+video.ext} className="primary" href={video.url}><Download/>動画を保存（{video.ext.toUpperCase()}）</a></>:<><button className="primary" disabled={n>=0} onClick={run}><Film/>{n>=0?'書き出し中　'+n+'%':'ショートを作る'}</button>
 <small>{n<0?'縦型・21秒・字幕のみ。端末内で作成します。':'この画面を開いたままお待ちください。'}</small>{n>=0&&<button onClick={()=>active.current?.abort()}>中断</button>}</>}{msg&&<p role="alert">{msg}</p>}</div>
}
export function ShareLink({q}:{q:Q}){
 const [copied,setCopied]=useState(false),[fallback,setFallback]=useState('')
 const link=questionURL(q.id,window.location.href)
 async function copy(){
  try{await navigator.clipboard.writeText(link);setCopied(true);setTimeout(()=>setCopied(false),2600)}
  catch{setFallback(link)}
 }
 return <div><button className="text" onClick={copy}>{copied?<><Check/>コピーしました</>:<><Link2/>問題のリンクをコピー</>}</button>
 {fallback&&<input readOnly value={fallback} aria-label="問題のリンク" onFocus={e=>e.target.select()}/>}</div>
}
export function Share({q}:{q:Q}){
 const [msg,setMsg]=useState('')
 const it=packageItem(q)
 async function copy(text:string,name:string){
  try{await navigator.clipboard.writeText(text);setMsg(name+'をコピーしました')}
  catch{setMsg('本文を選択してコピーしてください。')}
 }
 return <details><summary>この問題をショート動画にする</summary>
 <div className="stack share">
 <Clip q={q}/>
 <details><summary>動画と一緒に使える投稿文</summary>
 <p className="preserve">{it.body}</p>
 <button className="text" onClick={()=>copy(it.body,'X用の本文')}><Copy/>X用の本文</button>
 <p className="preserve">{it.title}<br/>{it.description}</p>
 <button className="text" onClick={()=>copy(it.title+'\n\n'+it.description,'YouTube用の原稿')}><Copy/>YouTube用の原稿</button><small role="status">{msg}</small>
 </details>
 <small>作成と保存はこの端末内で行います。メモや成績は動画に入りません。</small>
 </div></details>
}
