import test from 'node:test'
import assert from 'node:assert/strict'
import {category, fieldsFor, ongoing, routeOf, routes, visibleTag} from '../src/categories.js'

test('four destinations and colors stay distinct, including the legacy event category',()=>{
  assert.deepEqual(routes.map(r=>r.label),['论文','竞赛/活动','项目','PR'])
  assert.equal(new Set(routes.map(r=>r.peak)).size,4)
  assert.equal(new Set(routes.map(r=>r.color)).size,4)
  assert.equal(category('event'),'contest')
  assert.equal(routeOf('event'),routeOf('contest'))
})

test('status remains visible through the end day, then only awards remain',()=>{
  const entry={status:'已报名',result:'',endDate:'2026-12-12'}
  assert.equal(visibleTag(entry,'2026-12-11'),'已报名')
  assert.equal(visibleTag(entry,'2026-12-12'),'已报名')
  assert.equal(visibleTag(entry,'2026-12-13'),'')
  assert.ok(!ongoing(entry,'2026-12-13'))
  assert.equal(visibleTag({...entry,result:'一等奖',awarded:true},'2026-12-13'),'一等奖')
})
test('blank, generic finished and no-award text never render a status badge',()=>{
  for(const value of ['','已结束','已完赛','未获奖','无奖项','已结项','结束','  ']) {
    assert.equal(visibleTag({result:value}),'')
    assert.equal(visibleTag({status:value}),'')
  }
})
test('custom progress, PR labels and old-style results are readable',()=>{
  assert.deepEqual(fieldsFor({result:'参赛中',awarded:false}),{result:'',status:'参赛中'})
  assert.deepEqual(fieldsFor({result:'最佳创意',awarded:true}),{result:'最佳创意',status:''})
  assert.equal(visibleTag({kind:'paper',status:'返修中'}),'返修中')
  assert.equal(visibleTag({kind:'pr',status:'已合并'}),'已合并')
  assert.equal(ongoing({kind:'pr',status:'已合并'}),false)
  assert.equal(ongoing({kind:'contest',status:'参赛中'}),true)
})
