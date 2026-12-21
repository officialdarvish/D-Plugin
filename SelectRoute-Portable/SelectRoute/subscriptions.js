importScripts('parser.js','vault.js')
const inFlight=new Set()
async function update(url,index){
 if(inFlight.has(url))return {error:'دریافت این اشتراک در حال انجام است'}
 inFlight.add(url)
 try{
  let result,reason
  try{
   const u=new URL(url)
   if(u.protocol!=='https:'||u.username||u.password||u.hash)throw Error('لینک HTTPS معتبر لازم است')
   if((await chrome.proxy.settings.get({})).levelOfControl!=='controllable_by_this_extension')throw Error('ابتدا کنترل پروکسی را آزاد کن')
   if(!(await vault.get()).config?.list.some(x=>x.url===url))throw Error('اشتراک پیدا نشد')
   if(u.searchParams.get('html')==='1')u.searchParams.delete('html')
   if(u.searchParams.get('format')==='info')u.searchParams.delete('format')
   const r=await fetch(u.href,{headers:{Accept:'text/plain, application/octet-stream;q=0.9'},credentials:'omit',cache:'no-store',redirect:'manual',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(18000)})
   if(r.type==='opaqueredirect'||(r.status>=300&&r.status<400))throw Error('لینک تغییر مسیر دارد؛ آدرس مستقیم HTTPS ساب را وارد کن')
   if(!r.ok)throw Error(({401:'دسترسی به اشتراک رد شد',403:'پنل دسترسی را رد کرد',404:'لینک اشتراک پیدا نشد',410:'اشتراک منقضی شده',429:'تعداد درخواست‌ها زیاد است؛ کمی صبر کن'})[r.status]||'خطای HTTP '+r.status)
   const body=await r.text()
   if(body.length>2000000)throw Error('حجم اشتراک بیش از حد مجاز است')
   result=parseSub(body,r.headers.get('subscription-userinfo')||'')
  }catch(e){
   reason=e.name==='TimeoutError'?'مهلت ۱۸ ثانیه‌ای سرور تمام شد':/^[آ-ی]/.test(e.message)?e.message:'دریافت ناموفق؛ شبکه، مجوز دامنه و گواهی TLS را بررسی کن'
  }
  const {config}=await vault.get()
  const x=config?.list[index]?.url===url?config.list[index]:config?.list.find(v=>v.url===url)
  if(!x)return {error:'اشتراک پیدا نشد'}
  if(result){
   const selected=x.nodes[x.index]?.line
   Object.assign(x,result,{index:Math.max(0,result.nodes.findIndex(n=>n.line===selected)),updated:Date.now(),error:''})
  }else x.error=reason
  await vault.set({config})
  return {error:reason,count:x.nodes.length}
 }finally{inFlight.delete(url)}
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
 if(sender.id!==chrome.runtime.id||sender.tab?.url?.startsWith('http')||m?.action!=='refresh')return
 update(m.url,m.index).then(reply,()=>reply({error:'ذخیرهٔ فهرست ممکن نشد؛ فضای ذخیره‌سازی را بررسی کن'}))
 return true
})

importScripts('core.js','local.js','privacy.js')
const prefs=chrome.proxy.settings
async function transition(m){
 const {config:c}=await vault.get()
 const state=await prefs.get({})
 if(m.action==='off'){
  await prefs.clear({scope:'regular'})
  if((await prefs.get({})).levelOfControl==='controlled_by_this_extension')return {error:'control'}
  if(hostPort)await native('stop')
  const privacyClean=await unprotectRoute()
  if(c){c.applied='';delete c.port;delete c.active;delete c.startedAt;await vault.set({config:c})}
  return privacyClean?{ok:true}:{error:'privacy-clear'}
 }
 const choosing=m.action==='choose'
 if(choosing){
  const item=c?.list[c.index]
  if(inFlight.size||!item||c.index!==m.group||item.index!==m.previous||item.updated!==m.updated||
     c.startedAt!==m.startedAt||!!c.applied!==m.live||!Number.isInteger(m.index)||!item.nodes[m.index])return {error:'busy'}
  if(item.index===m.index)return {ok:true}
  if(!m.live){
   if(state.levelOfControl==='controlled_by_this_extension')return {error:'control'}
   item.index=m.index
   await vault.set({config:c})
   return {ok:true}
  }
  if(state.levelOfControl!=='controlled_by_this_extension'||!state.value.pacScript?.mandatory||
     state.value.pacScript.data!==c.applied)return {error:'control'}
  item.index=m.index
 }
 const restoring=m.action==='restore'||choosing
 if(restoring){
  if(!c?.applied||state.levelOfControl!=='controlled_by_this_extension'||state.value.pacScript?.data!==c.applied)return {}
 }else if(state.levelOfControl!=='controllable_by_this_extension')return {error:'control'}
 const sub=c?.list[c.index],node=sub?.nodes[sub.index]
 if(!node||sub.expiry&&sub.expiry*1000<=Date.now())return {error:'expired'}
 if(needsNewHost(node.line)){
  const capability=await native('status')
  if(capability.error)return {error:capability.error}
  if(!capability.vlessEncryption)return {error:'upgrade'}
 }
 localPAC(c.mode,c.rules,1)
 let r, setNew=false
 try{await protectRoute()}catch{return {error:'privacy'}}
 try{
  r=await native('start',{line:node.line})
  if(r.error){if(!restoring)await unprotectRoute();return choosing?{error:r.error,retry:true}:r}
  const data=localPAC(c.mode,c.rules,r.port)
  setNew=true
  await prefs.set({scope:'regular',value:{mode:'pac_script',pacScript:{mandatory:true,data}}})
  const v=await prefs.get({})
  if(v.levelOfControl!=='controlled_by_this_extension'||!v.value.pacScript?.mandatory||v.value.pacScript.data!==data)throw Error()
  Object.assign(c,{applied:data,port:r.port,active:node.label,startedAt:Date.now()})
  await vault.set({config:c})
  return {ok:true,port:r.port}
 }catch{
  if(setNew&&!restoring){try{await prefs.clear({scope:'regular'})}catch{}}
  await native('stop')
  if(!restoring)await unprotectRoute()
  return {error:'control',retry:choosing}
 }
}
async function serial(m){
 if(changing)return {error:'busy'}
 changing=true
 try{
  const result=await transition(m)
  if(m.action==='choose'&&result.retry){
   const prior=await transition({action:'restore'})
   return {error:result.error,restored:!!prior.ok}
  }
  return result
 }finally{changing=false}
}
chrome.runtime.onInstalled.addListener(()=>serial({action:'restore'}).catch(()=>{}))
chrome.runtime.onStartup.addListener(()=>serial({action:'restore'}).catch(()=>{}))
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
 if(sender.id!==chrome.runtime.id||!sender.url?.startsWith(chrome.runtime.getURL('index.html')))return
 let task
 if(['connect','off','choose'].includes(m.action))task=serial(m)
 else if(['probe','status','ping'].includes(m.action))task=native(m.action,m.action==='ping'?{lines:m.lines}:{})
 else return
 task.then(reply,()=>reply({error:'host'}))
 return true
})
