import test from 'node:test'
import assert from 'node:assert/strict'
import {statSync} from 'node:fs'
import {brands, isCodeHost, matchBrand, selectedBrand} from '../src/brands.js'

test('the picker has three shortcuts and every option has a bundled original',()=>{
  assert.deepEqual(brands.slice(0,3).map(b=>b.name),['昇腾','SGLang','vLLM'])
  assert.equal(new Set(brands.map(b=>b.key)).size,brands.length)
  for (const entry of brands) {
    assert.ok(statSync(new URL('../public/brands/'+entry.file,import.meta.url)).size>0)
    assert.equal(selectedBrand(entry.key,null),entry)
  }
})

test('repository and PR URLs resolve to their organization, not the code host',()=>{
  for (const [link,name] of [
    ['github.com/Ascend/pytorch/pull/30','昇腾'],
    ['github.com/sgl-project/sglang/pull/42/files','SGLang'],
    ['github.com/vllm-project/vllm-ascend/pull/1?tab=files','vLLM'],
    ['github.com/orgs/HuggingFace/repositories','Hugging Face'],
    ['github.com/deepseek-ai/DeepSeek-V3','DeepSeek'],
    ['github.com/mindspore-ai/mindspore','MindSpore'],
    ['github.com/pytorch/pytorch','PyTorch'],
    ['www.hiascend.com/','昇腾'],
    ['docs.sglang.io/','SGLang'],
    ['docs.vllm.ai/en/latest','vLLM'],
    ['www.mcm.edu.cn/','数学建模'],
    ['summer.ospp.ac.cn','开源之夏'],
  ]) assert.equal(matchBrand(new URL('https://'+link))?.name,name,link)
  for (const host of ['github.com','github.com/me/sglang','github.com/Ascend-fake/repo','github.com/search?q=vllm']) {
    const address=new URL('https://'+host)
    assert.equal(isCodeHost(address),true)
    assert.equal(matchBrand(address),undefined)
  }
  for (const link of ['github.com.example.com/ascend/repo','evilhiascend.com','example.com/vllm.ai']) {
    assert.equal(matchBrand(new URL('https://'+link)),undefined)
  }
})

test('GCC links match the official icon and respect a manually selected co-host',()=>{
  const gcc=selectedBrand('brand:gcc',null)
  assert.equal(gcc.name,'GCC 全球计算联盟')
  for(const link of ['gccorg.com/article/event/cat_id/345/hd_id/34.html','gccorg.com/article/345/35.html','www.gccorg.com/']) {
    const address=new URL('https://'+link)
    assert.equal(selectedBrand('',address),gcc)
    assert.equal(selectedBrand('brand:vllm',address).name,'vLLM')
  }
  assert.equal(matchBrand(new URL('https://gccorg.com.example.org/')),undefined)
  assert.equal(matchBrand(new URL('https://gcc.gnu.org/')),undefined)
})

test('manual choices and uploads override inference until cleared',()=>{
  const link=new URL('https://github.com/vllm-project/vllm-ascend/pull/5')
  assert.equal(selectedBrand('brand:ascend',link).name,'昇腾')
  assert.equal(selectedBrand('data:image/png;base64,AA==',link),undefined)
  assert.equal(selectedBrand('',link).name,'vLLM')
  assert.equal(selectedBrand('',null),undefined)
})
