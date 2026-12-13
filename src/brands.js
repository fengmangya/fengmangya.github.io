// Only these keys can name bundled artwork in a saved record. An empty icon
// follows the link, and uploaded images keep using the existing data format.
export const brands = [
  {key:'brand:ascend', name:'昇腾', file:'ascend.png', domains:['hiascend.com'], org:'ascend'},
  {key:'brand:sglang', name:'SGLang', file:'sglang.png', domains:['sglang.io'], org:'sgl-project'},
  {key:'brand:vllm', name:'vLLM', file:'vllm.png', domains:['vllm.ai'], org:'vllm-project'},
  {key:'brand:pytorch', name:'PyTorch', file:'pytorch.jpg', domains:['pytorch.org'], org:'pytorch'},
  {key:'brand:huggingface', name:'Hugging Face', file:'huggingface.svg', domains:['huggingface.co'], org:'huggingface'},
  {key:'brand:deepseek', name:'DeepSeek', file:'deepseek.png', domains:['deepseek.com'], org:'deepseek-ai'},
  {key:'brand:mindspore', name:'MindSpore', file:'mindspore.png', domains:['mindspore.cn'], org:'mindspore-ai'},
  {key:'brand:ospp', name:'开源之夏', file:'ospp.svg', domains:['summer.ospp.ac.cn','summer-ospp.ac.cn']},
  {key:'brand:cumcm', name:'数学建模', file:'cumcm.png', domains:['mcm.edu.cn','cumcm.cnki.net']},
  {key:'brand:gcc', name:'GCC 全球计算联盟', file:'gcc.ico', domains:['gccorg.com']},
]

const presets = new Map(brands.map(brand=>[brand.key,brand]))
export const presetFor = key=>presets.get(key)
const codeHosts = new Set(['github.com','www.github.com','raw.githubusercontent.com','gitee.com','gitcode.com'])
export const isCodeHost = address=>codeHosts.has(address?.hostname)

export function matchBrand(address) {
  if (!address) return
  if (isCodeHost(address)) {
    const [,first,second] = address.pathname.toLowerCase().split('/')
    const org = first==='orgs' && address.hostname.endsWith('github.com') ? second : first
    if (!org) return
    if (address.hostname==='gitee.com' || address.hostname==='gitcode.com') {
      if (org==='mindspore') return presetFor('brand:mindspore')
      if (org==='ascend') return presetFor('brand:ascend')
      return
    }
    return brands.find(brand=>brand.org===org)
  }
  const host = address.hostname
  return brands.find(brand=>brand.domains.some(domain=>host===domain || host.endsWith('.'+domain)))
}

export function selectedBrand(icon,address) {
  return icon ? presetFor(icon) : matchBrand(address)
}
