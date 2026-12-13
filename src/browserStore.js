// Both GitHub Pages URLs share one origin. Keep the original key so old and
// new tabs see the same drafts, pending changes and revision checks.
export function browserStorageKey(location) {
  const path = (location?.pathname || '/').replace(/\/index\.html$/, '/')
  const homepage = location?.origin === 'https://fengmangya.github.io' &&
    (path === '/' || path === '/trace-archive')
  return 'trace.browser.v1:' + (homepage ? '/trace-archive/' : path)
}
const key = browserStorageKey(globalThis.location)
const conflict = '记录已在其他窗口或展示页更新，请刷新后再试'
const invalid = '记录格式有误，已保留原有数据'

function canonical(value) {
  return JSON.stringify(value, (field, item) => {
    if ((field==='status' || field==='endDate') && item==='') return undefined
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item
    return Object.fromEntries(Object.keys(item).sort().map(k => [k,item[k]]))
  })
}

function index(list) {
  if (!Array.isArray(list)) throw new Error(invalid)
  const records = new Map()
  for (const record of list) {
    if (typeof record?.id !== 'string' || !record.id || records.has(record.id)) throw new Error(invalid)
    records.set(record.id, record)
  }
  return records
}

function merge(base, changes, drafts) {
  const records = index(base)
  index(drafts)
  if (!Array.isArray(changes)) throw new Error(invalid)
  const pending = new Map()
  const seen = new Set()
  for (const change of changes) {
    const {before,after} = change || {}
    const id = (before || after)?.id
    if (typeof id !== 'string' || !id || seen.has(id) ||
        (before !== null && before?.id !== id) || (after !== null && after?.id !== id)) throw new Error(invalid)
    seen.add(id)
    const value = canonical(after)
    if (value === canonical(records.get(id) ?? null) || value === canonical(before)) continue
    pending.set(id, {before,after})
    if (after) records.set(id, after)
    else records.delete(id)
  }
  const active = [...pending.values()]
  // The revision is an in-memory comparison token, never persisted. Include the
  // base as well, so stale forms cannot turn new remote rows into deletions.
  return {
    published: [...records.values()], drafts, changes: active, pending: active.length > 0,
    revision: canonical([base,active,drafts]),
  }
}

function load(base, storage) {
  let raw
  try {
    storage ??= globalThis.localStorage
    raw = storage.getItem(key)
  } catch { throw new Error('无法读取本机记录，请允许浏览器使用本地存储') }
  let data
  try {
    data = raw == null ? {changes:[],drafts:[]} : JSON.parse(raw)
  } catch { throw new Error(invalid) }
  const state = merge(base, data?.changes, data?.drafts)
  return {storage,raw,state,pruned:state.changes.length !== data.changes.length}
}

function persist({storage,raw}, {changes,drafts}) {
  const value = JSON.stringify({changes,drafts})
  try {
    if (storage.getItem(key) !== raw) throw new Error(conflict)
    storage.setItem(key, value)
    if (storage.getItem(key) !== value) throw new Error(conflict)
  } catch (error) {
    if (error?.message === conflict) throw error
    throw new Error('浏览器保存失败，请检查存储权限和剩余空间，或缩小图标后重试')
  }
}

export function readBrowser(publishedBase, storage) {
  const snapshot = load(publishedBase, storage)
  // Persist acknowledgements so later remote edits cannot resurrect an old override.
  if (snapshot.pruned) persist(snapshot, snapshot.state)
  return snapshot.state
}

function checkedSnapshot(base, revision, storage) {
  const snapshot = load(base, storage)
  if (snapshot.state.revision !== revision) throw new Error(conflict)
  return snapshot
}

function proposedState(publishedBase, state, update) {
  const original = index(publishedBase)
  const desired = index(update.published)
  for (const {before,after} of state.changes) {
    // An unsynced addition has a null ancestor, even if the ID now exists remotely.
    original.set((before || after).id, before)
  }
  const changes = []
  for (const id of new Set([...original.keys(), ...desired.keys()])) {
    const before = original.get(id) ?? null
    const after = desired.get(id) ?? null
    if (before || after) changes.push({before,after})
  }
  return merge(publishedBase, changes, update.drafts)
}

// Online publication must leave the browser untouched until GitHub confirms it.
export function previewBrowser(publishedBase, update, storage) {
  const {state} = checkedSnapshot(publishedBase, update?.revision, storage)
  return proposedState(publishedBase, state, update)
}

export function writeBrowser(publishedBase, update, storage) {
  const snapshot = checkedSnapshot(publishedBase, update?.revision, storage)
  const next = proposedState(publishedBase, snapshot.state, update)
  persist(snapshot, next)
  return next
}

export function finishBrowser(base, revision, nextBase, {
  publishedIds = [], discardIds = [], removeDraftIds = [],
} = {}, storage) {
  const snapshot = checkedSnapshot(base, revision, storage)
  const remote = index(nextBase)
  const published = new Set(publishedIds)
  const discarded = new Set(discardIds)
  const removedDrafts = new Set(removeDraftIds)
  const changes = snapshot.state.changes.filter(({before,after}) => {
    const id = (before || after).id
    if (!published.has(id)) return !discarded.has(id)
    // A deletion is only acknowledged if the remote record is actually gone.
    if (canonical(remote.get(id) ?? null) !== canonical(after)) throw new Error(conflict)
    return false
  })
  const drafts = snapshot.state.drafts.filter(draft => !removedDrafts.has(draft.id))
  const next = merge(nextBase, changes, drafts)
  if (snapshot.pruned || next.changes.length !== snapshot.state.changes.length ||
      next.drafts.length !== snapshot.state.drafts.length) persist(snapshot, next)
  return next
}
