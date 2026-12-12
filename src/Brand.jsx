import { useEffect, useState } from 'react'
import { GlobeHemisphereEast, Image, ArrowCounterClockwise } from '@phosphor-icons/react'
import { owner, readIcon, webUrl } from './archive'

const marks = {
  'hiascend.com': 'ascend.png',
  'mcm.edu.cn': 'cumcm.png',
  'summer.ospp.ac.cn': 'ospp.svg',
  'summer-ospp.ac.cn': 'ospp.svg',
}

function brandSource(record) {
  if (record.icon) return record.icon
  const host = webUrl(record.url)?.hostname
  if (!host) return ''
  const known = Object.keys(marks).find(key => host === key || host.endsWith('.'+key))
  return known ? './brands/'+marks[known] : ''
}

// The owner workbench also checks the icon declarations in the site's HTML.
export function useOfficialIcon(record) {
  const [found,setFound] = useState({})
  const address = webUrl(record.url.trim())
  const url = !brandSource(record) && address ? address.origin + address.pathname : ''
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
  const official=brandSource(record)
  const address=webUrl(record.url)
  const favicon= !owner && address?.protocol==='https:' && !address.port && /\.[a-z]{2,}$/.test(address.hostname)
    ? address.origin+'/favicon.ico' : ''
  const source = official || favicon
  return <span className="brand">
    {source && source!==failed ?
      <img src={source} alt="" referrerPolicy="no-referrer" onLoad={()=>report?.(record.url,true)} onError={()=>{setFailed(source);report?.(record.url,false)}}/> :
      <GlobeHemisphereEast weight="light" aria-label="暂无官网图标"/>}
  </span>
}

export function IconField({record, official, update, notify, loading, setLoading}) {
  const [match,setMatch]=useState({})
  async function choose(event) {
    const file = event.target.files[0]
    if (!file) return
    event.target.value = ''
    setLoading(true)
    try { update({icon:await readIcon(file)}) }
    catch(error) { notify(error.message) }
    finally { setLoading(false) }
  }
  const preview = {...record,icon:official.icon}
  let status = brandSource(preview) ? '已匹配官网图标' : '根据官网链接自动匹配'
  if(!owner && !brandSource(preview) && record.url) {
    status=match.url===record.url && match.ok?'已匹配官网图标':'可上传该项目的官方图标'
  }
  if (loading || official.fetching) status='正在读取图标…'
  else if (record.icon) status='已保存原彩图标'
  else if (official.failed) status='未找到图标，可手动上传'
  return <div className="iconField">
    <Brand record={preview} report={(url,ok)=>setMatch({url,ok})}/>
    <div className="iconLabel"><b>官方图标</b><small aria-live="polite">{status}</small></div>
    <label className="fileBtn">
      <Image size={19}/>{record.icon?'替换':'上传'}
      <input type="file" aria-label="上传官方图标" accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon" onChange={choose}/>
    </label>
    {record.icon && <button type="button" className="iconBtn" aria-label="恢复官网图标" title="恢复官网图标" onClick={()=>update({icon:''})}><ArrowCounterClockwise/></button>}
  </div>
}
