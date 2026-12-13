import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CaretDown, GithubLogo, LockSimple, MagnifyingGlass, Plus, PencilSimple, SignOut, Trash, X } from '@phosphor-icons/react'
import { Access, Review } from './Publish'
import { liveRecords } from './github'
import { applyAction, ownerView, publicView } from './online'
import { browserStorageKey } from './browserStore'
import { Terrain } from './Terrain'
import { Brand } from './Brand'
import { Editor, UrlActions } from './Editor'
import { byDate, newRecord, pageRecords, profile } from './archive'
import { category, currentDay, fieldsFor, ongoing, routeOf, routes, visibleTag } from './categories'

const pad = n=>String(n).padStart(2,'0')
function Controls({records, drafts, tab, filter, query, search, year, pickYear}) {
  const [expanded, expand] = useState(false)
  const input=useRef()
  const years = [...new Set((tab==='draft'?drafts:records).map(r=>r.date.slice(0,4)).filter(Boolean))].sort().reverse()
  const options = [{id:'all',label:'全部'}, ...routes]
  return <div className="controls">
    <nav aria-label="按类型筛选">
      {options.map(({id,label,color})=><button type="button" aria-pressed={id===tab} key={id} onClick={()=>filter(id)} style={{'--route':color}}>
        {color && <span className="routeDot" aria-hidden="true"/>}{label}
      </button>)}
    </nav>
    <div className="tools">
      {drafts.length>0 && <button className="draftFilter" aria-pressed={tab==='draft'} onClick={()=>filter(tab==='draft'?'all':'draft')}>草稿 {drafts.length}</button>}
      <div className={'search'+(expanded?' expanded':'')}>
        <button type="button" aria-label="搜索记录" onClick={()=>{ expand(true); input.current.focus() }}><MagnifyingGlass/><span>搜索记录</span></button>
        <input ref={input} type="search" placeholder="搜索记录" aria-label="搜索记录" onFocus={()=>expand(true)} onBlur={()=>{if(!query)expand(false)}} onKeyDown={e=>{if(e.key==='Escape'){search('');expand(false);input.current.blur()}}} value={query} onChange={e=>search(e.target.value)}/>
        {expanded && <button className="clear" type="button" aria-label="清除搜索" onMouseDown={e=>e.preventDefault()} onClick={()=>{search('');expand(false);input.current.blur()}}><X/></button>}
      </div>
      <label className="year">{year?year+' 年':'全部年份'} <CaretDown/>
        <select aria-label="年份" value={year} onChange={e=>pickYear(e.target.value)}>
          <option value="">全部年份</option>
          {years.map(y=><option value={y} key={y}>{y} 年</option>)}
        </select>
      </label>
    </div>
  </div>
}

function RecordRow({record:r, detail, activate, notify, day, managing}) {
  const route = routeOf(r.kind)
  const tag = visibleTag(r,day)
  return <article style={{'--route':route.color}} onPointerEnter={()=>activate(r.id)} onPointerLeave={()=>activate(null)} onFocus={()=>activate(r.id)} onBlur={()=>activate(null)}>
    <button className="rowMain" type="button" onClick={()=>detail(r)}>
      <span className="rowMeta"><time dateTime={r.date}>{r.date ? r.date.slice(0,7).replace('-','.'):'待定'}</time>
        <span className="rowCategory"><span className="routeDot"/>{route.label}</span>
      </span>
      <Brand record={r}/>
      <span className="info">
        <span className="rowTitle"><strong>{r.name || '未命名草稿'}</strong>{tag && <span className="tag">{tag}</span>}</span>
        {r.description && <span className="description">{r.description}</span>}
      </span>
    </button>
    <div className="actions">
      <UrlActions record={r} notify={notify}/>
      {managing && <div className="rowTools">
        <button type="button" className="iconBtn" aria-label={'编辑项目 '+(r.name||'未命名草稿')} title="编辑项目" onClick={()=>detail(r,'edit')}><PencilSimple/></button>
        <button type="button" className="iconBtn" aria-label={'删除项目 '+(r.name||'未命名草稿')} title="删除项目" onClick={()=>detail(r,'delete')}><Trash/></button>
      </div>}
    </div>
  </article>
}

function hasPendingChanges() {
  try {
    const stored=localStorage.getItem(browserStorageKey(location))
    return Boolean(stored && JSON.parse(stored)?.changes?.length)
  } catch {return false}
}

