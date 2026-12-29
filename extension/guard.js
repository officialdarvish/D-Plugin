// Persistent deny, session-only exception. A mandatory one-hop PAC is the
// data-plane guard even between health checks. DNR cannot inspect the route.
const dnr=chrome.declarativeNetRequest
const deny=11001,permit=11002,watch='route-watch'
const condition={regexFilter:'^(https?|wss?|ftp)://',resourceTypes:['main_frame','sub_frame','stylesheet','script','image','font','object','xmlhttprequest','ping','csp_report','media','websocket','webtransport','webbundle','other']}
const owner='controlled_by_this_extension'
const parked=localPAC('all','',1)
let queue=Promise.resolve(),epoch=0,expected='',checking=false
function enqueue(fn){
 const result=queue.then(fn)
 queue=result.catch(()=>{})
 return result
}
const blockedRule=async()=>(await dnr.getDynamicRules()).some(r=>r.id===deny)
const permitted=async()=>(await dnr.getSessionRules()).some(r=>r.id===permit)
const closeGate=()=>dnr.updateSessionRules({removeRuleIds:[permit]})
const setPAC=data=>prefs.set({scope:'regular',value:{mode:'pac_script',pacScript:{mandatory:true,data}}})
const owns=(p,data)=>p.levelOfControl===owner&&p.value.mode==='pac_script'&&p.value.pacScript?.mandatory&&p.value.pacScript.data===data
async function ensureBlock(){
 if(!await blockedRule())await dnr.updateDynamicRules({addRules:[{id:deny,priority:1,action:{type:'block'},condition}]})
 if(!await chrome.alarms.get(watch))await chrome.alarms.create(watch,{periodInMinutes:0.5})
}
async function verify(data){
 if(!owns(await prefs.get({}),data))throw Error('control')
 for(const [name,value] of privacyValues){
  const setting=await chrome.privacy.network[name].get({incognito:false})
  if(setting.levelOfControl!==owner||setting.value!==value)throw Error('privacy')
 }
}
async function sample(port){
 const p=await native('probe')
 if(p.error||p.port!==port||p.mode!=='proxy-head-keepalive'||!(p.ms>0))throw Error(p.error||'probe')
 const status=await native('status')
 if(!status.running||status.port!==port)throw Error('stopped')
 return p
}
async function saveConfig(c){
 await vault.set({config:c})
 return {ok:true,revision:c.revision||0}
}
async function blocked(c,reason){
 expected=''
 let safe=false
 try{
  await closeGate()
  await ensureBlock()
  safe=!await permitted()&&await blockedRule()
 }catch{}
 try{await setPAC(parked)}catch{}
 c.phase=safe?'blocked':'unsafe'
 c.failure=safe?reason:'guard'
 c.applied=parked
 delete c.port
 delete c.startedAt
 await saveConfig(c)
 return {error:c.failure}
}
async function protect(c){
 expected=''
 const sub=c.list[c.index],node=sub?.nodes[sub.index]
 Object.assign(c,{kill:true,armed:true,mode:'all',phase:'checking',failure:'',active:node?.label||'',applied:parked})
 delete c.port
 delete c.startedAt
 try{
  await closeGate()
  await ensureBlock()
  await saveConfig(c)
  await setPAC(parked)
  if(!owns(await prefs.get({}),parked))throw Error('control')
  try{await protectRoute(true)}catch{throw Error('privacy')}
  if(!node||sub.expiry&&sub.expiry*1000<=Date.now())throw Error('expired')
  const token=epoch
  const r=await runNode(sub,node)
  if(r.error)throw Error(r.error)
  const data=localPAC('all','',r.port)
  await setPAC(data)
  await sample(r.port)
  await verify(data)
  if(token!==epoch||!hostPort||!await blockedRule())throw Error('control')
  expected=data
  await dnr.updateSessionRules({removeRuleIds:[permit],addRules:[{id:permit,priority:2,action:{type:'allow'},condition}]})
  await verify(data)
  if(token!==epoch||!hostPort||!await permitted())throw Error('control')
  Object.assign(c,{phase:'live',applied:data,port:r.port,startedAt:Date.now()})
  return await saveConfig(c)
 }catch(e){return blocked(c,e.message)}
}
async function audit(c){
 if(!c.armed)return
 if(c.phase!=='live')return protect(c)
 try{
  const data=localPAC('all','',c.port)
  if(!hostPort||c.applied!==data||!await blockedRule()||!await permitted())return protect(c)
  await verify(data)
  const p=await sample(c.port)
  await verify(data)
  return p
 }catch(e){return blocked(c,e.message)}
}
// Only an explicit user action may retire the persistent rule.
async function release(c,disable,storageFailed=false){
 expected=''
 if(c.armed)await closeGate()
 await prefs.clear({scope:'regular'})
 if((await prefs.get({})).levelOfControl===owner)throw Error('control')
 if(hostPort)await native('stop')
 const clean=await unprotectRoute()
 // Clearing only our overrides is safe even if another extension took control.
 Object.assign(c,{applied:'',armed:false,phase:'',failure:''})
 for(const k of ['port','active','startedAt'])delete c[k]
 if(disable){
  c.kill=false
  c.mode=c.priorMode==='some'?'some':'all'
  delete c.priorMode
 }
 if(!storageFailed)await saveConfig(c)
 await chrome.alarms.clear(watch)
 await closeGate()
 await dnr.updateDynamicRules({removeRuleIds:[deny]})
 return clean?{ok:true}:{error:'privacy-clear'}
}
async function dispatch(m){
 const action=m.action
 let saved
 try{saved=await vault.get()}catch{
  await closeGate()
  if(action==='emergencyOff')return release({armed:true},false,true)
  return {error:'guard'}
 }
 const c=saved.config||{list:[],index:0,mode:'all',rules:''}
 if(!c.armed&&await blockedRule()){
  // Interrupted install/teardown: keep the block and offer manual recovery.
  await closeGate()
  Object.assign(c,{armed:true,kill:true,priorMode:c.priorMode||c.mode,mode:'all',phase:'recovery',applied:parked})
  await saveConfig(c)
 }
 if(action==='restore'||action==='tick'||action==='loss'){
  if(c.phase==='recovery')return
  if(c.armed)return action==='loss'?blocked(c,m.reason):audit(c)
  if(action==='restore'&&!c.kill&&c.applied)return transition(m)
  return
 }
 if(action==='status')return native('status')
 if(action==='probe'){
  if(c.armed&&c.phase!=='live')return {error:'busy'}
  return c.armed?audit(c):native('probe')
 }
 if(action==='cores')return coreRequest('cores')
 if(action==='ping'){
  const group=c.list[c.index]
  if(c.armed||c.applied||!group||(c.revision||0)!==(m.revision||0)||!Number.isInteger(m.index)||!group.nodes[m.index])return {error:'busy'}
  return runNode(group,group.nodes[m.index],true)
 }
 if((m.revision||0)!==(c.revision||0))return {error:'busy'}
 c.revision=(c.revision||0)+1
 if(action==='disable'&&!c.kill)return {error:'busy'}
 if(action==='off'||action==='disable'){
  try{return await release(c,action==='disable')}
  catch{if(c.kill)return blocked({...c,kill:true,armed:true,mode:'all'},'control');return {error:'control'}}
 }
 if(action==='enable'){
  if(c.kill)return {error:'busy'}
  c.priorMode=c.mode
  c.kill=true
  c.mode='all'
  return c.applied?protect(c):saveConfig(c)
 }
 if(action==='edit'||action==='refresh'){
  if(c.armed||c.applied)return {error:'busy'}
  if(action==='refresh')return update(m.url,m.index)
  const {list,index,mode,rules}=m.config
  Object.assign(c,{list,index,mode:c.kill?'all':mode,rules})
  return saveConfig(c)
 }
 if(action==='rules'){
  if(c.kill||c.armed)return {error:'busy'}
  const data=localPAC(m.mode,m.rules,c.port||1)
  if(c.applied){
   if(!owns(await prefs.get({}),c.applied))return {error:'control'}
   await setPAC(data)
   if(!owns(await prefs.get({}),data))return {error:'control'}
   c.applied=data
  }
  Object.assign(c,{mode:m.mode,rules:m.rules})
  return saveConfig(c)
 }
 if(c.kill){
  if(action==='choose'){
   const item=c.list[c.index]
   if(!item||c.index!==m.group||item.index!==m.previous||item.updated!==m.updated||
      c.startedAt!==m.startedAt||!!c.applied!==m.live||!Number.isInteger(m.index)||!item.nodes[m.index])return {error:'busy'}
   item.index=m.index
   if(!c.armed)return saveConfig(c)
  }else if(action!==(c.armed?'retry':'connect'))return {error:'busy'}
  return protect(c)
 }
 if(!['choose','connect'].includes(action))return {error:'busy'}
 const result=await transition(m)
 if(action==='choose'&&result.retry){
  const prior=await transition({action:'restore'})
  return {error:result.error,restored:!!prior.ok}
 }
 return result
}
// Invalidate an outstanding probe immediately; serialize recovery with edits.
function loss(reason){
 epoch++
 if(!expected)return
 expected=''
 closeGate().catch(()=>{})
 enqueue(()=>dispatch({action:'loss',reason}))
}
prefs.onChange.addListener(p=>{if(expected&&!owns(p,expected))loss('control')})
for(const [name,value] of privacyValues)chrome.privacy.network[name]?.onChange.addListener(p=>{
 if(expected&&(p.levelOfControl!==owner||p.value!==value))loss('privacy')
})
chrome.proxy.onProxyError.addListener(e=>{if(e.fatal)loss('control')})
function inspectRoute(action){
 if(checking)return
 checking=true
 enqueue(()=>dispatch({action})).finally(()=>{checking=false}).catch(()=>{})
}
chrome.alarms.onAlarm.addListener(a=>{if(a.name===watch)inspectRoute('tick')})
chrome.runtime.onInstalled.addListener(()=>inspectRoute('restore'))
chrome.runtime.onStartup.addListener(()=>inspectRoute('restore'))
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
 if(sender.id!==chrome.runtime.id||sender.url?.split('?')[0]!==chrome.runtime.getURL('index.html'))return
 if(m?.action==='portableUpdate'){
  if(!globalThis.portableUpdates)return
  portableUpdates(m).then(reply,()=>reply({error:'host'}))
  return true
 }
 enqueue(()=>dispatch(m)).then(r=>{
  reply(r)
  if(r?.ok&&['off','disable'].includes(m.action))globalThis.portableUpdates?.({op:'resume'})
 },()=>reply({error:'guard'}))
 return true
})
// A native port cannot survive a worker restart. Revoke any old grant first.
enqueue(async()=>{
 await closeGate()
 if(await blockedRule()||(await vault.get()).config?.armed)await dispatch({action:'tick'})
})
