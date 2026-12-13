import test from 'node:test'
import assert from 'node:assert/strict'
import {browserStorageKey, finishBrowser, previewBrowser, readBrowser, writeBrowser} from '../src/browserStore.js'

const a = {id:'a',name:'比赛',date:'2026-02-01'}
const b = {id:'b',name:'第二项'}
const c = {id:'c',name:'其他项目'}
const edit = {...a,name:'本机修改'}
const remote = {...a,name:'另一处的修改'}

function memory() {
  const store = {
    raw:null,
    getItem() { return this.raw },
    setItem(_,value) { this.raw = value },
    read(base) { return readBrowser(base,store) },
    write(base,state,patch) { return writeBrowser(base,{...state,...patch},store) },
  }
  return store
}

test('the personal homepage and its old project URL use the original browser storage key', () => {
  const site='https://fengmangya.github.io'
  for (const path of ['/','/index.html?v=1','/trace-archive','/trace-archive/','/trace-archive/index.html#review']) {
    assert.equal(browserStorageKey(new URL(path,site)),'trace.browser.v1:/trace-archive/')
  }
  assert.equal(browserStorageKey(new URL('/other/index.html',site)),'trace.browser.v1:/other/')
  assert.equal(browserStorageKey(new URL('https://other.github.io/')),'trace.browser.v1:/')
  assert.equal(browserStorageKey(new URL('http://127.0.0.1:4173/?public')),'trace.browser.v1:/')
})

test('keeps only changed items locally and leaves private drafts out of publication', () => {
  const store = memory()
  const base = [a,b]
  const drafts = store.write(base,store.read(base),{drafts:[edit]})
  assert.equal(drafts.pending,false)
  assert.deepEqual(drafts.changes,[])
  const state = store.write(base,drafts,{published:[edit,b,c]})
  assert.deepEqual(state.changes,[{before:a,after:edit},{before:null,after:c}])
  assert.equal(store.raw.includes(b.name),false)
  assert.deepEqual(store.read(base),state)
  const acknowledged = store.read([edit,c])
  assert.deepEqual(acknowledged.drafts,[edit])
  assert.equal(acknowledged.pending,false)
  assert.deepEqual(store.read([remote,b]).published,[remote,b])
})

test('preserves the common ancestor across concurrent remote edits and subsequent local writes', () => {
  const store = memory()
  store.write([a,b],store.read([a,b]),{published:[edit]})
  const base = [remote,{...b,name:'远程版本'},c]
  const state = store.read(base)
  assert.deepEqual(state.published,[edit,c])
  const later = {...edit,date:'2026-11-09'}
  const next = store.write(base,state,{published:[later,c]})
  assert.deepEqual(next.changes,[{before:a,after:later},{before:b,after:null}])
  const synced = store.read([{date:later.date,id:later.id,name:later.name},c])
  assert.equal(synced.pending,false)
  assert.deepEqual(store.read([remote,b,c]).published,[remote,b,c])
})

test('cancelling a pending addition, deletion or edit leaves no changes', () => {
  const store = memory()
  const base = [a,b]
  const next = store.write(base,store.read(base),{published:[edit,c]})
  assert.equal(next.pending,true)
  assert.deepEqual(store.write(base,next,{published:base}).changes,[])
})

test('retains a null ancestor when another writer adds a different record with the same ID', () => {
  const store = memory()
  store.write([],store.read([]),{published:[a]})
  const next = store.write([remote],store.read([remote]),{published:[edit]})
  assert.deepEqual(next.changes,[{before:null,after:edit}])
  assert.deepEqual(store.write([remote],next,{published:[]}).published,[remote])
})

test('outdated tabs and stale server revisions cannot overwrite newer records', () => {
  const store = memory()
  const first = store.read([a])
  const second = store.write([a],first,{drafts:[b]})
  assert.throws(()=>store.write([a],first,{published:[]}),/刷新/)
  assert.throws(()=>store.write([a,c],second,{published:[edit]}),/刷新/)
  assert.deepEqual(store.read([a]),second)
  assert.deepEqual(store.read([{date:a.date,name:a.name,id:a.id}]),second)
})

