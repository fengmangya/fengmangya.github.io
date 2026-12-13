import test from 'node:test'
import assert from 'node:assert/strict'
import {ownerView,publicView,applyAction} from '../src/online.js'
import {writeBrowser} from '../src/browserStore.js'
import {planChanges,validatePublic} from '../src/changes.js'

const a={id:'a',name:'论文',kind:'paper',description:'',date:'2026-12-13',icon:'',url:'',result:'',awarded:false}
const b={...a,id:'b',name:'竞赛',kind:'contest'}
const c={...a,id:'c',name:'项目',kind:'project'}
const draft={...a,name:'未发表稿'}
function fixture(start) {
  let online=start
  const storage={raw:null,getItem(){return this.raw},setItem(_,v){this.raw=v}}
  const client={
    async publish(changes) {
      online=validatePublic(planChanges(online,changes).published)
      return online
    }
  }
  return {
    client,storage,
    login:()=>ownerView(online,storage),
    guest:()=>publicView(online),
    act:(data,action,value,options)=>applyAction(client,data,action,value,{storage,...options})
  }
}

test('only signed-in owners can change records, guests see confirmed changes without any local overlays',async()=>{
  const t=fixture([])
  await assert.rejects(t.act(t.guest(),'publish',a),/管理/)
  await assert.rejects(applyAction(null,t.login(),'publish',a,{storage:t.storage}),/管理/)
  const local=await t.act(t.login(),'draft',draft)
  assert.deepEqual(t.guest().published,[])
  assert.deepEqual(t.guest().drafts,[])
  const posted=await t.act(local,'publish',a,{fromDraft:true})
  assert.deepEqual(posted.drafts,[])
  assert.deepEqual(t.guest().published,[a])
  const updated=await t.act(posted,'publish',{...a,name:'新版'})
  assert.equal(t.guest().published[0].name,'新版')
  await t.act(updated,'remove',a)
  assert.deepEqual(t.guest().published,[])
})
test('explicitly picking older browser changes publishes only those rows, not other edits or drafts',async()=>{
  const t=fixture([a,b])
  writeBrowser([a,b],{...t.login(),published:[{...a,name:'暂存'},c],drafts:[draft]},t.storage)
  const old=t.login()
  assert.deepEqual(t.guest().published,[a,b])
  const partial=await t.act(old,'review',['b','c'])
  assert.deepEqual(t.guest().published,[a,c])
  assert.deepEqual(partial.changes.map(x=>x.after.name),['暂存'])
  const keep=await t.act(partial,'discard',['a'])
  assert.deepEqual(keep.drafts,[draft])
  assert.deepEqual(keep.published,[a,c])
  assert.equal(keep.pending,false)
})
test('direct edits supersede just one legacy edit, preserving separate drafts and pending deletions',async()=>{
  const t=fixture([a,b])
  writeBrowser([a,b],{...t.login(),published:[{...a,name:'本地版本'}],drafts:[draft]},t.storage)
  const state=await t.act(t.login(),'publish',{...a,name:'公开版本'})
  assert.deepEqual(t.guest().published,[{...a,name:'公开版本'},b])
  assert.deepEqual(state.drafts,[draft])
  assert.deepEqual(state.changes,[{before:b,after:null}])
})
test('failed writes leave drafts intact and private, stale local tabs cannot trigger a request',async()=>{
  const t=fixture([a])
  const old=t.login()
  const pending=await t.act(old,'draft',draft)
  let sent=0
  t.client.publish=async()=>{sent++;throw new Error('网络错误')}
  await assert.rejects(t.act(old,'remove',a),/刷新/)
  assert.equal(sent,0)
  await assert.rejects(t.act(pending,'publish',draft,{fromDraft:true}),/网络/)
  assert.deepEqual(t.login().drafts,[draft])
  assert.deepEqual(t.guest().published,[a])
})
test('a draft saved in another tab during a successful commit is preserved',async()=>{
  const t=fixture([a])
  const old=t.login()
  const send=t.client.publish
  t.client.publish=async changes=>{
    await t.act(old,'draft',draft)
    return send(changes)
  }
  const result=await t.act(old,'publish',b)
  assert.match(result.warning,/已更新/)
  assert.deepEqual(result.drafts,[draft])
  assert.deepEqual(t.guest().published,[a,b])
})
