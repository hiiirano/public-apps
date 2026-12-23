'use client'
import {useState,useEffect,useRef,useMemo} from 'react'
import {BookOpen,NotebookPen,RotateCcw,Bookmark,Check,CircleHelp,Search,ExternalLink,Download,Circle,X,CalendarDays,BookMarked,Flame,LibraryBig,PartyPopper} from 'lucide-react'
import qs from './questions.json'
import {day,date,index,analyze,art,type Article,type Act,type Q} from './logic'
import {Share,ShareLink,download,type SaveIt} from './notes'
import {KEY,decode,findQuestion} from './local'
const names=['民法','行政手続法','日本国憲法','商法','会社法']
const laws=['129AC0000000089','405AC0000000088','321CONSTITUTION','132AC0000000048','417AC0000000086']
const tabs=['今日の5問','問題一覧','条文検索','学習ノート']
const icons=[BookOpen,RotateCcw,LibraryBig,NotebookPen]
const filters=['すべて','復習する','間違えた','保存済み','未回答']
const fmt=(d:number)=>Number(date(d).slice(5,7))+'月'+Number(date(d).slice(8))+'日'
const week=(d:number)=>'木金土日月火水'[d%7]
const num=(n:string)=>'第'+n.replace(/^(\d+)/,'$1条')
const normalize=(s:string)=>s.normalize('NFKC').replace(/\s/g,'').replace(/日本国憲法/g,'憲法').replace(/第?(\d+)条/g,'$1')
function Scene({q}:{q:Q}){
 const k=art(q)
 return k===-1?<div className="scene ferry" role="img" aria-label="手を振って船に乗る男性。沈没した船と波間に浮かぶ赤い帽子。"><div/><div/></div>:<div className="scene" aria-hidden><img alt="" src="./assets/scenes.webp" style={{left:(k%2)*-100+'%',transform:'translateY('+(-100/6-Math.floor(k/2)*100/3)+'%)'}}/></div>
}
function ArticleBox({item,close,open,quiz}:{item:Article,close:()=>void,open:(ref:string)=>void,quiz:(id:string)=>void}){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const el=ref.current!;el.showModal();return()=>el.close()},[])
 const key=item.l+'-'+item.n
 return <dialog ref={ref} onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}><section className="stack">
 <div className="spread"><strong>{names[item.l]} {num(item.n)}</strong><button aria-label="閉じる" onClick={close} className="icon"><X/></button></div>
 {item.h&&<h2>{item.h}</h2>}{item.plain&&<div className="info"><b>かみくだくと</b><p>{item.plain}</p></div>}
 <div><b>条文</b><p className="preserve original">{item.body}</p></div>
 <a className="text" href={'https://laws.e-gov.go.jp/law/'+laws[item.l]+'#Mp-At_'+item.n.replaceAll('の','_')} target="_blank" rel="noreferrer">e-Govで原文を確認<ExternalLink/></a>
 {key==='0-31'&&<button className="secondary" onClick={()=>open('0-30')}>関連する民法第30条を読む</button>}
 {key==='0-30'&&<button className="secondary" onClick={()=>open('0-31')}>関連する民法第31条を読む</button>}
 {qs.filter(q=>q.ref===key).map(q=><button key={q.id} className="listRow" onClick={()=>quiz(q.id)}><div>{q.title} {q.id.endsWith('a')?'①':'②'} を解く</div><BookMarked/></button>)}
 <small>e-Gov法令検索の本文を抜粋・整形（2026年12月23日基準）。解説はAI生成・専門家未監修です。</small></section></dialog>
}
function Memo({q,note,save,busy}:{q:Q,note:string,save:SaveIt,busy:boolean}){
 const [s,set]=useState(note)
 return <details open={!!note}><summary>自分用メモ{note?'（保存済み）':''}</summary><textarea rows={3} value={s} onChange={e=>set(e.target.value)} placeholder="次に迷いそうなポイントを書き留める" maxLength={900}/><button className="text" disabled={busy||s===note} onClick={()=>save('note',q.id,s)}>メモを保存</button></details>
}
function Help({close}:{close:()=>void}){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const el=ref.current!;el.showModal();return()=>el.close()},[])
 return <dialog ref={ref} onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}><section className="stack">
 <div className="spread"><h2>条文日和の使い方</h2><button aria-label="閉じる" onClick={close} className="icon"><X/></button></div>
 <div><b>まずは○か×を選ぶ</b><p>解説を読んだら「条文を読む」で根拠を確認できます。気になる問題は右上のしおりで保存してください。</p></div>
 <div><b>間違えた問題は翌日もう一度</b><p>「今日の5問」に復習を最大3問含めます。残りは「問題一覧」の「復習する」から。正解した問題は3、7、14、30、60日と間隔を空けます。日付は日本時間です。</p></div>
 <div><b>学習範囲</b><p>民法総則・行政手続法・憲法・商法・会社法からオリジナル160問。試験範囲の一部を扱います。検索できる1,604条のうち、出題対象の80条には平易な解説を付けました。</p></div>
 <div><b>記録はこのブラウザだけに保存</b><p>ログインは不要です。別の端末とは同期しません。サイトデータを消すと記録も消えます。共有端末でのメモに個人情報を含めないでください。</p></div>
 <div><b>出典と注意事項</b><p><a className="text" href="https://laws.e-gov.go.jp/" target="_blank" rel="noreferrer">e-Gov法令検索<ExternalLink/></a>の法令本文を学習用に抜粋・整形しました。2026年12月23日基準。設問・解説・挿絵の制作にAIを使用しています。専門家の監修は受けていません。受験年度の法令と最新の原文を確認してください。</p></div>
 <a href="https://mujinline.com/" className="secondary" rel="noreferrer" target="_blank">無人ラインの他のアプリ<ExternalLink/></a>
 </section></dialog>
}
export default function Home(){
 const [log,setLog]=useState<Act[]>([]),[today,setToday]=useState(0),[synced,setSynced]=useState(false),[busy,setBusy]=useState(false),[err,error]=useState('')
 const [articles,setArticles]=useState<Record<string,Article>>({}),[selected,select]=useState(''),[aid,open]=useState(''),[tab,setTab]=useState(0)
 const [extra,exercise]=useState(''),[result,grade]=useState(''),[law,scope]=useState(-1),[input,search]=useState(''),[filter,choose]=useState(0),[limit,more]=useState(24)
 const [help,setHelp]=useState(false),[commented,comment]=useState(false),[limited,limitStorage]=useState(false)
 const model=useMemo(()=>analyze(log,today),[log,today])
 const {map,deck,daily,answered,wins,count,due}=model
 const done=Object.keys(answered).length,score=deck.filter(id=>answered[id]&&index[id].yes===(answered[id].value==='1')).length
 const next=deck.find(id=>!answered[id])||''
 const focus=extra||(selected==='end'&&!next?'':deck.includes(selected)?selected:next)
 const q=index[focus],r=map[focus]
 const value=extra?result:answered[focus]?.value,ok=q&&q.yes===(value==='1')
 const key=normalize(input)
 const fits=(i:number,s:string)=>(law===-1||law===i)&&(!key||normalize(s).includes(key))
 const found=useMemo(()=>{
  if(tab!==2)return []
  const numeric=key.match(/^(民法|行政手続法|憲法|商法|会社法)?(\d+(?:の\d+)*)$/)
  return Object.entries(articles).filter(([,a])=>{
   if((law!==-1&&law!==a.l)||(commented&&!a.plain))return false
   if(numeric)return (!numeric[1]||numeric[1]===normalize(names[a.l]))&&numeric[2]===a.n
   return !key||normalize(names[a.l]+num(a.n)+a.h+a.body+(a.plain||'')).includes(key)
  })
 },[articles,key,law,tab,commented])
 const list=qs.filter(q=>[true,due.includes(q),map[q.id].wrong,map[q.id].star,!map[q.id].count][filter]&&fits(q.i,q.law+q.num+q.title+q.ask+map[q.id].note)).sort((a,b)=>filter===1?map[a.id].next-map[b.id].next:0)
 const nextExtra=list.find(t=>t.id!==focus&&(!map[t.id].last||day(map[t.id].last)<today))
 const saved=qs.filter(t=>map[t.id].note||map[t.id].star).sort((a,b)=>map[b.id].last-map[a.id].last)
 let streak=0
 for(let i=today-(daily[today]?0:1);daily[i];i--)streak++
 function load(){
  try{setLog(decode(localStorage.getItem(KEY)||'[]'))}catch{limitStorage(true)}
  setSynced(true)
 }
 async function texts(){
  try{
   const res=await fetch('./assets/articles.json')
   if(!res.ok)throw Error()
   const db=await res.json()
   if(Object.keys(db).length!==1604)throw Error()
   setArticles(db);error('')
  }catch{error('条文を取得できませんでした。問題は続けて解けます。')}
 }
 useEffect(()=>{
  const clock=()=>setToday(day(Date.now()))
  function route(){
   const id=findQuestion(location.href)
   if(id){setTab(1);exercise(id);grade('');select('');open('')}
   else{setTab(0);exercise('');grade('');select('');open('')}
  }
  const initial=window.setTimeout(()=>{clock();load();route();texts()},0)
  const update=(ev:StorageEvent)=>{if(ev.key===KEY||!ev.key)load()}
  const id=window.setInterval(clock,30000)
  window.addEventListener('storage',update)
  window.addEventListener('popstate',route)
  return()=>{clearTimeout(initial);clearInterval(id);window.removeEventListener('storage',update);window.removeEventListener('popstate',route)}
 },[])
 const save:SaveIt=async(kind,id,value,items)=>{
  if(busy||!synced)return false
  setBusy(true)
  const a:Act={uid:Date.now()+'-'+Math.random().toString(36).slice(2),kind,id,value,at:Date.now(),deck:items}
  const nextLog=[...log,a]
  setLog(nextLog)
  if(!limited){
   try{localStorage.setItem(KEY,JSON.stringify(nextLog))}catch{limitStorage(true)}
  }
  setBusy(false);return true
 }
 function dropLink(){if(location.search)history.replaceState(null,'',location.pathname)}
 const top=()=>window.scrollTo({top:0,behavior:'instant'})
 function go(n:number){
  dropLink();comment(false);setTab(n);exercise('');grade('');select('');open('');scope(-1);search('');choose(0);more(24);top()
 }
 function practice(id:string){dropLink();open('');setTab(1);grade('');exercise(id);top()}
 function todayQuiz(id:string){dropLink();setTab(0);select(id);exercise('');grade('');top()}
 function review(k:number){go(1);choose(k)}
 async function answer(yes:boolean){
  const v=yes?'1':'0'
  if(value||!q)return
  if(day(Date.now())!==today){setToday(day(Date.now()));select('');return}
  if(!extra)select(focus)
  if(await save('answer',focus,v,extra?undefined:deck)){if(extra)grade(v);setTimeout(()=>document.getElementById('feedback')?.scrollIntoView({block:'nearest',behavior:'smooth'}),100)}
 }
 const side=<aside className="stack">
 <section className="panel stats">
 <div className="spread"><h2>学習記録</h2><span className="streak"><Flame/>{streak}日連続</span></div>
 <div className="week">{Array.from({length:7},(_,i)=>{const d=today-6+i;return <div key={d} className={d===today?'now':''}><small>{week(d)}</small><span className={daily[d]?'hit':''} title={fmt(d)+'　'+(daily[d]||0)+'問'}>{daily[d]?<Check/>:Number(date(d).slice(8))}</span></div>})}</div>
 <div className="totals"><div><small>累計回答</small><b>{count}</b> 問</div><div><small>正答率</small><b>{count?Math.round(wins/count*100):'–'}</b> %</div><button onClick={()=>review(1)}><small>要復習</small><b>{due.length}</b> 問</button></div>
 </section>
 <section className="panel order"><h2>今日の出題</h2>{deck.map((id,i)=>{const j=index[id],a=answered[id],yes=a&&j.yes===(a.value==='1');return <button className={'outlineRow '+(id===focus?'active':'')} key={id} onClick={()=>todayQuiz(id)}>
 <span className={'number '+(a?(yes?'good':'bad'):'')}>{a?(yes?<Check/>:<X/>):String(i+1).padStart(2,'0')}</span><div><small>{j.law}</small>{j.title}</div>{id===focus&&<span className="activeDot"/>}</button>})}</section>
 </aside>
 const nav=<nav>{tabs.map((label,i)=>{const Icon=icons[i];return <button className={i===tab?'on':''} key={i} onClick={()=>go(i)}><Icon/>{label}{i===1&&!!due.length&&<sup>{due.length}</sup>}</button>})}</nav>
 return <>
 <header><div className="container"><button className="brand" onClick={()=>go(0)}><img src="./assets/favicon.svg" alt=""/><span>条文日和<small>行政書士試験</small></span></button>{nav}
 <button className="sync" onClick={()=>setHelp(true)}><CircleHelp/>使い方</button></div></header>
 <main className="container">
 {help&&<Help close={()=>setHelp(false)}/>}
 {limited&&<div role="status" className="notice">保存が使えないため、記録はこの画面を閉じると消えます。</div>}
 {err&&<div className="notice spread" role="alert">{err}<button onClick={()=>texts()}>再読込</button></div>}
 {!today||(!synced&&!err)?<section className="loading">学習記録を読み込んでいます…</section>:<>
 <div className="heading spread"><div className="row"><h1>{extra?'一問チャレンジ':tabs[tab]}</h1>{tab===0&&<span className="today"><CalendarDays/>{fmt(today)}（{week(today)}）</span>}</div>
 {tab===0&&<div className="progress"><div>{deck.map(id=><span key={id} className={answered[id]?'filled':id===focus?'current':''}/>)}</div><b>{done} / 5</b></div>}
 {extra&&<button className="text" onClick={()=>{dropLink();exercise('');grade('')}}>一覧に戻る</button>}</div>
 {(tab===0||extra)&&<div className="grid">
 {q?<section className="panel quiz">
 <div className="quizhead spread"><div className="row"><strong>{extra?'○×':'Q.'+String(deck.indexOf(focus)+1).padStart(2,'0')}</strong><span className="tag">{q.law}</span><b>{q.title}</b></div>
 <button className={'icon '+(r.star?'saved':'')} aria-label={r.star?'保存を解除':'問題を保存'} aria-pressed={r.star} disabled={busy||!synced} onClick={()=>save('star',focus,r.star?'0':'1')}><Bookmark fill={r.star?'currentColor':'none'}/></button></div>
 <Scene q={q}/>
 <div className="question"><p>{q.ask}</p>
 {!value?<div className="vote"><button className="true" disabled={busy||!synced} onClick={()=>answer(true)}><Circle/>正しい</button><button className="false" disabled={busy||!synced} onClick={()=>answer(false)}><X/>誤り</button></div>:
 <div className="stack" id="feedback"><div className={'feedback '+(ok?'good':'bad')} role="status"><strong>{ok?'正解！':'不正解'}　答えは {q.yes?'○':'×'}</strong><p>{q.why}</p>
 <button className="text" disabled={!articles[q.ref]} onClick={()=>open(q.ref)}><BookOpen/>{q.law}{q.num}を読む</button></div>
 <div className="spread"><small>次の復習　{fmt(r.next)}</small><button className="primary" onClick={()=>extra?(nextExtra?practice(nextExtra.id):go(1)):todayQuiz(next||'end')}>{extra?(nextExtra?'次の問題':'一覧に戻る'):next?'次の問題':'今日の結果を見る'}</button></div>
 <div className="spread wrap"><ShareLink key={q.id} q={q}/>{q.ref==='0-31'&&<button className="text" disabled={!articles['0-30']} onClick={()=>open('0-30')}>民法第30条</button>}</div>
 <Memo key={q.id} q={q} save={save} note={r.note} busy={busy}/><Share q={q} key={q.id+"-share"}/></div>}
 </div></section>:<section className="panel finish stack"><PartyPopper/><h2>今日の5問、おつかれさま！</h2><b>5問中 {score}問正解</b><p>不正解は翌日、正解は3・7・14・30・60日後の順で復習に入ります。</p>{due.length>0&&<button className="secondary" onClick={()=>review(1)}>今日の復習を続ける（残り{due.length}問）</button>}<button className="primary" onClick={()=>review(score===5?4:2)}>{score===5?'ほかの問題に挑戦':'間違えた問題を復習'}</button><button className="text" onClick={()=>go(3)}>学習ノートを開く</button></section>}
 {side}</div>}
 {(tab===1&&!extra||tab===2)&&<section className="panel stack library">
 <div className="find"><Search/><input value={input} onChange={e=>{search(e.target.value);more(24)}} placeholder={tab===1?'問題・メモを検索':'例　民法31条、失踪、取締役'} aria-label="検索"/></div>
 <div className="row wrap">{['全科目',...names].map((s,i)=><button className={'pill '+(law===i-1?'picked':'')} key={s} onClick={()=>{scope(i-1);more(24)}}>{s}</button>)}</div>
 {tab===1&&<div className="row wrap">{filters.map((s,i)=><button key={s} className={'pill '+(filter===i?'picked':'')} onClick={()=>{choose(i);more(24)}}>{s}</button>)}</div>}
 {tab===2&&<label className="row"><input type="checkbox" checked={commented} onChange={e=>{comment(e.target.checked);more(24)}}/>解説と問題がある80条に絞る</label>}
 <div className="spread"><small>{tab===1?list.length+' / 160 問　オリジナル○×問題':found.length.toLocaleString()+' / 1,604 条　法令本文'}</small>{tab===1&&<button className="text" onClick={()=>go(3)}><NotebookPen/>ノート</button>}</div>
 {tab===1?<div>{!list.length&&<p>{filter===1?'今日の復習はありません。':'該当する問題はありません。'}</p>}{list.slice(0,limit).map(t=>{const m=map[t.id];return <button className="listRow" key={t.id} onClick={()=>practice(t.id)}><div><small>{t.law} {t.num}</small><b>{t.title} {t.id.endsWith('a')?'①':'②'}</b>{m.star&&<Bookmark size={16}/>}</div><small>{m.count?(m.wrong?'前回 ×':'前回 ○')+'　'+fmt(m.next)+' 復習':'未回答'}</small></button>})}</div>:
 <div>{!found.length&&<p>{Object.keys(articles).length?'該当する条文はありません。':'条文を読み込んでいます…'}</p>}{found.slice(0,limit).map(([id,a])=><button className="listRow" key={id} onClick={()=>open(id)}><div><b>{names[a.l]} {num(a.n)}　{a.h}</b><span>{a.plain?<><b className="green">解説　</b>{a.plain}</>:a.body.slice(0,128)}</span></div><BookOpen/></button>)}</div>}
 {limit<(tab===1?list:found).length&&<button className="secondary" onClick={()=>more(limit+24)}>さらに表示</button>}
 </section>}
 {tab===3&&<section className="panel stack library">
 <div className="spread"><h2>しおりとメモ</h2><small>このブラウザに保存</small></div>
 {!saved.length&&<div className="stack empty"><Bookmark/><p>問題の右上にあるしおりを押すと、ここに残せます。解答後の自分用メモもここで読み返せます。</p><button className="primary" onClick={()=>go(0)}>今日の5問へ</button></div>}
 {saved.map(t=><div key={t.id} className="note"><div className="spread"><div><small>{t.law} {t.num}</small><b>{t.title} {t.id.endsWith('a')?'①':'②'}</b></div><button className={'icon '+(map[t.id].star?'saved':'')} aria-label="しおりの切り替え" aria-pressed={map[t.id].star} onClick={()=>save('star',t.id,map[t.id].star?'0':'1')}><Bookmark fill={map[t.id].star?'currentColor':'none'}/></button></div>
 {map[t.id].note&&<p className="preserve">{map[t.id].note}</p>}
 <div className="row wrap"><button className="text" onClick={()=>practice(t.id)}>この問題を解く</button><button className="text" disabled={!articles[t.ref]} onClick={()=>open(t.ref)}><BookOpen/>条文を読む</button></div></div>)}
 {count>0&&<button className="secondary" onClick={()=>download('study-'+date(today)+'.json',log)}><Download/>メモを含む学習記録を保存</button>}
 </section>}
 {aid&&articles[aid]&&<ArticleBox key={aid} item={articles[aid]} close={()=>open('')} quiz={practice} open={open}/>}
 </>}
 </main>
 <footer className="container"><a href="https://mujinline.com/" target="_blank" rel="noreferrer">無人ライン</a>　｜　登録不要・記録はこのブラウザ内のみ<br/>2026年12月23日基準。<a href="https://laws.e-gov.go.jp/" target="_blank" rel="noreferrer">e-Gov法令検索</a>の本文を抜粋・整形。AI解説は専門家未監修です。</footer>
 </>
}
