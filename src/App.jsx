import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, CaretDown, GithubLogo, MagnifyingGlass, Plus, Waveform, WaveformSlash, X } from '@phosphor-icons/react'
import { Terrain } from './Terrain'
import { Brand } from './Brand'
import { Editor, UrlActions } from './Editor'
import { byDate, examples, newRecord, owner, repo, requestArchive, site } from './archive'

const pad = n=>String(n).padStart(2,'0')
function Controls({records, drafts, tab, filter, query, search, year, pickYear}) {
  const [expanded, expand] = useState(false)
  const input=useRef()
  const years = [...new Set((tab==='draft'?drafts:records).map(r=>r.date.slice(0,4)).filter(Boolean))].sort().reverse()
  const options = [['all','全部 '+records.length],['contest','比赛'],['event','活动']]
  if (owner && drafts.length) options.push(['draft','草稿 '+drafts.length])
  return <div className="controls">
    <nav aria-label="按类型筛选">
      {options.map(([value,text])=><button type="button" aria-pressed={value===tab} key={value} onClick={()=>filter(value)}>{text}</button>)}
    </nav>
    <div className="tools">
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

function RecordRow({record:r, detail, activate, notify}) {
  return <article onPointerEnter={()=>activate(r.id)} onPointerLeave={()=>activate(null)} onFocus={()=>activate(r.id)} onBlur={()=>activate(null)}>
    <button className="rowMain" type="button" onClick={()=>detail(r)}>
      <time dateTime={r.date}>{r.date ? r.date.slice(0,7).replace('-','.'):'待定'}</time>
      <Brand record={r}/>
      <span className="info">
        <span className="rowTitle"><strong>{r.name || '未命名草稿'}</strong>{r.result && <span className="tag">{r.result}</span>}</span>
        {r.description && <span className="description">{r.description}</span>}
      </span>
    </button>
    <UrlActions record={r} notify={notify}/>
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
  const [paused,pause] = useState(()=>localStorage.getItem('trace.motion') ? localStorage.getItem('trace.motion')==='off' : matchMedia('(prefers-reduced-motion: reduce)').matches)

  function toggle() {
    localStorage.setItem('trace.motion', paused?'on':'off')
    pause(!paused)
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

  const demo = data?.published.length===0
  const records = demo ? examples : data?.published
  const drafts = data?.drafts
  const visible = useMemo(()=>{
    const list = tab==='draft'? drafts: records
    const q = query.trim().toLowerCase()
    return (list || []).filter(r=>
      (tab==='all'||tab==='draft'||tab===r.kind) &&
      (!year || r.date.startsWith(year)) &&
      (!q || [r.name,r.result,r.description,r.date,r.url].join(' ').toLowerCase().includes(q))
    ).sort(byDate)
  },[tab,query,year,records,drafts])

  function reset(filter='all') {
    search('');pickYear('');setTab(filter)
  }
  function close() {
    open(null); setMessage('');activate(null)
  }
  const detail = useCallback(r=>{
    setMessage('')
    open({initial:r,mode:'detail',draft:tab==='draft',demo:demo&&tab!=='draft'})
  },[tab,demo])
  const pickNode = useCallback(id=>{
    const r = visible.find(item=>item.id===id)
    if(r) detail(r)
  },[visible,detail])
  async function save(r,action) {
    if (busy || !owner) return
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
      reset(action==='draft'||(action==='removeDraft'&&result.drafts.length)?'draft':'all')
      notify(result.syncError?'已保存在本机，等待同步':action==='draft'?'草稿已存到本机':action==='removeDraft'?'草稿已删除':'已同步至 GitHub，展示页稍后更新')
    } catch(err) { notify(err.message) }
    finally {setBusy(false)}
  }
  const counts = records ? [records.filter(r=>r.kind==='contest').length,records.filter(r=>r.kind==='event').length,records.filter(r=>r.awarded).length] : []
  return <>
    <header className="mast">
      <button className="logo" aria-label="TRACE 首页" onClick={()=>{reset();window.scrollTo({top:0,behavior:paused?'instant':'smooth'})}}><img src="./trace.png" alt=""/>TRACE</button>
      <div className="mastActions">
        <button className="motion" aria-label={paused?'开启动效':'暂停动效'} aria-pressed={!paused} title={paused?'开启动效':'暂停动效'} onClick={toggle}>{paused?<WaveformSlash weight="light"/>:<Waveform weight="light"/>}</button>
        {owner ? <button className="add solid" disabled={!data||busy} onClick={()=>{setMessage('');open({initial:newRecord(),mode:'edit'})}}><Plus/>新增记录</button> :
          <a href={repo} target="_blank" rel="noreferrer" className="repo"><GithubLogo weight="fill"/>GitHub <ArrowUpRight/></a>}
      </div>
    </header>
    <main>
      <section className="hero" aria-labelledby="heading">
        <Terrain records={visible} paused={paused} activeId={activeId} onSelect={pickNode}/>
        <div className="heroText">
          <div className="kicker">COMPETITION ARCHIVE{demo && <span>示例数据</span>}</div>
          <h1 id="heading">参赛轨迹</h1>
          <div className="stats">{counts.map((count,i)=><span key={i}><b>{pad(count)}</b>{['场比赛','场活动','次获奖'][i]}</span>)}</div>
        </div>
      </section>
      <section className="archive" aria-label="参赛记录">
        {error?<div className="empty">{error}<button onClick={()=>location.reload()}>重新加载</button></div>:data && <>
          {data.pending && <div className="pending"><span>{data.syncError || '本机有尚未同步的公开记录'}</span><button disabled={busy} onClick={()=>save(null,'retry')}>{busy?'同步中…':'重试同步'}</button></div>}
          <Controls records={records} drafts={drafts} tab={tab} filter={value=>{if(tab==='draft'||value==='draft')reset(value);else setTab(value)}} year={year} pickYear={pickYear} query={query} search={search}/>
          {visible.map(record=><RecordRow key={record.id} record={record} detail={detail} activate={activate} notify={notify}/>)}
          {!visible.length && <div className="empty">没有符合条件的记录<button onClick={()=>reset()}>清除筛选</button></div>}
          {owner && <footer className="ownerLinks">
            <span>{demo?'正在展示示例，发布第一条记录后自动隐藏。':'本机管理模式'}</span>
            <a href={site} target="_blank" rel="noreferrer">公开展示页 <ArrowUpRight/></a>
          </footer>}
        </>}
      </section>
    </main>
    {editor && <Editor {...editor} hasPublished={data.published.some(r=>r.id===editor.initial.id)} close={close} busy={busy} notify={notify} message={message} save={save}/>}
    {!editor && message && <div className="toast" role="status">{message}</div>}
  </>
}
