import {readBrowser, finishBrowser, previewBrowser, writeBrowser} from './browserStore.js'

const keyOf = change => (change.before || change.after).id
export function publicView(published) {
  return {published,drafts:[],changes:[],pending:false}
}

export function ownerView(base, storage) {
  return {...readBrowser(base, storage), base}
}

// Resolve exactly what was confirmed. In particular saving a single record
// must never flush other pending edits (including deletions) or other drafts.
export async function applyAction(client, data, action, value, {storage,fromDraft=false}={}) {
  if(!client || !data?.base) throw new Error('请先进入管理模式')
  const {base,revision}=data
  const check = previewBrowser(base,data,storage)
  if(action==='draft'||action==='removeDraft') {
    const drafts=check.drafts.filter(item=>item.id!==value.id)
    if(action==='draft') drafts.unshift(value)
    return {...writeBrowser(base,{...check,drafts},storage),base}
  }
  const options={}
  let changes
  if(action==='review' || action==='discard') {
    const selected=check.changes.filter(change=>value.includes(keyOf(change)))
    if(!selected.length || selected.length!==value.length) throw new Error('请重新核对待发布的改动')
    if(action==='discard') {
      return {...finishBrowser(base,revision,base,{discardIds:value},storage),base}
    }
    changes=selected
    options.publishedIds=value
  } else if(action==='publish' || action==='remove') {
    const id=value.id
    const pending=check.changes.find(change=>keyOf(change)===id)
    const before=pending?pending.before:base.find(r=>r.id===id) ?? null
    const after=action==='remove'?null:value
    if(!before && !after) {
      if(!pending) throw new Error('未找到要删除的项目')
      return {...finishBrowser(base,revision,base,{discardIds:[id]},storage),base}
    }
    changes=[{before,after}]
    if(pending) options.discardIds=[id]
    if(after && fromDraft) options.removeDraftIds=[id]
  } else throw new Error('未知操作')
  const nextBase=await client.publish(changes)
  try {
    return {...finishBrowser(base,revision,nextBase,options,storage), base:nextBase}
  } catch {
    // A second tab can change the local draft while GitHub is handling the
    // request. Never discard its work or report the completed write as failed.
    const warning='已更新公开主页。此浏览器的草稿或待发布记录有变化，请重新核对。'
    try {return {...ownerView(nextBase,storage),warning}}
    catch {return {...publicView(nextBase),warning}}
  }
}
