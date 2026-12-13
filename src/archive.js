import { currentDay } from './categories'
import { validatePublic } from './changes'

export const profile = 'https://github.com/fengmangya?tab=repositories'
export function newRecord(kind='contest') {
  return {id: crypto.randomUUID(), kind, name:'', date:currentDay(), endDate:'', status:'', result:'', awarded:false, description:'', url:'', icon:''}
}
export function byDate(a,b) { return b.date.localeCompare(a.date) }

export function webUrl(raw) {
  try {
    const url = new URL(raw)
    return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url : null
  } catch { return null }
}

export async function pageRecords(signal) {
  const path=import.meta.env.DEV ? './docs/records.json' : './records.json'
  const response=await fetch(path+'?v='+Math.floor(Date.now()/60000), {signal,cache:'no-store'})
  if (!response.ok) throw new Error('档案读取失败，请刷新后重试')
  return validatePublic(await response.json())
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
