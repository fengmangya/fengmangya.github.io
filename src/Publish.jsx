import {useEffect, useRef, useState} from 'react'
import {ArrowUpRight, LockSimple, X} from '@phosphor-icons/react'
import {canManage, connectOwner, site} from './github'
import {Brand} from './Brand'
import {routeOf,visibleTag} from './categories'

const createToken='https://github.com/settings/personal-access-tokens/new?name=Feng+Mang+Homepage&target_name=fengmangya&expires_in=none&contents=write'

function Panel({title, busy, close, children}) {
  const ref=useRef()
  useEffect(()=>{
    const el=ref.current
    el.showModal()
    return ()=>el.close()
  },[])
  return <dialog ref={ref} aria-labelledby="panelTitle" onCancel={e=>{e.preventDefault();if(!busy)close()}}
    onClick={e=>{if(!busy && e.target===e.currentTarget)close()}}>
    <div className="drawer">
      <header><h2 id="panelTitle">{title}</h2>
        <button className="iconBtn close" type="button" aria-label="关闭" disabled={busy} onClick={close}><X/></button>
      </header>
      {children}
    </div>
  </dialog>
}

export function Access({close, enter}) {
  const input=useRef()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const allowed=canManage(window)
  async function verify(event) {
    event.preventDefault()
    if(!allowed || busy || !input.current.value.trim()) return
    setBusy(true)
    setError('')
    const connecting=connectOwner(input.current.value)
    input.current.value=''
    let client
    try {
      client=await connecting
      if(!input.current) return client.close()
      enter(client)
    } catch(err) {
      client?.close()
      setError(err.message)
      setBusy(false)
    }
  }
  return <Panel title="管理主页" busy={busy} close={close}>
    {!allowed?<div className="drawerBody">
      <p className="note">请在个人主页中验证身份并管理公开记录。</p>
      <a className="setupLink" href={site} target="_blank" rel="noreferrer">前往个人主页 <ArrowUpRight/></a>
    </div>:<>
      <div className="drawerBody access">
        <div className="identity"><LockSimple/>仅限 @fengmangya</div>
        <p className="note">验证后就能在这里新增、修改和删除公开记录。所有访客都能看到你确认发布的内容。</p>
        <form id="verify" onSubmit={verify} autoComplete="off">
          <label>GitHub 细粒度访问令牌
            <input type="password" placeholder="github_pat_…" autoComplete="off" spellCheck="false"
              autoCapitalize="none" maxLength={255} ref={input} required disabled={busy}/>
          </label>
          {error && <div className="feedback" role="alert">{error}</div>}
          <p className="note">令牌只发给 GitHub，页面仅在当前标签页内存中使用。刷新或退出管理后需要重新输入。</p>
        </form>
        <section className="setup">
          <h3>首次使用</h3>
          <ol className="note">
            <li><a className="setupLink" href={createToken} target="_blank" rel="noreferrer">在 GitHub 创建令牌 <ArrowUpRight/></a>，有效期预选为 <strong>No expiration</strong>。</li>
            <li>选择 <strong>Only select repositories</strong>，只勾选 <strong>fengmangya.github.io</strong>。</li>
            <li>确认 <strong>Contents</strong> 为 <strong>Read and write</strong>，生成后将令牌粘贴到上方。请勿分享令牌。</li>
          </ol>
        </section>
      </div>
      <footer>
        <button type="button" className="btn" onClick={close} disabled={busy}>取消</button>
        <button type="submit" className="btn solid" form="verify" disabled={busy}>{busy?'正在验证…':'进入管理'}</button>
      </footer>
    </>}
  </Panel>
}

export function Review({data, close, busy, save, message}) {
  const [ids,select]=useState([])
  const [discard,setDiscard]=useState(false)
  return <Panel title={discard?'放弃所选改动？':'核对待发布改动'} busy={busy} close={close}>
    <div className="drawerBody">
      <p className="note">{discard?'只清除所选的浏览器改动。线上记录和草稿都会保留。':'这些是以前保存在本浏览器的改动。勾选需要发布的内容，草稿仍留在当前浏览器。'}</p>
      {data.changes.map(({before,after})=>{
        const record=after||before
        const id=record.id
        if(discard&&!ids.includes(id)) return null
        return <div className="review" key={id}>
          {!discard && <input type="checkbox" disabled={busy} aria-label={'选择 '+record.name}
            checked={ids.includes(id)} onChange={e=>select(e.target.checked?[...ids,id]:ids.filter(old=>old!==id))}/>}
          <Brand record={record}/>
          <div><span className="tag">{!after?'删除':before?'修改':'新增'}</span> {record.name}
            <p>{routeOf(record.kind).label} · {record.date}{record.endDate && ' — '+record.endDate}　{visibleTag(record)} {record.awarded && record.result?'（计入获奖）':''}</p>
            <p>{record.description}</p><p>{record.url}</p>
          </div>
        </div>
      })}
    </div>
    {message && <div className="feedback" role="alert">{message}</div>}
    <footer>
      <button type="button" className="btn" disabled={busy||!ids.length} onClick={()=>setDiscard(!discard)}>{discard?'返回':'放弃所选'}</button>
      <button type="button" className="btn solid" disabled={busy||!ids.length} onClick={()=>save(ids,discard?'discard':'review')}>
        {busy?'处理中…':discard?'确认放弃':'确认发布'+(ids.length?' · '+ids.length:'')}
      </button>
    </footer>
  </Panel>
}
