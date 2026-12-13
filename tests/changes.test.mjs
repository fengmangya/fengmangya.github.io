import test from 'node:test'
import assert from 'node:assert/strict'
import {planChanges,validatePublic} from '../src/changes.js'

const a={id:'a',name:'示例',kind:'event',date:'2026-12-11',description:'',icon:'',url:'',awarded:false,result:''}
const b={...a,id:'b'}
const c={...a,id:'c'}
const updated={...a,name:'修改后'}
test('review includes only changed projects and preserves unrelated records',()=>{
  const d={...a,id:'d'}
  const plan=planChanges([a,b,d],[
    {before:a,after:updated},{before:b,after:null},{before:null,after:c}
  ])
  assert.deepEqual(plan.published,[updated,d,c])
  assert.deepEqual(plan.review.map(change=>change.action),['修改','删除','新增'])
})
test('already applied changes are not duplicated and conflicts prevent batch sync',()=>{
  const changes=[{before:a,after:updated},{before:b,after:null}]
  assert.deepEqual(planChanges([updated],changes).review,[])
  assert.throws(()=>planChanges([{...a,date:'2026-12-12'},b],changes),/已有其他修改/)
  assert.throws(()=>planChanges([], [{before:null,after:{...a,privateNotes:'x'}}]),/格式/)
  assert.throws(()=>planChanges([], [{before:null,after:a},{before:null,after:a}]),/重复/)
})

test('new types retain free text status and independent dates during review',()=>{
  const additions=[
    {...a,kind:'paper',status:'返修 · 第二轮',endDate:'2028-02-29'},
    {...b,kind:'project',endDate:'2027-01-11'},
    {...c,kind:'pr',status:'合并中'},
    {...a,id:'d',kind:'contest',result:'金牌',status:'已完成'},
  ]
  const plan=planChanges([],additions.map(after=>({before:null,after})))
  assert.deepEqual(plan.published,additions)
  assert.equal(plan.review.length,4)
})

test('icon-only overrides, linkless presets and restoring automatic matching survive review',()=>{
  const pr={...a,kind:'pr',url:'https://github.com/vllm-project/vllm-ascend/pull/42',icon:'brand:vllm'}
  const manual={...pr,icon:'brand:ascend'}
  const offline={...b,icon:'brand:sglang'}
  const plan=planChanges([pr],[{before:pr,after:manual},{before:null,after:offline}])
  assert.deepEqual(plan.published,[manual,offline])
  assert.deepEqual(plan.review.map(change=>change.action),['修改','新增'])
  const automatic={...manual,icon:''}
  assert.deepEqual(planChanges([manual],[{before:manual,after:automatic}]).published,[automatic])
})

test('unknown presets and file paths are invalid on either side of an icon change',()=>{
  for(const icon of ['brand:unknown','brand:../ascend','./brands/ascend.png']){
    const record={...a,icon}
    assert.throws(()=>planChanges([],[{before:null,after:record}]),/格式/)
    assert.throws(()=>planChanges([record],[{before:record,after:null}]),/格式/)
  }
})

test('empty optional fields match older records but actual changes conflict',()=>{
  const empty={...a,status:'',endDate:''}
  assert.deepEqual(planChanges([a],[{before:a,after:empty}]).review,[])
  assert.deepEqual(planChanges([empty],[{before:empty,after:a}]).review,[])
  assert.deepEqual(planChanges([a],[{before:empty,after:updated}]).published,[updated])
  for(const current of [{...a,status:'待审核'},{...a,endDate:'2026-12-30'}]){
    assert.throws(()=>planChanges([current],[{before:a,after:updated}]),/已有其他修改/)
    assert.deepEqual(planChanges([a],[{before:a,after:current}]).published,[current])
  }
})

test('rejects malformed optional fields and extra fields before approval',()=>{
  for(const patch of [
    {status:false},{status:'x'.repeat(81)},{status:null},{endDate:null},{endDate:'2027-02-29'},
    {endDate:'2026/12/31'},{kind:'private'},{status:'待办',privateNotes:'x'},{status:'',endDate:'',extra:1},
  ]){
    const record={...a,...patch}
    assert.throws(()=>planChanges([],[{before:null,after:record}]),/格式/)
    assert.throws(()=>planChanges([a],[{before:record,after:null}]),/格式/)
  }
})

test('public validation accepts legacy records, empty lists and exact field limits without mutation',()=>{
  const records=Object.freeze([Object.freeze({...a}),Object.freeze({
    ...b,id:'-'.repeat(100),kind:'paper',name:'论'.repeat(150),result:'奖'.repeat(100),
    description:'文'.repeat(10000),status:'待'.repeat(80),endDate:'',icon:'brand:gcc',
    url:'https://example.org/'.padEnd(4096,'x'),
  })])
  assert.equal(validatePublic(records),records)
  assert.deepEqual(validatePublic([]),[])
})

test('public validation rejects duplicates, partial drafts, unknown fields and invalid links',()=>{
  for(const input of [null,{},[a,a],[null]]) assert.throws(()=>validatePublic(input),/记录/)
  for(const patch of [
    {name:'  '},{name:'a'.repeat(151)},{id:'a/b'},{id:'a'.repeat(101)},{date:''},
    {status:'s'.repeat(81)},{result:'r'.repeat(101)},{description:'x'.repeat(10001)},
    {endDate:'2027-02-29'},{draft:true},{awarded:1},
    {url:'https://example.org/'.padEnd(4097,'x')},{url:'https://user@example.org'},
    {url:'http://:pass@example.org'},{url:'https://'},{url:'file:///a'},{url:'javascript:void(0)'},
  ]) assert.throws(()=>validatePublic([{...a,...patch}]),/记录|名称|官网链接/)
})

test('uploaded icons must match their claimed format, canonical base64 and decoded size limit',()=>{
  const jpeg='\xff\xd8\xff'.padEnd(200*1024,'\0')
  for(const icon of [
    'data:image/png;base64,'+btoa('\x89PNG\r\n\x1a\n'),
    'data:image/jpeg;base64,'+btoa(jpeg),
    'data:image/webp;base64,'+btoa('RIFF\0\0\0\0WEBP'),
  ]) assert.doesNotThrow(()=>validatePublic([{...a,icon}]))
  for(const icon of [
    'brand:unknown','/img.png','data:image/svg+xml;base64,AAAA',
    'data:image/png;base64,'+btoa('\xff\xd8\xff'),
    'data:image/jpeg;base64,'+btoa(jpeg+'x'),
    'data:image/webp;base64,'+btoa('RIFF\0\0\0\0WEBP')+'=',
    'data:image/png;base64,A',
  ]) assert.throws(()=>validatePublic([{...a,icon}]),/图标/)
})

test('public errors do not echo potential credentials or user input',()=>{
  for(const prefix of ['github_pat_','ghp_']) {
    const sample=prefix+'example'.repeat(3)
    for(const patch of [{description:'token '+sample},{url:'https://example.org/?k='+sample}])
      assert.throws(()=>validatePublic([{...a,...patch}]),err=>/令牌/.test(err.message) && !err.message.includes(sample))
    assert.throws(()=>planChanges([a],[{before:{...a,name:sample},after:null}]),
      err=>/已有其他修改/.test(err.message) && !err.message.includes(sample))
  }
})

test('archive size limit counts UTF-8 bytes, including multibyte descriptions',()=>{
  const description='文'.repeat(10000)
  const records=Array.from({length:840},(_,i)=>({...a,id:String(i),description}))
  assert.throws(()=>validatePublic(records),/24 MB/)
})
