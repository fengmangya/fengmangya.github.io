import test from 'node:test'
import assert from 'node:assert/strict'
import {planChanges} from '../src/changes.js'

const a={id:'a',name:'示例',kind:'event',date:'2026-12-11',description:'',icon:'',url:'',awarded:false,result:''}
const b={...a,id:'b'}
const c={...a,id:'c'}
const updated={...a,name:'修改后'}
test('workbench reviews only changed projects and preserves unrelated records',()=>{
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
