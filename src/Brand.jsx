import { useEffect, useState } from 'react'
import { ArrowCounterClockwise, CaretDown, Check, GitPullRequest, GlobeHemisphereEast, Image } from '@phosphor-icons/react'
import { readIcon, webUrl } from './archive'
import { brands, isCodeHost, matchBrand, selectedBrand } from './brands'

// Link a repository to its community. A hosting platform's own favicon
// doesn't identify a project, so don't fetch it for unmatched repositories.
export function useOfficialIcon(record) {
  const [found,setFound] = useState({})
  const address = webUrl(record.url)
  const url = import.meta.env.DEV && address && !record.icon && !isCodeHost(address) && !matchBrand(address)
    ? address.origin + address.pathname : ''
  useEffect(()=>{
    if(!url) return
    const controller = new AbortController()
    const timer = setTimeout(async ()=>{
      let icon = ''
      try {
        const response=await fetch('/__icon',{method:'POST',headers:{'Content-Type':'application/json','X-Trace':'1'},body:JSON.stringify({url}), signal:controller.signal})
        if(response.ok) icon = await readIcon(await response.blob())
      } catch { /* Manual upload is available for sites without accessible icons. */ }
      if (!controller.signal.aborted) setFound({url,icon})
    },550)
    return ()=>{clearTimeout(timer);controller.abort()}
  },[url])
  return {
    icon: url && url===found.url ? found.icon : record.icon,
    fetching: Boolean(url && url!==found.url),
    failed: Boolean(url && url===found.url && !found.icon)
  }
}

export function Brand({record,report}) {
  const [failed,setFailed]=useState('')
  const address=webUrl(record.url)
  const selected=selectedBrand(record.icon,address)
  const favicon= !import.meta.env.DEV && !isCodeHost(address) && address?.protocol==='https:' && !address.port && /\.[a-z]{2,}$/.test(address.hostname)
    ? address.origin+'/favicon.ico' : ''
  const source = selected ? './brands/'+selected.file : record.icon?.startsWith('data:image/') ? record.icon : favicon
  const Placeholder = record.kind==='pr' ? GitPullRequest : GlobeHemisphereEast
  return <span className="brand">
    {source && source!==failed ?
      <img src={source} alt={selected?.name || ''} referrerPolicy="no-referrer" onLoad={()=>report?.(record.url,true)} onError={()=>{setFailed(source);report?.(record.url,false)}}/> :
      <Placeholder weight="light" aria-label="暂无社区图标"/>}
  </span>
}

export function IconField({record, official, update, notify, loading, setLoading}) {
  const [match,setMatch]=useState({})
  const [expanded,setExpanded]=useState(false)
  async function choose(event) {
    const file = event.target.files[0]
    if (!file) return
    event.target.value = ''
    setLoading(true)
    try { update({icon:await readIcon(file)}) }
    catch(error) { notify(error.message) }
    finally { setLoading(false) }
  }

  const address=webUrl(record.url)
  const selected=selectedBrand(record.icon,address)
  const options=expanded ? brands : brands.slice(0,3)
  const preview={...record,icon:official.icon}
  let status='根据链接自动匹配，也可直接选择'
  if (loading || official.fetching) status='正在读取图标…'
  else if (selected) status=(record.icon?'已选择 ':'自动匹配 · ')+selected.name
  else if (record.icon) status='已使用自定义图标'
  else if (isCodeHost(address)) status='未识别到社区，请选择或上传图标'
  else if (official.failed || (match.url===record.url && !match.ok)) status='未找到图标，可选择或上传'
  else if (official.icon || (match.url===record.url && match.ok)) status='已匹配官网图标'
  const showPreview=selected ? !options.includes(selected) : Boolean(official.icon || (!import.meta.env.DEV && address && !isCodeHost(address)))
  return <div className="iconField">
    <div className="iconHeader">
      <b>社区图标</b>
      <button type="button" aria-expanded={expanded} aria-controls="communityChoices" onClick={()=>setExpanded(!expanded)}>
        {expanded?'收起':'更多图标'}<CaretDown/>
      </button>
      <label className="fileBtn">
        <Image/>上传
        <input type="file" aria-label="上传官方图标" disabled={loading} accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon" onChange={choose}/>
      </label>
    </div>
    <div className="iconChoices" id="communityChoices" role="group" aria-label="选择社区图标">
      {options.map(brand=><button key={brand.key} type="button" aria-pressed={selected===brand} disabled={loading} onClick={()=>update({icon:brand.key})}>
        <span className="brand"><img src={'./brands/'+brand.file} alt=""/></span>
        {brand.name}
        {selected===brand && <Check weight="bold" aria-hidden="true"/>}
      </button>)}
    </div>
    <div className="iconStatus">
      {showPreview && <Brand record={preview} report={(url,ok)=>setMatch({url,ok})}/>}
      <span aria-live="polite">{status}</span>
      {record.icon && <button type="button" disabled={loading} onClick={()=>update({icon:''})}><ArrowCounterClockwise/>恢复自动匹配</button>}
    </div>
  </div>
}
