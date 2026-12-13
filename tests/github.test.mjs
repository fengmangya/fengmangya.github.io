import test from 'node:test'
import assert from 'node:assert/strict'
import {canManage, connectOwner} from '../src/github.js'

const token='github_pat_'+'fixture_'.repeat(4)
const api='https://api.github.com'
const repo=api+'/repos/fengmangya/fengmangya.github.io'
const file=repo+'/contents/docs/records.json'
const user={login:'fengmangya',id:266712688}
const project={id:1493990849,owner:user,permissions:{push:true},default_branch:'main'}
const sha='a'.repeat(40)
const a={id:'a',name:'论文',kind:'paper',date:'2026-12-13',description:'',icon:'',url:'',awarded:false,result:''}
const edit={...a,name:'论文 · 第三版',description:'量化与推理加速 🚀'}
const modify=[{before:a,after:edit}]

function snapshot(rows,version=sha) {
  const bytes=Buffer.from(JSON.stringify(rows))
  return {type:'file',sha:version,size:bytes.length,encoding:'base64',content:bytes.toString('base64')}
}
function transport(...replies) {
  const calls=[]
  const send=async (url,options)=>{
    calls.push({url,...options})
    const reply=replies.shift()
    if(reply instanceof Error) throw reply
    if(typeof reply==='number') return Response.json({message:token},{status:reply})
    return Response.json(reply)
  }
  return {send,calls,connect:()=>connectOwner(token,send)}
}

test('management requires the top-level personal homepage',()=>{
  const home='https://fengmangya.github.io/'
  const frame={}
  const allowed=(href,top=frame)=>canManage({location:new URL(href),self:frame,top})
  assert.equal(allowed(home),true)
  assert.equal(allowed(home+'index.html?tab=1'),true)
  assert.equal(allowed(home,{}),false)
  for(const href of [home+'other/',home.replace('https:','http:'),'https://fengmangya.github.io.example.org/'])
    assert.equal(allowed(href),false)
})

test('rejects invalid credentials and mismatched account or repository before reading records',async()=>{
  const invalid=transport()
  await assert.rejects(connectOwner('not-a-token',invalid.send),/令牌/)
  assert.equal(invalid.calls.length,0)
  for(const identity of [{...user,id:1},{...user,login:'another'}]) {
    const mock=transport(identity)
    await assert.rejects(mock.connect(),/所有者/)
    assert.equal(mock.calls.length,1)
  }
  for(const patch of [{id:1},{owner:{id:1}},{permissions:{push:false}},{default_branch:'other'}]) {
    const mock=transport(user,{...project,...patch})
    await assert.rejects(mock.connect(),/仓库/)
    assert.equal(mock.calls.length,2)
  }
})

test('owner merges UTF-8 additions, edits and deletions using the latest file SHA and fixed API routes',async()=>{
  const b={...a,id:'b'}, c={...a,id:'c'}, remote={...a,id:'d'}
  const latest='b'.repeat(40)
  const ok={commit:{sha:'c'.repeat(40)},content:{path:'docs/records.json'}}
  const mock=transport(user,project,snapshot([a,b]),snapshot([a,b,remote],latest),ok)
  const owner=await mock.connect()
  assert.deepEqual(owner.records,[a,b])
  const result=await owner.publish([...modify,{before:b,after:null},{before:null,after:c}])
  assert.deepEqual(result,[edit,remote,c])
  assert.deepEqual(mock.calls.map(r=>r.url),[api+'/user',repo,file+'?ref=main',file+'?ref=main',file])
  for(const req of mock.calls) {
    assert.equal(req.headers.Authorization,'Bearer '+token)
    assert.equal(req.redirect,'error')
    assert.equal(req.credentials,'omit')
    assert.equal(req.cache,'no-store')
    assert.equal(req.body?.includes(token)??false,false)
  }
  const put=mock.calls.at(-1)
  assert.equal(put.method,'PUT')
  const body=JSON.parse(put.body)
  assert.equal(body.sha,latest)
  assert.equal(body.branch,'main')
  assert.deepEqual(JSON.parse(Buffer.from(body.content,'base64').toString()),result)
  owner.close()
  await assert.rejects(owner.publish(modify),/退出/)
  assert.equal(mock.calls.length,5)
})

test('concurrent edits and malformed records stop before a write',async()=>{
  const mock=transport(user,project,snapshot([a]),snapshot([{...a,name:'新版'}]),snapshot([a]),snapshot([a,a]))
  const owner=await mock.connect()
  await assert.rejects(owner.publish(modify),/其他修改/)
  await assert.rejects(owner.publish([{before:a,after:{...edit,url:'file:///private'}}]),/官网链接/)
  await assert.rejects(owner.publish(modify),/重复/)
  assert.ok(mock.calls.every(call=>!call.body))
})

test('a 409 is surfaced without overwriting, and retry after a lost success response is idempotent',async()=>{
  const mock=transport(user,project,snapshot([a]),snapshot([a]),409,snapshot([a]),new Error(token),snapshot([edit]))
  const owner=await mock.connect()
  await assert.rejects(owner.publish(modify),/刷新/)
  assert.equal(mock.calls.length,5)
  await assert.rejects(owner.publish(modify),err=>/重试/.test(err.message) && !err.message.includes(token))
  assert.deepEqual(await owner.publish(modify),[edit])
  assert.equal(mock.calls.filter(call=>call.method==='PUT').length,2)
})

test('metadata without content reads only the matching blob, ignoring external URLs',async()=>{
  const blob=snapshot([a])
  const meta={...blob,encoding:'none',content:'',git_url:'https://example.org/other'}
  const mock=transport(user,project,meta,blob)
  assert.deepEqual((await mock.connect()).records,[a])
  assert.equal(mock.calls.at(-1).url,repo+'/git/blobs/'+sha)
  for(const bad of [{...blob,sha:'d'.repeat(40)},{...blob,size:1},{...blob,content:'!'}])
    await assert.rejects(transport(user,project,meta,bad).connect(),/验证/)
})

test('GitHub errors never reflect server responses or credentials into the UI',async()=>{
  for(const status of [401,403,404,429,500])
    await assert.rejects(transport(status).connect(),err=>!err.message.includes(token))
  const owner=await transport(user,project,snapshot([a]),snapshot([a]),{message:token}).connect()
  await assert.rejects(owner.publish(modify),err=>/发布结果/.test(err.message) && !err.message.includes(token))
})
