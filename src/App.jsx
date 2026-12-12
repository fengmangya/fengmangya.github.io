import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, CaretDown, GithubLogo, MagnifyingGlass, Plus, PencilSimple, Trash, X } from '@phosphor-icons/react'
import { Publish } from './Publish'
import { Terrain } from './Terrain'
import { Brand } from './Brand'
import { Editor, UrlActions } from './Editor'
import { byDate, newRecord, owner, profile, requestArchive, site } from './archive'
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

function RecordRow({record:r, detail, activate, notify, day}) {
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
      <div className="rowTools">
        <button type="button" className="iconBtn" aria-label={'编辑项目 '+(r.name||'未命名草稿')} title="编辑项目" onClick={()=>detail(r,'edit')}><PencilSimple/></button>
        <button type="button" className="iconBtn" aria-label={'删除项目 '+(r.name||'未命名草稿')} title="删除项目" onClick={()=>detail(r,'delete')}><Trash/></button>
      </div>
    </div>
  </article>
}

export function App() {
  const [data,setData] = useState(null)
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
    setMessage('')
    open({initial:newRecord(routeOf(tab).id),mode:'edit',creating:true})
  }
  const notify = useCallback(text=>{
    clearTimeout(timer.current)
    setMessage(text)
    timer.current = setTimeout(()=>setMessage(''),3400)
  },[])
  useEffect(()=>{
    let live=true
    requestArchive().then(response=>{if(live)setData(response)}).catch(e=>{if(live)setError(e.message)})
    return ()=>{ live=false; clearTimeout(timer.current) }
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
  async function save(r,action) {
    if (busy) return
    setBusy(true)
    const update = {published:data.published,drafts:data.drafts,revision:data.revision,sync:['retry','publish','remove'].includes(action)}
    if (action==='publish'||action==='remove') {
      update.published = data.published.filter(x=>x.id!==r.id)
      if(action==='publish') update.published.unshift(r)
    }
    if (action!=='retry' && action!=='remove') {
      update.drafts = data.drafts.filter(x=>x.id!==r.id)
      if(action==='draft') update.drafts.unshift(r)
    }
    try {
      const result = await requestArchive(update)
      setData(result)
      close()
      reset(action==='draft'||(action==='removeDraft'&&result.drafts.length)?'draft':
        tab==='draft'?'all':action==='publish'&&tab!=='all'?category(r.kind):tab)
      notify(result.syncError?'已保存在本机，等待同步':action==='draft'?'已保存草稿':action==='removeDraft'?'草稿已删除':
        owner?'已同步至 GitHub，展示页稍后更新':action==='remove'?'已从当前浏览器删除':'项目已保存到当前浏览器')
    } catch(err) { notify(err.message) }
    finally {setBusy(false)}
  }
  const counts = records ? [records.length,records.filter(r=>ongoing(r,day)).length,records.filter(r=>r.awarded&&fieldsFor(r).result).length] : []
  return <>
    <header className="mast">
      <button className="logo" aria-label="TRACE 首页" onClick={()=>{reset();window.scrollTo({top:0,behavior:'smooth'})}}><img src="./trace.png" alt=""/>TRACE</button>
      <div className="mastActions">
        <a href={profile} target="_blank" rel="noreferrer" className="repo" aria-label="枫芒的 GitHub 仓库列表" title="查看我的全部仓库"><GithubLogo weight="fill"/><span>GitHub</span></a>
        <button className="add solid" disabled={!data||busy} onClick={add}><Plus/>新增项目</button>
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
          {owner && data.pending && <div className="pending"><span>{data.syncError || '本机有尚未同步的公开记录'}</span><button disabled={busy} onClick={()=>save(null,'retry')}>{busy?'同步中…':'重试同步'}</button></div>}
          <Publish data={data} setData={setData} notify={notify}/>
          <Controls records={records} drafts={drafts} tab={tab} filter={value=>{if(tab==='draft'||value==='draft')reset(value);else setTab(value)}} year={year} pickYear={pickYear} query={query} search={search}/>
          {visible.map(record=><RecordRow key={record.id} record={record} detail={detail} activate={activate} notify={notify} day={day}/>)}
          {!visible.length && (query||year ? <div className="empty">没有符合条件的记录<button onClick={()=>reset(tab)}>清除筛选</button></div> :
            <div className="empty firstRecord"><button onClick={add}><Plus/>添加{tab==='all'?'第一条记录':routeOf(tab).label}</button></div>)}
          {owner && <footer className="ownerLinks">
            <span>本机管理模式</span>
            <a href={site} target="_blank" rel="noreferrer">公开展示页 <ArrowUpRight/></a>
          </footer>}
        </>}
      </section>
    </main>
    {editor && <Editor {...editor} hasPublished={data.published.some(r=>r.id===editor.initial.id)} close={close} busy={busy} notify={notify} message={message} save={save}/>}
    {!editor && message && <div className="toast" role="status">{message}</div>}
  </>
}
