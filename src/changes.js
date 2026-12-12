const fields = ['id','kind','name','description','date','result','awarded','url','icon']
const same = (left,right)=>left===right || Boolean(left && right && fields.every(k=>left[k]===right[k]))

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
      if(record?.id!==id || Object.keys(record).length!==fields.length ||
        fields.some(k=>typeof record[k] !== (k==='awarded'?'boolean':'string')) ||
        (record.icon && !/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(record.icon)))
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
