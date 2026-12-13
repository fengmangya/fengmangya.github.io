import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, Copy, LinkSimple, PencilSimple, Trash, X } from '@phosphor-icons/react'
import { webUrl, owner } from './archive'
import { currentDay, fieldsFor, routeOf, routes, visibleTag } from './categories'
import { Brand, IconField, useOfficialIcon } from './Brand'

export function UrlActions({record, notify}) {
  const [copied,setCopied] = useState(false)
  const link = useRef()
  const timeout = useRef(0)
  useEffect(()=>()=>clearTimeout(timeout.current),[])
  if (!webUrl(record.url)) return null
  async function copy() {
    try { await navigator.clipboard.writeText(record.url) }
    catch {
      const range = document.createRange()
      range.selectNodeContents(link.current)
      window.getSelection().removeAllRanges()
      window.getSelection().addRange(range)
      if (!document.execCommand('copy')) return notify('网址已选中，请手动复制')
      window.getSelection().removeAllRanges()
    }
    setCopied(true)
    clearTimeout(timeout.current)
    timeout.current = setTimeout(()=>setCopied(false),1800)
  }
  return <div className="urlActions">
    <a ref={link} className="url" href={record.url} target="_blank" rel="noreferrer">{record.url}</a>
    <button type="button" className="iconBtn copy" aria-label={copied?'已复制':'复制网址'} onClick={copy} title="复制网址">
      {copied ? <><Check/><span role="status">已复制</span></> : <Copy/>}
    </button>
    <a className="iconBtn" href={record.url} title={'打开'+routeOf(record.kind).link} aria-label={'打开'+routeOf(record.kind).link} target="_blank" rel="noreferrer"><ArrowUpRight/></a>
  </div>
}

function RecordSummary({record,notify}) {
  const route=routeOf(record.kind)
  const tag=visibleTag(record)
  return <div className="summary">
    <Brand record={record}/>
    <p className="summaryMeta"><span className="routeDot" style={{'--route':route.color}}/>{route.label}　/　{record.date || '日期待定'}{record.endDate && ' — '+record.endDate}</p>
    <h3>{record.name || '未命名草稿'}</h3>
    {tag && <span className="tag">{tag}</span>}
    {record.description && <section><h4>{route.work}</h4><p>{record.description}</p></section>}
    {record.url && <section><h4>{route.link}</h4><UrlActions record={record} notify={notify}/></section>}
  </div>
}

