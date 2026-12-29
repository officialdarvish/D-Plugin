// Loaded exclusively in Portable. Requests reach this handler after the
// extension's own index.html sender check in guard.js.
globalThis.portableUpdates=(()=>{
 const version=chrome.runtime.getManifest().version
 const clock='portable-updates',retry='portable-retry',later='portable-later'
 const hours=3600000, defaults={auto:true,notify:false,download:false,beta:false,history:[]}
 const db=chrome.storage.local
 let running=false
 const read=async()=>({...defaults,...(await db.get('updates')).updates})
 async function save(s){
  await db.set({updates:s})
  const badge=s.candidate?.version&&s.snooze<=Date.now()
  await chrome.action.setBadgeBackgroundColor({color:'#78cee6'})
  await chrome.action.setBadgeText({text:badge?'↑':''})
 }
 function request(action,s,core){
  return new Promise((resolve,reject)=>{
   const port=chrome.runtime.connectNative('com.selectroute.updater.portable')
   let done=false
   function finish(r){
    if(done)return
    done=true
    port.disconnect()
    if(r?.ok)resolve(r)
    else reject(Error(r?.error||'host'))
   }
   port.onDisconnect.addListener(()=>{void chrome.runtime.lastError;finish()})
   port.onMessage.addListener(r=>{
    if(Number.isInteger(r.percent)){db.set({updateProgress:r.percent});return}
    finish(r)
   })
   port.postMessage({action,version,beta:s.beta===true,target:s.candidate?.version||'',core:core||''})
  })
 }
 function details(s,r){
  s.previous=r.previous;s.priorCore=r.priorCore;s.cores=r.cores
 }
 async function announce(s){
  const v=s.candidate?.version
  if(!v||s.notified===v||s.snooze>Date.now()||!s.notify||!chrome.notifications)return
  const fa=(s.language||chrome.i18n.getUILanguage()).startsWith('fa')
  try{
   await chrome.notifications.create(clock,{type:'basic',iconUrl:'icon128.png',title:'D Plugin  '+v,
    message:fa?'نسخهٔ جدید آماده است. برای نصب، افزونه را باز کن.':'Update available. Open D Plugin to install.'})
   s.notified=v
  }catch{}
 }
 async function schedule(s){
  if(!s.auto){await chrome.alarms.clear(clock);await chrome.alarms.clear(retry);return}
  if(!await chrome.alarms.get(clock))await chrome.alarms.create(clock,{periodInMinutes:360})
 }
 async function fetchPackage(s){
  s.phase='download';await db.set({updateProgress:0});await save(s)
  const r=await request('download',s)
  s.cached=!!r.cached
 }
 async function check(s){
  s.phase='check';s.attempt=Date.now();await save(s)
  const r=await request('check',s)
  details(s,r)
  if(s.candidate?.version!==r.candidate.version){
   s.snooze=0;s.notified='';s.pending=''
  }
  s.candidate=r.candidate;s.cached=!!r.cached;s.checked=Date.now()
  await chrome.alarms.clear(retry)
  await announce(s)
  if(s.download&&s.candidate.version&&!s.cached)await fetchPackage(s)
 }
 async function apply(s,action,core){
  // Serialize only the actual change with route operations. Checks and
  // downloads never stall disconnects, health checks or the Kill Switch.
  return enqueue(async()=>{
   const c=(await vault.get()).config||{}
   if(c.armed||c.applied||await blockedRule()||(await prefs.get({})).levelOfControl===owner){
    if(action==='install'){s.pending=s.candidate.version;return}
    throw Error('connected')
   }
   if(hostPort){const p=hostPort;hostPort=null;p.disconnect()}
   s.pending='';s.phase=action;await save(s)
   const r=await request(action,s,core)
   details(s,r)
   const item={action,from:version,to:r.installed||core,at:Date.now()}
   s.history=[item,...s.history].slice(0,8)
   if(r.installed){
    s.candidate=null;s.cached=false;s.checked=0;s.snooze=0;s.phase=''
    s.result=r.installed
    await save(s)
    chrome.runtime.reload()
   }
  })
 }
 async function perform(m){
  if(running)return {error:'busy'}
  running=true
  let s
  try{
   s=await read()
   if(m.lang==='fa'||m.lang==='en')s.language=m.lang
   const interrupted=!!s.phase
   s.phase=''
   if(s.result===version){s.result='';s.error=''}
   if(m.op==='open'||m.op==='startup'){
    await schedule(s)
    if(s.auto&&!s.pending&&(!s.attempt||Date.now()-s.attempt>=(m.op==='startup'?0.25:6)*hours))m.op='check'
    else if(!s.cores||s.result||interrupted||m.op==='startup')m.op='status'
    else return {ok:true}
   }
   if(m.op==='timer'&&(!s.auto||s.pending))return {ok:true}
   if(m.op==='resume'&&(!s.pending||s.pending!==s.candidate?.version))return {ok:true}
   s.error=''
   switch(m.op){
   case 'timer':case 'check':await check(s);break
   case 'status':details(s,await request('status',s));break
   case 'preferences':
    if(!['auto','notify','beta','download'].includes(m.key)||typeof m.value!=='boolean')throw Error('invalid')
    s[m.key]=m.value
    await schedule(s)
    if(m.key==='beta'){
     s.pending='';s.candidate=null;s.cached=false;s.checked=0
     if(s.auto)await check(s)
    }
    if(m.key==='notify')await announce(s)
    if(m.key==='download'&&s.download&&s.candidate?.version&&!s.cached)await fetchPackage(s)
    break
   case 'later':
    s.snooze=Date.now()+24*hours;s.notified=''
    await chrome.alarms.create(later,{when:s.snooze});break
   case 'reminder':await announce(s);break
   case 'cancel':s.pending='';break
   case 'install':case 'resume':
    if(!s.candidate?.version||m.op==='install'&&m.target!==s.candidate.version)throw Error('stale')
    if(!s.cached)await fetchPackage(s)
    await apply(s,'install');break
   case 'rollback':case 'undoCore':case 'core':
    await apply(s,m.op,m.op==='core'?m.core:s.priorCore);break
   default:throw Error('invalid')
   }
   return {ok:true}
  }catch(e){
   if(s){
    s.error=e.message
    if(['stale','signature','package'].includes(s.error)){s.pending='';s.cached=false;s.candidate=null}
    if(s.auto&&['network','limit'].includes(s.error))await chrome.alarms.create(retry,{delayInMinutes:s.error==='limit'?65:30})
   }
   return {error:e.message}
  }finally{
   try{if(s){s.phase='';await save(s)}}finally{running=false}
  }
 }
 chrome.alarms.onAlarm.addListener(({name})=>{
  if(name===clock||name===retry)perform({op:'timer'})
  if(name===later)perform({op:'reminder'})
 })
 const start=()=>perform({op:'startup'})
 chrome.runtime.onInstalled.addListener(start)
 chrome.runtime.onStartup.addListener(start)
 chrome.notifications?.onClicked.addListener(id=>{if(id===clock)chrome.runtime.openOptionsPage()})
 return perform
})()
