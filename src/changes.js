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

// Never replace the entire archive with a browser snapshot. The workbench
// may contain newer entries, or changes from another browser.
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
      if(record?.id!==id || !validRecordFields(record) ||
        (record.icon && !presetFor(record.icon) && !/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(record.icon)))
        throw new Error('项目格式无效')
    }
    const current=records.get(id) ?? null
    if(same(current,after)) continue
    if(!same(current,before)) throw new Error('「'+(before||after).name+'」已有其他修改，请先在工作台核对。')
    if(after) records.set(id,after)
    else records.delete(id)
    review.push({record:after||before,action:!after?'删除':before?'修改':'新增'})
  }
  return {published:[...records.values()],review}
}
