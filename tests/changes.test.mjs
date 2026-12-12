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
