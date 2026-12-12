import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, Copy, LinkSimple, PencilSimple, Trash, X } from '@phosphor-icons/react'
import { webUrl, owner } from './archive'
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
    <a className="iconBtn" href={record.url} title="打开官网" aria-label="打开官网" target="_blank" rel="noreferrer"><ArrowUpRight/></a>
  </div>
}

function RecordSummary({record,notify}) {
  return <div className="summary">
    <Brand record={record}/>
    <p className="summaryMeta">{record.kind==='contest'?'比赛':'活动'}　/　{record.date || '日期待定'}</p>
    <h3>{record.name || '未命名草稿'}</h3>
    {record.result && <span className="tag">{record.result}</span>}
    {record.description && <section><h4>项目与分工</h4><p>{record.description}</p></section>}
    {record.url && <section><h4>官网链接</h4><UrlActions record={record} notify={notify}/></section>}
  </div>
}

export function Editor({initial, mode, close, save, busy, notify, message, hasPublished, draft, demo, creating}) {
  const dialog = useRef()
  const [stage,setStage] = useState(mode)
  const [record,setRecord] = useState(initial)
  const [loading,setLoading] = useState(false)
  const [error,setError] = useState('')
  const [prior,setPrior] = useState(mode)
  const update = patch=>setRecord(r=>({...r,...patch}))
  const dirty = JSON.stringify(record)!==JSON.stringify(initial)
  const isEdit = stage==='edit'
  const official = useOfficialIcon(owner && isEdit ? cleaned() : {url:'',icon:''})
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
    dialog.current.querySelector('.drawerBody').scrollTop=0
    if (stage==='edit') dialog.current.querySelector('input[name="name"]')?.focus({preventScroll:true})
    else dialog.current.querySelector('h2').focus({preventScroll:true})
  },[stage])

  function cleaned() {
    const url = record.url.trim()
    return {...record, name:record.name.trim(), description:record.description.trim(), result:record.result.trim(), url: url && !/^[a-z][a-z\d+.-]*:/i.test(url) ? 'https://'+url : url}
  }
  function submit(preview) {
    if (loading || official.fetching || busy) return
    const data=cleaned()
    data.icon = official.icon
    if (preview && !data.name) return setError('请填写名称')
    if (preview && !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) return setError('请选择日期')
    if (data.url && !webUrl(data.url)) return setError('请填写有效的官网网址，例如 https://www.hiascend.com')
    if(!preview) return save(data,'draft')
    if (!owner) return save(data,'publish')
    setRecord(data)
    changeStage('preview')
  }
  const title = {edit: creating?'新增项目':draft?'编辑草稿':'编辑项目',detail:demo?'示例项目':draft?'草稿详情':'项目详情',preview:'发布预览',delete:draft?'删除草稿':demo?'删除示例项目':'删除项目',discard:'放弃修改？'}[stage]
  return <dialog ref={dialog} aria-labelledby="drawerTitle" onCancel={e=>{e.preventDefault();cancel()}} onClick={e=>{if(e.target===e.currentTarget)cancel()}}>
    <form className="drawer" onSubmit={e=>{e.preventDefault();if(isEdit)submit(true)}} noValidate>
      <header><h2 id="drawerTitle" tabIndex={-1}>{title}</h2>
        <button type="button" className="iconBtn close" aria-label="关闭" onClick={cancel}><X weight="light"/></button>
      </header>
      <div className="drawerBody">
        {isEdit ? <>
          <div className="segmented" role="group" aria-label="记录类型">
            {['contest','event'].map((v,i)=><button key={v} type="button" aria-pressed={record.kind===v} onClick={()=>update({kind:v})}>{i?'活动':'比赛'}</button>)}
          </div>
          <label>名称<input name="name" maxLength={150} value={record.name} onChange={e=>update({name:e.target.value})} placeholder="比赛或活动名称" required/></label>
          <div className="dateResult">
            <label>{record.kind==='contest'?'参赛':'活动'}日期<input type="date" max="9999-12-31" value={record.date} required onChange={e=>update({date:e.target.value})}/></label>
            <label>成绩（选填）<input maxLength={100} value={record.result} placeholder="如 一等奖、已结项" onChange={e=>{const result=e.target.value;update({result,awarded:/(奖|金牌|银牌|铜牌|[冠亚季]军|优胜)/.test(result)&&!/(未获|无奖|待|未得|未中)/.test(result)})}}/></label>
          </div>
          {record.result && <label className="check"><input type="checkbox" checked={record.awarded} onChange={e=>update({awarded:e.target.checked})}/>计入获奖次数</label>}
          <label>项目与分工<textarea value={record.description} maxLength={10000} onChange={e=>update({description:e.target.value})} placeholder="做了什么？团队如何分工？"/></label>
          <label>官网链接<span className="inputWrap"><LinkSimple/><input type="url" placeholder="https://（选填）" value={record.url} maxLength={4096} onBlur={()=>update({url:cleaned().url})} onChange={e=>{
            const url=e.target.value
            const prev=webUrl(record.url)
            update(prev && prev.hostname!==webUrl(url)?.hostname ? {url,icon:''} : {url})
          }}/></span></label>
          <IconField record={cleaned()} official={official} update={update} notify={notify} loading={loading} setLoading={setLoading}/>
        </> : stage==='discard'?<p>关闭后，本次未保存的修改将丢失。</p> : stage==='delete' ?
          <p>确定删除「{record.name||'未命名草稿'}」吗？{demo?'仅从这个浏览器移除，可在列表下方恢复示例。':draft ? (hasPublished?'公开版本将保留。':'此操作无法撤销。'):owner?'公开网页也会同步移除这个项目。':'仅从当前浏览器移除。发布到 GitHub 后才会更新公开页面。'}</p>
          : <>
            <RecordSummary record={record} notify={notify}/>
            {stage==='preview' && <p className="note">确认后，这条记录将提交到公开的 GitHub 仓库，并显示在展示页上。</p>}
            {stage==='detail' && demo && <p className="note">这是示例数据。保存第一个项目后，示例会自动隐藏。</p>}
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
