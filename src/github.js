import {planChanges, validatePublic} from './changes.js'

export const site = 'https://fengmangya.github.io/'
const account = 'fengmangya'
const api = 'https://api.github.com'
const repository = '/repos/fengmangya/fengmangya.github.io'
const file = repository + '/contents/docs/records.json'
const formatError = 'GitHub 返回的记录无法验证，已停止操作'
const retry = 'GitHub 上的记录有新改动，请刷新后核对再发布'
const shaPattern = /^[0-9a-f]{40}$/
const maxSize = 24 * 1024 * 1024

export function canManage(page) {
  return page.self === page.top && page.location.origin === new URL(site).origin &&
    ['/', '/index.html'].includes(page.location.pathname)
}

function encode(records) {
  const bytes = new TextEncoder().encode(JSON.stringify(records, null, 2)+'\n')
  if(bytes.length > maxSize) throw new Error('公开记录超过 24 MB，请缩小图标')
  let binary = ''
  for(let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(binary)
}
function decode(blob) {
  let value
  try {
    if(blob?.encoding!=='base64' || typeof blob.content!=='string') throw new Error()
    const bytes = Uint8Array.from(atob(blob.content), ch=>ch.charCodeAt(0))
    if(bytes.length>maxSize || bytes.length!==blob.size) throw new Error()
    value = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
  } catch {throw new Error(formatError)}
  return validatePublic(value)
}

const readOptions = {cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'}

// Read the live branch in addition to the Pages snapshot. A visitor never
// needs a GitHub sign-in, access to localStorage, or a working API quota.
export async function liveRecords(signal) {
  const res = await fetch(api+file+'?ref=main', {...readOptions,signal,
    headers:{Accept:'application/vnd.github.raw+json'}})
  if(!res.ok) throw new Error('暂时无法读取 GitHub 上的最新记录')
  return validatePublic(await res.json())
}

// Never follow a URL returned by the API with credentials attached. Bind all
// operations to one repository, branch and file. Keep the token in this closure.
export async function connectOwner(input, transport=fetch) {
  if(typeof window!=='undefined' && !canManage(window)) throw new Error('请直接在枫芒个人主页打开管理入口')
  let token = input.trim()
  input=''
  if(!/^github_pat_[A-Za-z0-9_]{20,}$/.test(token)) throw new Error('请输入 GitHub 细粒度个人访问令牌')
  async function request(path, body) {
    if(!token) throw new Error('已退出管理，请重新验证')
    const headers={Accept:'application/vnd.github+json',Authorization:'Bearer '+token}
    const options={...readOptions,headers,signal:AbortSignal.timeout(30000)}
    if(body) {
      headers['Content-Type']='application/json'
      options.method='PUT'
      options.body=JSON.stringify(body)
    }
    let response
    try { response=await transport(api+path,options) }
    catch {throw new Error(body?'未收到 GitHub 的发布结果，请检查网络后重试。重复提交不会新增相同记录。':'暂时无法连接 GitHub，请检查网络后重试')}
    if(response.status===401) throw new Error('令牌无效或已过期，请重新验证')
    if(response.status===409 || response.status===422) throw new Error(retry)
    if(response.status===429 || response.headers?.get('x-ratelimit-remaining')==='0' && !response.ok)
      throw new Error('GitHub 请求过于频繁，请稍后再试')
    if(response.status===403 || response.status===404) throw new Error('请检查令牌是否选择了 fengmangya.github.io，并允许 Contents 读写')
    if(!response.ok) throw new Error('GitHub 暂时无法完成操作，请稍后重试')
    try {return await response.json()} catch {throw new Error(formatError)}
  }
  async function read() {
    const meta=await request(file+'?ref=main')
    if(meta?.type!=='file' || !shaPattern.test(meta.sha) || !Number.isInteger(meta.size) || meta.size>maxSize)
      throw new Error(formatError)
    // Over 1 MiB the contents endpoint can omit content. Read the exact
    // immutable blob, keeping its SHA coupled to the subsequent conditional PUT.
    const blob=meta.encoding==='none'?await request(repository+'/git/blobs/'+meta.sha):meta
    if(blob?.sha!==meta.sha || blob.size!==meta.size) throw new Error(formatError)
    return {records:decode(blob),sha:meta.sha}
  }
  const user=await request('/user')
  if(user?.id!==266712688 || user.login?.toLowerCase()!==account) throw new Error('仅限主页所有者 @fengmangya 管理')
  const repo=await request(repository)
  if(repo?.id!==1493990849 || repo.owner?.id!==user.id || !repo.permissions?.push || repo.default_branch!=='main')
    throw new Error('请使用主页所有者账号，并确认仓库权限和主分支')
  return {
    records:(await read()).records,
    close(){token=''},
    async publish(changes) {
      const {records,sha}=await read()
      const plan=planChanges(records,changes)
      if(!plan.review.length) return records
      const next=validatePublic(plan.published)
      const result=await request(file,{message:'Update public TRACE records',branch:'main',sha,content:encode(next)})
      if(!shaPattern.test(result?.commit?.sha) || result?.content?.path!=='docs/records.json')
        throw new Error('未能核实发布结果，请刷新核对或重试')
      return next
    }
  }
}