export function App() {
  const [data,setData] = useState(null)
  const manager=useRef(null)
  const managing=Boolean(data?.base)
  const [access,showAccess]=useState(false)
  const [review,showReview]=useState(false)
  const [legacyHint,hint]=useState(hasPendingChanges)
  const [error,setError] = useState('')
  const [tab,setTab] = useState('all')
  const [query,search] = useState('')
  const [year,pickYear] = useState('')
  const [editor,open] = useState(null)
  const [activeId,activate] = useState(null)
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState('')
  const timer = useRef()
  const [day,setDay] = useState(currentDay)
  useEffect(()=>{
    const refreshDay=()=>setDay(currentDay())
    const ticker=setInterval(refreshDay,60000)
    window.addEventListener('focus',refreshDay)
    return ()=>{clearInterval(ticker);window.removeEventListener('focus',refreshDay)}
  },[])
  function add() {
    if(!manager.current) return
    setMessage('')
    open({initial:newRecord(routeOf(tab).id),mode:'edit',creating:true})
  }
  const notify = useCallback(text=>{
    clearTimeout(timer.current)
    setMessage(text)
    timer.current = setTimeout(()=>setMessage(''),3400)
  },[])
  // Render Pages immediately, then prefer the current main branch while
  // Pages is rebuilding. Keep the last good view if the public API is limited.
  useEffect(()=>{
    if(managing) return
    const controller=new AbortController()
    const {signal}=controller
    let checked=0
    let available=false
    function show(list,initial) {
      if(signal.aborted || manager.current) return
      available=true
      setData(prev=>initial && prev ? prev : publicView(list))
      setError('')
    }
    async function refresh() {
      if(document.hidden || Date.now()-checked<90000) return
      const initial=checked===0
      checked=Date.now()
      try {show(await liveRecords(signal),false)} catch {
        if(initial || signal.aborted) return
        try {show(await pageRecords(signal),false)} catch { /* Retain last good view. */ }
      }
    }
    const snapshot=pageRecords(signal).then(list=>show(list,true))
    Promise.allSettled([snapshot,refresh()]).then(()=>{
      if(!available && !signal.aborted && !manager.current && !data) setError('无法读取公开记录')
    })
    const interval=setInterval(refresh,120000)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{
      controller.abort()
      clearInterval(interval)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[managing])
  useEffect(()=>{
    function leavePage() {
      manager.current?.close()
      manager.current=null
      setData(prev=>prev?.base?publicView(prev.base):prev)
      showAccess(false)
      showReview(false)
      open(null)
      setTab('all')
      setMessage('')
    }
    window.addEventListener('pagehide',leavePage)
    return ()=>{
      window.removeEventListener('pagehide',leavePage)
      manager.current?.close()
      clearTimeout(timer.current)
    }
  },[])

  const records = data?.published
  const drafts = data?.drafts
  const visible = useMemo(()=>{
    const list = tab==='draft'? drafts: records
    const q = query.trim().toLowerCase()
    return (list || []).filter(r=>
      (tab==='all'||tab==='draft'||tab===category(r.kind)) &&
      (!year || r.date.startsWith(year)) &&
      (!q || [r.name,routeOf(r.kind).label,visibleTag(r,day),r.description,r.date,r.url].join(' ').toLowerCase().includes(q))
    ).sort(byDate)
  },[tab,query,year,records,drafts,day])
  const terrainRecords=useMemo(()=>visible.map(({id,date,kind})=>({id,date,kind:category(kind)})),[visible])

  function reset(filter='all') {
    search('');pickYear('');setTab(filter)
  }
  function close() {
    open(null); setMessage('');activate(null)
  }
  const detail = useCallback((r,mode='detail')=>{
    setMessage('')
    open({initial:{...r,...fieldsFor(r),kind:category(r.kind),endDate:r.endDate||''},mode,draft:tab==='draft'})
  },[tab])
  const chooseRoute = useCallback(id=>{
    activate(null)
    setTab(current=>current===id?'all':id)
    search('');pickYear('')
  },[])
  const pickNode = useCallback(id=>{
    const r = visible.find(item=>item.id===id)
    if(r) detail(r)
  },[visible,detail])
  function enter(client) {
    const next=ownerView(client.records)
    manager.current=client
    setError('')
    showAccess(false)
    setData(next)
    reset()
    notify('已进入管理模式')
  }
  function exit() {
    manager.current?.close()
    manager.current=null
    hint(hasPendingChanges())
    setData(publicView(data.base))
    reset()
    notify('已退出管理')
  }
  async function save(r,action) {
    const client=manager.current
    if (busy || !client) return
    setBusy(true)
    setMessage('')
    clearTimeout(timer.current)
    try {
      const result=await applyAction(client,data,action,r,{fromDraft:editor?.draft})
      if(manager.current!==client) return
      if(!result.base) { client.close(); manager.current=null }
      setData(result)
      close()
      showReview(false)
      reset(action==='draft'||(action==='removeDraft'&&result.drafts.length)?'draft':
        tab==='draft'?'all':action==='publish'&&tab!=='all'?category(r.kind):tab)
      const removedLocal=action==='remove'&&!data.base.some(row=>row.id===r.id)
      notify(result.warning || (action==='draft'?'已保存到当前浏览器的草稿':action==='removeDraft'?'草稿已删除':
        action==='discard'||removedLocal?'已放弃所选改动':action==='remove'?'已从公开主页删除':'已发布到 GitHub，访客刷新后可见'))
    } catch(err) {if(manager.current===client) setMessage(err.message)}
    finally {setBusy(false)}
  }
  const counts = records ? [records.length,records.filter(r=>ongoing(r,day)).length,records.filter(r=>r.awarded&&fieldsFor(r).result).length] : []
  return <>
    <header className="mast">
      <button className="logo" aria-label="TRACE 首页" onClick={()=>{reset();window.scrollTo({top:0,behavior:'smooth'})}}><img src="./trace.png" alt=""/>TRACE</button>
      <div className="mastActions">
        <a href={profile} target="_blank" rel="noreferrer" className="repo" aria-label="枫芒的 GitHub 仓库列表" title="查看我的全部仓库"><GithubLogo weight="fill"/><span>GitHub</span></a>
        {managing ? <>
          <button type="button" className="signOut" disabled={busy} title="退出管理" aria-label="退出管理" onClick={exit}><SignOut/><span>退出管理</span></button>
          <button className="add solid" disabled={busy} onClick={add}><Plus/>新增项目</button>
        </>:<button className="add manage" onClick={()=>showAccess(true)}><LockSimple/>管理</button>}
      </div>
    </header>
    <main>
      <section className="hero" aria-labelledby="heading">
        <Terrain records={terrainRecords} activeId={activeId} onSelect={pickNode} category={tab==='draft'?'all':tab} routes={routes} onCategory={chooseRoute}/>
        <div className="heroText">
          <div className="kicker">FENG MANG</div>
          <h1 id="heading">枫芒</h1>
          <div className="stats">{counts.map((count,i)=><span key={i}><b>{pad(count)}</b>{['条记录','进行中','次获奖'][i]}</span>)}</div>
        </div>
      </section>
      <section className="archive" aria-label="个人记录">
        {error?<div className="empty">{error}<button onClick={()=>location.reload()}>重新加载</button></div>:data && <>
          {managing && data.pending && <div className="pending"><span>此浏览器有 {data.changes.length} 项旧改动待发布</span>
            <button onClick={()=>{setMessage('');showReview(true)}}>核对并发布</button></div>}
          {!managing && legacyHint && <div className="pending"><span>此浏览器有待核对的改动</span>
            <button onClick={()=>showAccess(true)}>进入管理查看</button></div>}
          <Controls records={records} drafts={drafts} tab={tab} filter={value=>{if(tab==='draft'||value==='draft')reset(value);else setTab(value)}} year={year} pickYear={pickYear} query={query} search={search}/>
          {visible.map(record=><RecordRow key={record.id} record={record} detail={detail} activate={activate} notify={notify} day={day} managing={managing}/>)}
          {!visible.length && (query||year ? <div className="empty">没有符合条件的记录<button onClick={()=>reset(tab)}>清除筛选</button></div> :
            managing?<div className="empty firstRecord"><button onClick={add}><Plus/>添加{tab==='all'?'第一条记录':routeOf(tab).label}</button></div>:
              <div className="empty">{tab==='all'?'还没有公开记录':'这个分类还没有公开记录'}</div>)}
        </>}
      </section>
    </main>
    {access && <Access close={()=>showAccess(false)} enter={enter}/>}
    {review && managing && <Review data={data} busy={busy} save={save} message={message} close={()=>{setMessage('');showReview(false)}}/>}
    {editor && <Editor {...editor} managing={managing} hasPublished={data.base?.some(r=>r.id===editor.initial.id)} close={close} busy={busy} notify={notify} message={message} save={save}/>}
    {!editor && !access && !review && message && <div className="toast" role="status">{message}</div>}
  </>
}