export function Editor({initial, mode, close, save, busy, notify, message, hasPublished, draft, creating}) {
  const dialog = useRef()
  const [stage,setStage] = useState(mode)
  const [record,setRecord] = useState(initial)
  const route=routeOf(record.kind)
  const [loading,setLoading] = useState(false)
  const [error,setError] = useState('')
  const [prior,setPrior] = useState(mode)
  const update = patch=>setRecord(r=>({...r,...patch}))
  const dirty = JSON.stringify(record)!==JSON.stringify(initial)
  const isEdit = stage==='edit'
  const official = useOfficialIcon(isEdit ? cleaned() : {url:'',icon:''})
  const changeStage = next => { setError(''); setStage(next) }
  const cancel = () => {
    if (busy) return
    if(stage==='delete' && prior==='delete') return close()
    if(stage==='discard' || stage==='delete') return changeStage(prior)
    if (dirty) {setPrior(stage); changeStage('discard')} else close()
  }

  useEffect(()=>{
    const el=dialog.current
    el.showModal()
    return ()=>el.close()
  },[])
  useEffect(()=>{
    dialog.current.querySelectorAll('.drawerBody, .editorFields').forEach(el=>{el.scrollTop=0})
    if (stage==='edit') dialog.current.querySelector('input[name="name"]')?.focus({preventScroll:true})
    else dialog.current.querySelector('h2').focus({preventScroll:true})
  },[stage])

  function cleaned() {
    const url = record.url.trim()
    const {result,status}=fieldsFor(record)
    return {...record,name:record.name.trim(),description:record.description.trim(),result,
      status:record.endDate && record.endDate<currentDay() ? '' : status,
      awarded:Boolean(result && record.awarded),
      url:url && !/^[a-z][a-z\d+.-]*:/i.test(url) ? 'https://'+url : url}
  }
  function submit(preview) {
    if (loading || official.fetching || busy) return
    const data=cleaned()
    data.icon = official.icon
    if (preview && !data.name) return setError('请填写名称')
    if (preview && !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) return setError('请选择日期')
    if (data.endDate && !/^\d{4}-\d{2}-\d{2}$/.test(data.endDate)) return setError('请检查结束日期')
    if (data.url && !webUrl(data.url)) return setError('请填写有效的官网网址，例如 https://www.hiascend.com')
    if(!preview) return save(data,'draft')
    if (!owner) return save(data,'publish')
    setRecord(data)
    changeStage('preview')
  }
  const title = {edit: creating?'新增项目':draft?'编辑草稿':'编辑项目',detail:draft?'草稿详情':'项目详情',preview:'发布预览',delete:draft?'删除草稿':'删除项目',discard:'放弃修改？'}[stage]
  return <dialog ref={dialog} className={isEdit?'editing':undefined} aria-labelledby="drawerTitle" onCancel={e=>{e.preventDefault();cancel()}} onClick={e=>{if(e.target===e.currentTarget)cancel()}}>
    <form className="drawer" onSubmit={e=>{e.preventDefault();if(isEdit)submit(true)}} noValidate>
      <header><h2 id="drawerTitle" tabIndex={-1}>{title}</h2>
        <button type="button" className="iconBtn close" aria-label="关闭" onClick={cancel}><X weight="light"/></button>
      </header>
      <div className="drawerBody">
        {isEdit ? <>
          <div className="editorFields">
            <div className="segmented" role="group" aria-label="记录类型">
              {routes.map(({id,label,color})=><button key={id} type="button" style={{'--route':color}} aria-pressed={record.kind===id} onClick={()=>{
                if(record.kind!==id) update({kind:id,status:route.statuses.includes(record.status)?'':record.status})
              }}><span className="routeDot"/>{label}</button>)}
            </div>
            <label>{route.name}<input name="name" maxLength={150} value={record.name} onChange={e=>update({name:e.target.value})} placeholder={'输入'+route.name} required/></label>
            <label>{route.link}<span className="inputWrap"><LinkSimple/><input type="url" placeholder="https://（选填）" value={record.url} maxLength={4096} onBlur={()=>update({url:cleaned().url})} onChange={e=>update({url:e.target.value})}/></span></label>
            <IconField record={cleaned()} official={official} update={update} notify={notify} loading={loading} setLoading={setLoading}/>
            <div className="dateResult">
              <label>记录日期<input type="date" max="9999-12-31" value={record.date} required onChange={e=>update({date:e.target.value})}/></label>
              <label>结束日期（选填）<input type="date" max="9999-12-31" value={record.endDate} onChange={e=>update({endDate:e.target.value})}/></label>
            </div>
            <div className="dateResult">
              <label>状态（选填）<input type="text" maxLength={80} value={record.status} placeholder="选择或自定义" onChange={e=>update({status:e.target.value})}/></label>
              <label>奖项（选填）<input maxLength={100} value={record.result} placeholder="未获奖可留空" onChange={e=>{
                const result=e.target.value
                update({result,awarded:Boolean(result.trim())})
              }}/></label>
            </div>
            <div className="suggestions">
              {route.statuses.map(s=><button key={s} type="button" aria-pressed={record.status===s} onClick={()=>update({status:s===record.status?'':s})}>{s}</button>)}
              {record.status && <button type="button" className="clearStatus" onClick={()=>update({status:''})}>清空状态</button>}
            </div>
            {record.result ? <label className="check"><input type="checkbox" checked={record.awarded} onChange={e=>update({awarded:e.target.checked})}/>计入获奖次数</label> :
              <p className="statusHelp">结束日期过后只显示奖项，没获奖就留空。</p>}
          </div>
          <label className="descriptionField">{route.work}<textarea value={record.description} maxLength={10000} onChange={e=>update({description:e.target.value})} placeholder="记录你做了什么（选填）"/></label>
        </> : stage==='discard'?<p>关闭后，本次未保存的修改将丢失。</p> : stage==='delete' ?
          <p>确定删除「{record.name||'未命名草稿'}」吗？{draft ? (hasPublished?'公开版本将保留。':'此操作无法撤销。'):owner?'公开网页也会同步移除这个项目。':'仅从当前浏览器移除。发布到 GitHub 后才会更新公开页面。'}</p>
          : <>
            <RecordSummary record={record} notify={notify}/>
            {stage==='preview' && <p className="note">确认后，这条记录将提交到公开的 GitHub 仓库，并显示在展示页上。</p>}
            {stage==='detail' && draft && hasPublished && <p className="note">这是本地修改稿，公开页面仍保留上一次发布的版本。</p>}
          </>}
      </div>
      {!owner && isEdit && !error && !message && <div className="localHint">保存在当前浏览器，稍后可发布到 GitHub。</div>}
      {(error || message) && <div className="feedback" role="status">{message || error}</div>}
      <footer>
        {stage==='detail' && <>
          <button type="button" className="btn delete" onClick={()=>{setPrior(stage);changeStage('delete')}}><Trash/>删除</button>
          <button type="button" className="btn solid" onClick={()=>changeStage('edit')}><PencilSimple/>编辑{draft?'草稿':'项目'}</button>
        </>}
        {isEdit && <>
          <button type="button" className="btn" disabled={busy||loading||official.fetching} onClick={()=>submit(false)}>存为草稿</button>
          <button type="submit" className="btn solid" disabled={busy||loading||official.fetching}>{owner?'预览并发布':creating||draft?'保存项目':'保存修改'} {owner?<ArrowRight/>:<Check/>}</button>
        </>}
        {stage==='preview' && <>
          <button type="button" className="btn" disabled={busy} onClick={()=>changeStage('edit')}><ArrowLeft/>继续编辑</button>
          <button type="button" className="btn solid" disabled={busy} onClick={()=>save(record,'publish')}>{busy?'发布中…':'确认发布'}<ArrowUpRight/></button>
        </>}
        {(stage==='discard'||stage==='delete') && <>
          <button type="button" className="btn" disabled={busy} onClick={()=>changeStage(prior)}>取消</button>
          <button type="button" className="btn solid" disabled={busy} onClick={()=>stage==='discard'?close():save(record,draft?'removeDraft':'remove')}>{busy?'处理中…':stage==='discard'?'放弃修改':'确认删除'}</button>
        </>}
      </footer>
    </form>
  </dialog>
}
