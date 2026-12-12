import { readBrowser, writeBrowser } from './browserStore'

export const owner = import.meta.env.DEV && ['localhost','127.0.0.1'].includes(location.hostname) && !new URLSearchParams(location.search).has('public')
export const repo = 'https://github.com/fengmangya/trace-archive'
export const site = 'https://fengmangya.github.io/trace-archive/'
export const examples = [
  {id:'demo-ascend', name:'昇腾黑客松', date:'2026-11-08', kind:'contest', result:'一等奖', awarded:true, description:'开发端侧实时手势识别工具', url:'https://www.hiascend.com'},
  {id:'demo-cumcm', name:'全国大学生数学建模竞赛', date:'2026-08-20', kind:'contest', result:'二等奖', awarded:true, description:'负责数据建模与可视化', url:'https://www.mcm.edu.cn'},
  {id:'demo-ospp', name:'开源之夏', date:'2026-05-15', kind:'event', result:'已结项', awarded:false, description:'为开源社区开发协作插件', url:'https://summer.ospp.ac.cn'},
]
export function newRecord() {
  const now = new Date()
  return {id: crypto.randomUUID(), kind:'contest', name:'', date:new Date(now - now.getTimezoneOffset()*60000).toISOString().slice(0,10), result:'', awarded:false, description:'', url:'', icon:''}
}
export function byDate(a,b) { return b.date.localeCompare(a.date) }

export function webUrl(raw) {
  try {
    const url = new URL(raw)
    return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url : null
  } catch { return null }
}

let publishedBase
export async function requestArchive(update) {
  if (!owner && update) return writeBrowser(publishedBase, update)
  const response = await fetch(owner ? '/__archive' : import.meta.env.DEV ? './docs/records.json' : './records.json', update ? {
    method:'POST', headers: {'Content-Type':'application/json','X-Trace':'1'}, body:JSON.stringify(update)
  } : {cache:'no-store'})
  const value = await response.json().catch(() => null)
  if (!response.ok || !value) throw new Error(value?.error || '档案读取失败，请刷新后重试')
  if (owner) return value
  publishedBase = value
  return readBrowser(value)
}

export async function readIcon(file) {
  if (file.size > 8*1024*1024) throw new Error('图片过大，请选择 8 MB 以内的图标')
  const image = new Image()
  const objectUrl = URL.createObjectURL(file)
  try {
    image.src = objectUrl
    await image.decode()
    const scale = Math.min(1, 192 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth*scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight*scale))
    const context = canvas.getContext('2d')
    context.imageSmoothingQuality = 'high'
    context.drawImage(image,0,0,canvas.width,canvas.height)
    return canvas.toDataURL('image/webp',0.94)
  } catch {
    throw new Error('无法读取这张图片，请换用 PNG、JPG 或 WebP 图标')
  } finally { URL.revokeObjectURL(objectUrl) }
}