test('storage errors, malformed data and duplicate IDs never discard the previous state', () => {
  const store = memory()
  const state = store.read([a])
  assert.throws(()=>store.write([a],state,{published:[a,edit]}),/格式/)
  store.setItem = () => { throw new Error('full') }
  assert.throws(()=>store.write([a],state,{drafts:[edit]}),/保存失败/)
  assert.deepEqual(store.read([a]),state)
  store.raw = 'bad json'
  assert.throws(()=>store.read([a]),/格式/)
  assert.equal(store.raw,'bad json')
})

test('preview calculates the same changes as a write without touching storage or input', () => {
  const store = memory()
  const base = [a,b]
  const saved = store.write(base,store.read(base),{published:[edit,b],drafts:[c]})
  const update = {...saved,published:[remote,c],drafts:[]}
  const original = structuredClone(update)
  const raw = store.raw
  const preview = previewBrowser(base,update,{getItem:()=>raw,setItem:assert.fail})
  assert.deepEqual(update,original)
  assert.deepEqual(store.read(base),saved)
  assert.deepEqual(preview.changes,[
    {before:a,after:remote},{before:b,after:null},{before:null,after:c},
  ])
  assert.deepEqual(preview,store.write(base,saved,update))
})

test('finishing one publish preserves unrelated local changes, their ancestors and private drafts', () => {
  const store = memory()
  const base = [a,b]
  const saved = store.write(base,store.read(base),{published:[edit,c],drafts:[edit,b,c]})
  const nextBase = [{...edit,status:'',endDate:''},{...b,name:'他处已修改'}]
  const state = finishBrowser(base,saved.revision,nextBase,{publishedIds:['a'],removeDraftIds:['c']},store)
  assert.deepEqual(state.changes,[{before:b,after:null},{before:null,after:c}])
  assert.deepEqual(state.published,[nextBase[0],c])
  assert.deepEqual(state.drafts,[edit,b])
  assert.deepEqual(store.read(nextBase),state)
})

test('publishing a deletion requires the record to be gone and never deletes its private draft', () => {
  const store = memory()
  const saved = store.write([a],store.read([a]),{published:[],drafts:[edit]})
  const publish = next => finishBrowser([a],saved.revision,next,{publishedIds:['a']},store)
  assert.throws(()=>publish([remote]),/刷新/)
  assert.deepEqual(store.read([a]),saved)
  const done = publish([c])
  assert.deepEqual(done.drafts,[edit])
  assert.deepEqual(done.published,[c])
  assert.equal(done.pending,false)
  assert.deepEqual(store.read([a,c]).published,[a,c])
})

test('mismatched acknowledgements are atomic, explicit discards affect only the chosen items', () => {
  const store = memory()
  const saved = store.write([a],store.read([a]),{published:[edit,c],drafts:[b]})
  const finish = options => finishBrowser([a],saved.revision,[remote],options,store)
  assert.throws(()=>finish({publishedIds:['a'],discardIds:['c'],removeDraftIds:['b']}),/刷新/)
  assert.deepEqual(store.read([a]),saved)
  const done = finish({discardIds:['a']})
  assert.deepEqual(done.published,[remote,c])
  assert.deepEqual(done.changes,[{before:null,after:c}])
  assert.deepEqual(done.drafts,[b])
  assert.deepEqual(store.read([remote]),done)
})

test('already applied changes stay acknowledged when a later remote edit arrives', () => {
  const store = memory()
  const saved = store.write([a],store.read([a]),{published:[edit]})
  const applied = finishBrowser([a],saved.revision,[edit],{publishedIds:['a']},store)
  assert.equal(applied.pending,false)
  const again = finishBrowser([edit],applied.revision,[edit],{publishedIds:['a']},store)
  assert.deepEqual(again,applied)
  assert.deepEqual(store.read([remote]).published,[remote])
})

test('a stale tab cannot preview or acknowledge a write over a newer draft', () => {
  const store = memory()
  const saved = store.write([a],store.read([a]),{published:[edit]})
  const other = store.write([a],saved,{drafts:[remote]})
  assert.throws(()=>previewBrowser([a],saved,store),/刷新/)
  assert.throws(()=>finishBrowser([a],saved.revision,[edit],{publishedIds:['a'],removeDraftIds:['a']},store),/刷新/)
  assert.deepEqual(store.read([a]),other)
})
