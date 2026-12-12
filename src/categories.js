export const routes = [
  {id:'paper', label:'论文', color:'#81c7ff', peak:'发表', name:'论文标题', link:'论文链接', work:'研究内容与贡献', statuses:['撰写中','已投稿','审稿中','已录用','已发表']},
  {id:'contest', label:'竞赛/活动', color:'#ff966b', peak:'完赛', name:'竞赛或活动名称', link:'官网链接', work:'项目与分工', statuses:['已报名','备赛中','参赛中','进行中']},
  {id:'project', label:'项目', color:'#65e6ba', peak:'上线', name:'项目名称', link:'项目链接', work:'项目介绍与分工', statuses:['开发中','测试中','已上线','维护中']},
  {id:'pr', label:'PR', color:'#c2a0ff', peak:'合并', name:'PR 标题', link:'PR 链接', work:'改动与贡献', statuses:['草拟中','已提交','评审中','已合并']},
]
export const category = kind => kind==='event' ? 'contest' : kind
export const routeOf = kind => routes.find(route=>route.id===category(kind)) || routes[1]
export const currentDay = (d=new Date())=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)

const emptyText = /^(?:(?:已)?(?:结束|完赛|完成|结项|收官)|未获奖(?:项)?|未得奖|未中奖|无(?:奖(?:项)?)?|暂无(?:奖项)?|没有(?:获奖|奖项)?|未获名次|未获奖项|none|n\/a|[-—]+)[。！!]?$/i
function label(value) {
  const text=value?.trim() || ''
  return emptyText.test(text) ? '' : text
}

// Older archives used result for both an award and a progress note.
export function fieldsFor(record) {
  const result = label(record.result)
  const legacy = !record.awarded && record.status == null && !record.endDate && !looksLikeAward(result)
  return {
    status:label(record.status ?? (legacy ? result : '')),
    result:legacy ? '' : result
  }
}
export function looksLikeAward(text) {
  return Boolean(label(text) && /(奖|金牌|银牌|铜牌|[冠亚季]军|优胜|名次|第.+名|top\s*\d+)/i.test(text) && !/(未获|无奖|待|未得|未中)/.test(text))
}
export function visibleTag(record,day=currentDay()) {
  const {status,result}=fieldsFor(record)
  if(result) return result
  return record.endDate && record.endDate<day ? '' : status
}
export function ongoing(record,day=currentDay()) {
  const {status,result}=fieldsFor(record)
  return !result && Boolean(status) && (!record.endDate || record.endDate>=day) && !/^(已发表|已合并|已上线|已录用|已关闭|已归档)$/.test(status)
}
