import {presetFor} from './brands.js'

const fields = ['id','kind','name','description','date','result','awarded','url','icon']
const optional = ['status','endDate']
const allowed = new Set([...fields,...optional])
const kinds = new Set(['paper','contest','project','pr','event'])
const same = (left,right)=>left===right || Boolean(left && right &&
  fields.every(k=>left[k]===right[k]) &&
  optional.every(k=>(left[k] ?? '')===(right[k] ?? '')))

function validDate(value) {
  return typeof value==='string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value
}

// The browser review and local storage endpoint accept the same schema. Older
// projects remain valid without synthesizing optional fields in stored data.
export function validRecordFields(record,draft=false) {
  return Boolean(record && typeof record==='object' && !Array.isArray(record) &&
    Object.keys(record).every(k=>allowed.has(k)) &&
    fields.every(k=>Object.hasOwn(record,k) && typeof record[k]===(k==='awarded'?'boolean':'string')) &&
    kinds.has(record.kind) &&
    ((draft && record.date==='') || validDate(record.date)) &&
    (!Object.hasOwn(record,'status') || (typeof record.status==='string' && record.status.length<=80)) &&
    (!Object.hasOwn(record,'endDate') || record.endDate==='' || validDate(record.endDate)))
}

function validIcon(icon) {
  if(!icon || presetFor(icon)) return true
  if(icon.length>274000) return false
  const match=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(icon)
  if(!match) return false
  let bytes
  try {bytes=atob(match[2])} catch {return false}
  if(bytes.length>200*1024 || btoa(bytes)!==match[2]) return false
  if(match[1]==='png') return bytes.startsWith('\x89PNG\r\n\x1a\n')
  if(match[1]==='jpeg') return bytes.startsWith('\xff\xd8\xff')
  return bytes.startsWith('RIFF') && bytes.slice(8,12)==='WEBP'
}

function validLink(raw) {
  if(!raw) return true
  if(raw.length>4096 || !/^https?:\/\//i.test(raw)) return false
  try {
    const url=new URL(raw)
    return !url.username && !url.password
  } catch {return false}
}

// Validate both downloaded records and the final document before publishing.
// Never include a field value in an error that might appear on the homepage.
export function validatePublic(records) {
  if(!Array.isArray(records)) throw new Error('公开记录列表格式有误')
  const ids=new Set()
  for(const record of records) {
    if(!validRecordFields(record)) throw new Error('请检查记录字段、类型、状态和日期')
    const {id,name,result,description,url,icon}=record
    if(!/^[\w-]{1,100}$/.test(id) || ids.has(id)) throw new Error('记录编号有误或重复')
    ids.add(id)
    if(!name.trim() || name.length>150 || result.length>100 || description.length>10000)
      throw new Error('请检查名称、奖项和项目说明的长度')
    if(!validLink(url)) throw new Error('请填写不含账号和密码的 HTTP 或 HTTPS 官网链接')
    if(!validIcon(icon)) throw new Error('请选择内置图标，或上传 200 KB 以内的 PNG、JPEG 或 WebP 图片')
  }
  const text=JSON.stringify(records,null,2)+'\n'
  if(/(?:github_pat_|gh[pours]_)[A-Za-z0-9_]{12,}/i.test(text))
    throw new Error('记录中可能含有 GitHub 令牌，请移除后重试')
  if(new TextEncoder().encode(text).length>24*1024*1024)
    throw new Error('公开记录超过 24 MB，请缩小图标')
  return records
}

// Merge against the latest public entries so another browser's edits survive.
export function planChanges(published,changes) {
  if(!Array.isArray(changes) || !changes.length) throw new Error('没有待发布的项目')
  const records = new Map(published.map(r=>[r.id,r]))
  const review = []
  const seen = new Set()
  for (const {before,after} of changes) {
    const id = (before || after)?.id
    if(!id || seen.has(id)) throw new Error('项目编号无效或重复')
    seen.add(id)
    for (const record of [before,after]) {
      if(record===null) continue
      if(record?.id!==id || !validRecordFields(record) || !validIcon(record.icon))
        throw new Error('项目格式无效')
    }
    const current=records.get(id) ?? null
    if(same(current,after)) continue
    if(!same(current,before)) throw new Error('该项目已有其他修改，请刷新主页后核对再发布。')
    if(after) records.set(id,after)
    else records.delete(id)
    review.push({record:after||before,action:!after?'删除':before?'修改':'新增'})
  }
  return {published:[...records.values()],review}
}
