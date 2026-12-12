import {useEffect, useRef, useState} from 'react'
import {ArrowUpRight, X} from '@phosphor-icons/react'
import {owner, site, requestArchive} from './archive'
import {planChanges} from './changes'
import {Brand} from './Brand'
import {routeOf,visibleTag} from './categories'

const workbench = 'http://127.0.0.1:4173'
const pages = new URL(site).origin
const reviewMode = owner && location.hash === '#review' && Boolean(window.opener)

// The online page sends only unsynced project changes. The workbench does
// not send private data back, and always asks the owner to review first.
export function Publish({data,setData,notify}) {
  const child = useRef(null)
  const [status,setStatus] = useState('')
  const [plan,setPlan] = useState(null)
  const [saving,setSaving] = useState(false)
  const ref = useRef()
  const timeout = useRef()
  const received = useRef(false)
  useEffect(()=>{
    function receive(e) {
      if (!owner) {
        if(!child.current || e.source!==child.current || e.origin!==workbench) return
        if(e.data==='trace:ready') {
          clearTimeout(timeout.current)
          child.current.postMessage({type:'trace:review',changes:data.changes},workbench)
          setStatus('请在本机工作台确认发布')
        } else if(e.data==='trace:published') {
          setStatus('已提交，展示页更新后刷新即可')
          child.current=null
        }
      } else if(reviewMode && e.source===window.opener && e.origin===pages && e.data?.type==='trace:review' && !received.current) {
        received.current = true
        try {
          if (data.pending) throw new Error('请先同步本机工作台中待发布的记录。')
          const result=planChanges(data.published,e.data.changes)
          if (!result.review.length) {
            e.source.postMessage('trace:published',pages)
            return notify('这些项目已同步，无需重复发布')
          }
          setPlan(result)
        } catch(error) { notify(error.message) }
      }
    }
    window.addEventListener('message',receive)
    if(reviewMode && !received.current) window.opener.postMessage('trace:ready',pages)
    return ()=>window.removeEventListener('message',receive)
  },[data,notify,plan])
  useEffect(()=>{if(plan) ref.current.showModal()},[plan])
  useEffect(()=>()=>clearTimeout(timeout.current),[])

  function send() {
    child.current=window.open(workbench+'/#review','_blank')
    if(!child.current) return setStatus('请允许弹出本机工作台后重试')
    setStatus('正在连接本机工作台…')
    clearTimeout(timeout.current)
    timeout.current=setTimeout(()=>setStatus('请先双击「启动工作台.cmd」，再重试'),8000)
  }
  async function publish() {
    setSaving(true)
    try {
      const result = await requestArchive({published:plan.published,drafts:data.drafts,revision:data.revision,sync:true})
      setData(result)
      setPlan(null)
      if (result.pending || result.syncError) notify('已存到本机，请重试同步')
      else {
        window.opener?.postMessage('trace:published',pages)
        notify('已同步至 GitHub，展示页稍后更新')
      }
    } catch (error) {
      setPlan(null)
      notify(error.message)
    } finally {setSaving(false)}
  }
  if(!owner && data.pending) return <div className="pending">
    <span>{status || data.changes.length + ' 项改动仅当前浏览器可见'}</span>
    <button type="button" onClick={send} title="在本机工作台核对并发布改动">发布到 GitHub <ArrowUpRight size={16}/></button>
  </div>
  if(!plan) return null
  return <dialog ref={ref} aria-labelledby="publishTitle" onCancel={e=>{e.preventDefault();if(!saving)setPlan(null)}}>
    <div className="drawer">
      <header><h2 id="publishTitle">核对公开项目</h2>
        <button className="iconBtn close" aria-label="关闭" disabled={saving} onClick={()=>setPlan(null)}><X/></button>
      </header>
      <div className="drawerBody">
        <p className="note">将以下改动发布到公开仓库。草稿会留在原处。</p>
        {plan.review.map(({action,record})=><div className="review" key={record.id}>
          <Brand record={record}/>
          <div><span className="tag">{action}</span> {record.name}
            <p>{routeOf(record.kind).label} · {record.date}{record.endDate && ' — '+record.endDate}　{visibleTag(record)} {record.awarded && record.result?'（计入获奖）':''}</p>
            <p>{record.description}</p><p>{record.url}</p>
          </div>
        </div>)}
      </div>
      <footer>
        <button className="btn" onClick={()=>setPlan(null)} disabled={saving}>取消</button>
        <button className="btn solid" onClick={publish} disabled={saving}>{saving?'发布中…':'确认发布'}</button>
      </footer>
    </div>
  </dialog>
}
