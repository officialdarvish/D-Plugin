const $=id=>document.getElementById(id),proxy=globalThis.chrome?.proxy?.settings,own='controlled_by_this_extension'
let s,current,busy=false,health=''
const sub=()=>s.list[+$('subs').value]
let writes=Promise.resolve(),editing=0
function save(){
 const draft=structuredClone(s),source=s
 editing++
 const next=writes.then(async()=>{
  if(source!==s)throw new DisplayError(issues.busy)
  const r=await call('edit',{config:draft})
  source.revision=r.revision
 })
 writes=next.catch(()=>{}).finally(()=>{editing--})
 return next
}
function requireOK(ok,msg){if(!ok)throw new DisplayError(msg)}
function remember(){
 if(!s||busy||s.armed)return
 $('msg').textContent=''
 if(current?.levelOfControl===own){
  $('pending').hidden=$('mode').value===s.mode&&$('rules').value.trim()===s.rules
  $('apply').textContent=tr('اعمال تغییرات روی اتصال','Apply changes')
  return
 }
 s.rules=$('rules').value;s.mode=$('mode').value
 if(sub())sub().index=Math.max(0,$('nodes').selectedIndex)
 save().catch(()=>error(tr('ذخیرهٔ تغییرات ممکن نشد','Could not save changes')))
}
function error(msg){$('msg').classList.add('error');$('msg').textContent=msg}
function nodes(){
 const x=sub()
 $('last').textContent=summary(x);$('last').className=x?.error?'failed':''
 $('nodes').replaceChildren(...(x?.nodes||[]).map((n,i)=>new Option(clean(n.label),i)))
 $('nodes').value=String(x?.index||0)
 if(x&&!x.nodes.length)$('nodes').add(new Option(tr('بدون سرور','No server'),'') )
 $('info').hidden=!!x&&!x.skip&&!x.expiry
 $('info').textContent=x?x.nodes.length+tr(' سرور • ',' servers • ')+x.skip+tr(' مورد رد شده',' skipped')+(x.skip&&x.skipReason?' • '+reasonText(x.skipReason):'')+(x.expiry?' • '+new Date(x.expiry*1000).toLocaleDateString(locale):''):tr('اشتراک اضافه کن','Add a subscription')
}
function render(){
 $('subs').replaceChildren(...s.list.map((x,i)=>new Option(clean(x.name),i)))
 $('subs').value=String(s.index);nodes()
 $('pairInfo').textContent=tr('اشتراک مستقیماً از پنل دریافت می‌شود. اجرای کانفیگ روی همین کامپیوتر است.','Subscriptions come directly from your provider. The engine runs on this computer.')
 $('mode').value=s.mode;$('rules').value=s.rules;$('rules').hidden=s.mode==='all'
 modeUI();listUI()
}
async function state(){
 current=await proxy.get({})
 const on=current.levelOfControl===own
 $('state').textContent=on?(health||tr('مسیر تنظیم شده • خروجی تست نشده','Route active • Exit untested')):s.applied?tr('هشدار • کنترل مسیر از دست رفته','Warning • Route control lost'):tr('قطع','Disconnected')
 $('active').textContent=on?clean(s.active)||tr('تنظیم قبلی','Previous configuration'):$('nodes').selectedOptions[0]?.textContent||tr('انتخاب سرور','Select server')
 for(const e of document.querySelectorAll('button,input,textarea,select'))if(!e.closest('[data-updater]'))e.disabled=busy||on&&!['off','probe','open'].includes(e.id)
 $('connect').hidden=on||!!s.applied
 $('pending').hidden=!on||($('mode').value===s.mode&&$('rules').value.trim()===s.rules)
 $('notice').hidden=!on
 $('notice').textContent=on?tr('برای ویرایش اشتراک، اتصال را قطع کنید.','Disconnect to edit subscriptions.'):''
 for(const el of document.querySelectorAll('[data-mode],#rules,#apply'))el.disabled=busy
 $('apply').textContent=on?tr('اعمال تغییرات روی اتصال','Apply changes'):tr('ذخیرهٔ مسیر','Save routing')
 $('off').hidden=!on&&!s.applied
 $('probe').hidden=!on
 for(const e of document.querySelectorAll('[data-page]'))e.disabled=busy
 for(const id of ['quick','refresh','remove','rename','subs','nodes'])$(id).disabled=busy||on||!s.list.length
 $('best').disabled=busy||on||!sub()?.nodes.length
 $('checkHost').disabled=busy
 $('probe').disabled=busy||!on
 $('language').disabled=$('sites').disabled=busy
 $('welcome').hidden=!!s.list.length||on
 $('scope').textContent=s.mode==='all'?tr('کل مرورگر','All Chrome'):tr('سایت‌های منتخب','Selected sites')
 document.body.classList.toggle('live',on)
 $('connect').lastChild.textContent=s.list.length?tr('اتصال','Connect'):tr('شروع','Start')
 paint()
}
async function importSub(update){
 let old=update?sub():null
 requireOK(update?old:$('url').value.trim(),tr('لینک اشتراک را وارد کن','Enter a subscription link'))
 let u
 try{u=new URL(update?old.url:$('url').value.trim())}catch{throw new DisplayError(tr('آدرس اشتراک نامعتبر است','Invalid subscription address'))}
 requireOK(u.protocol==='https:'&&!u.username&&!u.password&&!u.hash,tr('لینک HTTPS بدون نام کاربری یا رمز لازم است','Use HTTPS without credentials or a fragment'))
 const name=update?old.name:($('title').value.trim()||u.hostname)
 const origins=[u.origin.replace(/:\d+$/,'')+'/*']

 requireOK(await chrome.permissions.request({origins:[...new Set(origins)]}),tr('مجوز دامنه لازم است','Site permission required'))

 let i=update?s.index:s.list.findIndex(x=>x.url===u.href)
 if(i<0)i=s.list.push({name,url:u.href,index:0,nodes:[],skip:0,expiry:0})-1
 s.index=i
 await save()
 if(!update){$('url').value='';$('title').value=''}
 $('msg').textContent=tr('در حال دریافت سرورها…','Fetching servers…')
 const res=await chrome.runtime.sendMessage({action:'refresh',revision:s.revision,url:u.href,index:i})
 s=(await vault.get()).config
 render()
 if(res?.error)throw new DisplayError(reasonText(res.error)+(res.count?tr('؛ فهرست قبلی حفظ شد','. Previous list kept'):tr('؛ لینک ذخیره است. به‌روزرسانی را بزن','. Link saved. Try Refresh')))
 requireOK(res?.count,tr('پاسخ دریافت نشد؛ دوباره به‌روزرسانی کن','No response. Try Refresh'))
 return tr('دریافت موفق • ','Updated • ')+res.count+tr(' سرور',' servers')+(sub()?.skip?' · '+sub().skip+tr(' رد شد. ',' skipped. ')+reasonText(sub().skipReason):'')

}
const need17=tr('برای پشتیبانی از این سرور، Setup-Portable.cmd نسخهٔ ۱.۷ را اجرا و کروم را دوباره باز کنید.','This server needs Bridge 1.7. Run Setup-Portable.cmd and restart Chrome.')
const issues={guard:tr('مسدودسازی تأیید نشد. مجوزها را بررسی کنید.','Block unconfirmed. Check permissions.'),upgrade:need17,privacy:tr('مرورگر اجازهٔ محدودکردن پیش‌بینی شبکه و WebRTC را نداد. افزونه یا سیاست دیگری ممکن است کنترل را در اختیار داشته باشد.','Chrome could not restrict network prediction and WebRTC. Check other extensions or policies.'), 'privacy-clear':tr('مسیر Chrome قطع شد اما بازیابی بعضی تنظیمات حریم خصوصی تأیید نشد. افزونه را غیرفعال کن.','Route cleared. Privacy restoration unconfirmed. Disable the extension.'),host:tr('رابط ویندوز پیدا نشد. نصب رابط ویندوز و تطابق شناسهٔ فروشگاه را بررسی کن.','Check the Windows Bridge installation and extension ID, then retry.'),engine:tr('اجرای xray.exe ناموفق بود','Could not start xray.exe'),config:tr('هسته کانفیگ را نپذیرفت. پارامترها و نسخهٔ هسته را بررسی کن.','Engine rejected configuration. Check settings and engine version.'),unsupported:tr('این ترکیب پروتکل یا انتقال پشتیبانی نمی‌شود','Unsupported protocol or transport'),control:tr('مرورگر کنترل مسیر را نپذیرفت','Chrome denied route control'),expired:tr('سرور موجود نیست یا اشتراک منقضی شده','Server missing or subscription expired'),probe:tr('آزمون HTTPS موفق نبود. تنظیم مسیر حفظ شده است.','HTTPS test failed. Route retained.'),stopped:tr('هسته متوقف است. قطع و دوباره وصل کن.','Engine stopped. Disconnect and reconnect.'),busy:tr('درخواست قبلی هنوز تمام نشده','Previous request still running'),timeout:tr('مهلت ارتباط با هسته پایان یافت','Engine timed out'),port:tr('پورت داخلی آماده نیست','Local port unavailable')}
Object.assign(issues,{
 engine:tr('اجرای هسته ناموفق بود','Could not start the selected core'),
 profile:tr('پروفایل محلی پیدا نشد یا معتبر نیست. راهنمای قالب فایل را ببینید.','Local profile missing or invalid. Check the file format guide.'),
 adapter:tr('اتصال ویندوز یا نشانی تنظیم‌شده فعال نیست.','Windows adapter or configured address is offline.'),
 research:tr('تأیید استفادهٔ پژوهشی لازم است.','Research use must be confirmed.'),
 upgradeInbound:tr('رابط جدید D Plugin برای WireGuard و VLESS بدون TLS لازم است.','Update D Plugin Bridge for WireGuard and plain VLESS support.'),
 upgradeCore:tr('رابط ۱.۸ لازم است. نسخهٔ جدید را نصب و کروم را دوباره باز کنید.','Install Bridge 1.8 and restart Chrome.'),
 missingCore:tr('فایل اجرایی هسته یا وابستگی آن نصب نشده است.','Install the core executable and its dependencies.')
})
async function call(action,args={}){
 const r=await chrome.runtime.sendMessage({action,revision:s.revision,...args})
 requireOK(r&&!r.error,issues[r?.error]||tr('پاسخ هسته معتبر نیست','Invalid engine response'))
 return r
}
const method='proxy-head-keepalive'
const upgrade=tr('رابط ۱.۵ لازم است. رابط را به‌روز کنید.','Update the Bridge to 1.5 and reload the extension.')
function validSample(r){return r?.mode===method&&Number.isSafeInteger(r.ms)&&r.ms>0}
async function probe(){
 ice.setProbe(null)
 $('measured').textContent='…'
 const p=await proxy.get({})
 requireOK(p.levelOfControl===own&&p.value.pacScript?.data===s.applied,tr('کنترل مسیر تأیید نشد','Route control unconfirmed'))
 const previous=health
 try{
  const ready=await call('status')
  requireOK(ready.mode===method,upgrade)
  requireOK(ready.running&&ready.port===s.port,issues.stopped)
  const r=await call('probe')
  const after=await proxy.get({})
  requireOK(r.port===s.port&&after.levelOfControl===own&&after.value.pacScript?.data===s.applied,issues.control)
  requireOK(validSample(r),issues.probe)
  ice.setProbe(r.ms)
  health=tr('متصل • تأیید HTTPS در ','Connected • HTTPS verified at ')+new Date().toLocaleTimeString(locale)
  return ''
 }catch(e){
  health=[issues.stopped,issues.control,issues.host].includes(e.message)?tr('ارتباط تأیید نشد','Connection unconfirmed'):previous.startsWith(tr("متصل","Connected"))?tr("متصل • آزمون ناموفق","Connected • Test failed"):previous
  throw e
 }
}
let stopBatch=false
$('stopBatch').onclick=()=>{stopBatch=true;$('stopBatch').disabled=true;$('stopBatch').textContent=tr('توقف پس از این سرور…','Stopping after this server…')}
async function measureList(){
 const x=sub()
 requireOK(x?.nodes.length,tr('ابتدا اشتراک اضافه کنید','Add a subscription first'))
 const ready=await call('status')
 requireOK(ready.mode===method,upgrade)
 requireOK(!ready.running&&!s.applied,issues.busy)
 requireOK(ready.vlessEncryption||!x.nodes.some(n=>needsNewHost(n.line)),need17)
 requireOK(ready.inboundFormats||!x.nodes.some(n=>needsInboundHost(n.line)),issues.upgradeInbound)
 if(!confirm(tr('برای انتخاب سریع‌ترین سرور، هر سرور جداگانه با هستهٔ انتخابی و دو درخواست HEAD به example.com بررسی می‌شود. سرورهای اشتراک می‌توانند IP شما و سایت آزمون IP خروجی را ببینند. ادامه می‌دهید؟','Test each server in turn using the selected core and two HEAD requests to example.com? Servers see your IP and the test site sees the exit IP. The fastest successful server will be selected.')))return
 if(!allowTransport(x.nodes))return
 stopBatch=false
 const stop=$('stopBatch'),times=[]
 stop.hidden=false;stop.disabled=false;stop.textContent=tr('توقف آزمون','Stop test')
 $('msg').textContent=''
 try{
  for(const node of x.nodes){
   if(stopBatch)break
   $('progress').textContent=tr('سنجش سرور ','Testing ')+(times.length+1)+' / '+x.nodes.length
   const r=await chrome.runtime.sendMessage({action:'ping',revision:s.revision,index:times.length})
   if(!r||['host','timeout','busy','engine','upgradeCore','upgradeInbound','missingCore','research'].includes(r.error))throw new DisplayError(issues[r?.error]||issues.host)
   if(!r.error&&r.mode!==method)throw new DisplayError(upgrade)
   times.push(validSample(r)?r.ms:-1)
  }
 }finally{stop.hidden=true;$('progress').textContent=''}
 if(stopBatch)return tr('آزمون متوقف شد. انتخاب تغییر نکرد.','Test stopped. Selection unchanged.')
 const fastest=times.reduce((a,t,i)=>t>0&&(a<0||t<times[a])?i:a,-1)
 requireOK(fastest>=0,tr('هیچ سروری پاسخ معتبر روی اتصال پایدار نداد.','No server returned a valid Keep-Alive response.'))
 const latest=(await vault.get()).config
 requireOK(JSON.stringify(latest)===JSON.stringify(s),tr('تنظیمات تغییر کرده است. صفحه را دوباره باز کنید.','Settings changed. Reopen this page.'))
 x.index=fastest;await save();nodes();listUI()
 times.forEach((v,i)=>$('nodes').options[i].textContent=(v<0?'—':v+' ms')+' • '+clean(x.nodes[i].label))
 return tr('کمترین زمان پاسخ • ','Lowest response time • ')+times[fastest]+' ms'
}


function route(){
 const rules=$('rules').value.trim(),all=$('mode').value==='all'
 requireOK(all||rules,tr('حداقل یک دامنه لازم است','Enter at least one domain'))
 return {data:localPAC($('mode').value,rules,s.port||1),rules,all}
}
async function applyRules(){
 const {rules}=route()
 const on=!!s.applied
 await call('rules',{mode:$('mode').value,rules})
 return on?tr('مسیر جدید در Chrome اعمال شد','New route applied in Chrome'):tr('تنظیمات مسیر ذخیره شد','Routing saved')
}
function allowTransport(nodes){
 return !nodes.some(n=>plainForward(n.line))||confirm(tr('این انتخاب شامل پروکسی بدون TLS است. مسیر تا پروکسی و اطلاعات ورود آن ممکن است قابل مشاهده باشند. ادامه می‌دهید؟','This selection includes a proxy without TLS. The proxy login and traffic to the proxy may be visible on the network. Continue?'))
}
async function connect(){
 if(!allowTransport([sub()?.nodes[get('nodes').selectedIndex]||{}]))return
 const {rules}=route()
 if(!confirm(tr('با اتصال، مقصدها و ترافیک مشمول به هستهٔ محلی و سرور انتخابی سپرده می‌شوند. تنظیمات پروکسی، پیش‌بینی شبکه و WebRTC این پروفایل تا قطع دستی تغییر می‌کنند. هنگام اجرای دوباره، تلاش برای اتصال تکرار می‌شود. ادامه می‌دهی؟','Selected traffic and destinations will pass through the selected local core and your server. Profile proxy, network prediction and WebRTC settings change until manual disconnect. Chrome will retry on restart. Continue?')))return
 Object.assign(s,{rules,mode:$('mode').value,index:+$('subs').value})
 sub().index=+$('nodes').value
 if(!s.kill)await save()
 health=''
 await call('connect')
 health=tr('متصل • خروجی تست نشده','Connected • Exit untested')
 s=(await vault.get()).config
 return ''
}
function guardUI(ok){
 const active=!!s.kill,armed=!!s.armed
 $('guardName').textContent=tr('کلید قطع اضطراری','Kill Switch')
 const toggle=$('killSwitch')
 toggle.setAttribute('aria-checked',String(active))
 toggle.disabled=busy
 toggle.textContent=active?tr('روشن','On'):tr('خاموش','Off')
 $('guardHint').textContent=active?
  tr('کل کروم • خاموش کردن، اتصال را قطع می‌کند و حالت قبلی را برمی‌گرداند.','All Chrome • Turning off disconnects and restores your previous mode.'):
  tr('پس از اتصال، اگر تونل قطع شود ترافیک وب کل کروم را می‌بندد.','Block Chrome web traffic if the tunnel fails after you connect.')
 $('guardBar').hidden=!active
 $('atlasMode').hidden=$('sites').hidden=$('rulesGroup').hidden=active
 if(!active)return
 for(const el of document.querySelectorAll('[data-choice],[data-mode],#rules,#apply'))el.disabled=true
 $('guardStatus').textContent=tr('قطع اضطراری • کل کروم','Kill Switch · All Chrome')
 $('retry').textContent=tr('تلاش دوباره','Reconnect')
 $('retry').hidden=!armed||ok
 $('retry').disabled=busy
 if(!armed){
  $('guardStatus').textContent=tr('قطع اضطراری • آمادهٔ اتصال','Kill Switch · Standby')
  return
 }
 $('off').hidden=false
 $('off').disabled=busy
 $('connect').hidden=true
 $('probe').disabled=busy||!ok
 for(const el of document.querySelectorAll('#manage :is(button,input),#subs,#nodes,#quick,#deskSub,#best'))el.disabled=true
 const phase={checking:tr('در حال اتصال…','Connecting…'),blocked:tr('وب مسدود است','Web blocked'),unsafe:issues.guard,recovery:tr('مسدود • بازیابی دستی','Blocked · Recovery')}
 $('state').textContent=ok?tr('متصل','Connected'):phase[s.phase]||tr('کنترل مسیر از دست رفت','Route control lost')
 if(s.failure&&!ok){
  const reasons={control:tr('کنترل مسیر','Proxy control'),privacy:tr('حریم خصوصی','Privacy'),probe:tr('آزمون HTTPS','HTTPS check'),host:tr('رابط در دسترس نیست','Bridge offline'),config:tr('کانفیگ نامعتبر','Invalid config'),stopped:tr('توقف هسته','Engine stopped')}
  $('guardStatus').textContent=reasons[s.failure]||tr('قطع اضطراری • خطا','Kill Switch · Error')
  $('guardStatus').title=issues[s.failure]||issues.guard
 }
}
const actions={
 coreCheck:inspectCores,coreAdd:()=>addCore(),
 async killSwitch(){
  const warning=s.kill?
   tr('قطع اضطراری خاموش و اتصال قطع می‌شود. حالت قبلی برمی‌گردد و مرور مستقیم ممکن می‌شود. ادامه می‌دهید؟','Turn off Kill Switch, disconnect and restore the previous mode? Direct browsing may resume.'):
   tr('همهٔ سایت‌ها از سرور انتخابی می‌گذرند. از شروع اتصال تا قطع دستی، شکست آزمون وب را می‌بندد. هر ۳۰ ثانیه دو درخواست HEAD از تونل به example.com ارسال می‌شود و IP خروجی را می‌بیند. اتصال فعلی دوباره برقرار شود؟','Route all Chrome sites through the chosen server and reconnect if active? From Connect until manual disconnect, failed checks block browsing. Two HEAD requests via the tunnel to example.com every 30 seconds expose the exit IP to that site.')
  if(!confirm(warning))return
  health=''
  await call(s.kill?'disable':'enable')
 },
 async retry(){health='';await call('retry')},

 async checkHost(){
 const r=await call('status')
 requireOK(r.mode===method,upgrade)
 requireOK(r.vlessEncryption||!s.list.some(x=>x.nodes.some(n=>needsNewHost(n.line))),need17)
 requireOK(r.inboundFormats||!s.list.some(x=>x.nodes.some(n=>needsInboundHost(n.line))),issues.upgradeInbound)
 if(r.inboundFormats)return tr('رابط ۱.۸.۱ آماده است','Bridge 1.8.1 ready')
 if(r.localProfiles)return tr('رابط ۱.۸ آماده است','Bridge 1.8 ready')
 if(r.vlessEncryption)return tr('رابط ۱.۷ آماده است','Bridge 1.7 ready')
 return r.running?tr('هسته در حال اجراست','Engine running'):tr('رابط ویندوز آماده است. هسته هنگام اتصال اجرا می‌شود.','Windows Bridge ready. Engine starts on connection.')
 },
 best:measureList,
 async off(){
 if(s.armed&&!confirm(tr('قطع دستی، مسدودسازی را تا اتصال بعدی برمی‌دارد. مرور عادی ممکن است مستقیم باشد. ادامه می‌دهید؟','Disconnect and unblock until the next connection? Browsing may go direct.')))return
 health='';await call('off');s=(await vault.get()).config;return tr('مسیر Chrome بازیابی شد','Chrome routing restored')},
 apply:applyRules,
 add:()=>importSub(false),refresh:()=>sub()?.localEngine?addCore(true):importSub(true),connect,probe,
 async remove(){if(sub()&&await ask(true)){s.list.splice(s.index,1);s.index=Math.max(0,s.index-1);await save();render();return tr('اشتراک حذف شد','Subscription removed')}},
 async rename(){if(sub()&&await ask(false)){const name=$('newName').value.trim();requireOK(name,tr('نام نمی‌تواند خالی باشد','Enter a name'));sub().name=name.slice(0,60);await save();render();return tr('نام ذخیره شد','Name saved')}},
 open:()=>chrome.runtime.openOptionsPage()
}
$('quick').onclick=()=>$('refresh').click()
for(const [id,fn] of Object.entries(actions))$(id).onclick=async()=>{
 if(busy||!s)return
 if(id==='connect'&&sub()&&!sub().nodes.length){page('manage');error(tr('ابتدا اشتراک را به‌روزرسانی کن','Refresh this subscription first'));return}
 if(id==='connect'&&!s.list.length){page('manage');showAdd();$('url').focus();error(tr('لینک اشتراک سنایی را وارد کن','Enter your Sanaei subscription link'));return}
 $('msg').classList.remove('error')
 if(['connect','off'].includes(id))document.body.dataset.signal='waiting';if(id==='connect')$('state').textContent=tr('در حال اتصال…','Connecting…');busy=true;document.querySelectorAll('button:not(dialog button),input:not(dialog input),textarea,select').forEach(b=>{if(!b.closest('[data-updater]'))b.disabled=true});$('msg').textContent=tr('در حال اجرا…','Working…')
 try{await writes;const message=await fn()
 if(id==='add')$('addbox').open=false
 if(id==='add'||id==='apply')page('home')
 $('msg').textContent=message||''}catch(e){if(['connect','off'].includes(id))health=tr('ارتباط تأیید نشد','Connection unconfirmed');$('msg').classList.add('error');$('msg').textContent=e instanceof DisplayError?e.message:known[e.message]?reasonText(e.message):tr('درخواست کامل نشد. مجوز و تنظیمات را بررسی کن.','Request failed. Check permissions and settings.')}
 finally{
  try{
   const fresh=(await vault.get()).config
   if(fresh&&JSON.stringify(fresh)!==JSON.stringify(s)){s=fresh;render()}
  }finally{busy=false;await state()}
 }
}
$('subs').onchange=()=>{s.index=+$('subs').value;nodes();listUI();remember();$('best').disabled=!sub()?.nodes.length;paint()}
$('mode').onchange=modeUI
$('nodes').onchange=()=>{$('active').textContent=$('nodes').selectedOptions[0]?.textContent||'';remember();paint()}
$('rules').oninput=remember
$('msg').onclick=()=>$('msg').textContent=''
$('msg').title=tr('برای بستن کلیک کن','Click to dismiss')
for(const [field,action] of Object.entries({title:'add',url:'add'})){
 $(field).onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$(action).click()}}
}
async function init(){

 try{s=(await vault.get()).config||{list:[],index:0,mode:'all',rules:''}}catch{
  // Never erase unreadable subscription data to recover a stuck browser.
  const reset=document.createElement('button')
  reset.textContent=tr('قطع اضطراری و آزاد کردن مرورگر','Disconnect and unblock browsing')
  reset.onclick=async()=>{
   if(!confirm(tr('مرور مستقیم ممکن می‌شود. داده‌ها پاک نمی‌شوند. پس از بازیابی تنظیمات، اتصال ممکن است برگردد. ادامه می‌دهید؟','Allow direct browsing? Saved data will stay intact. The route may return if storage recovers.')))return
   const r=await chrome.runtime.sendMessage({action:'emergencyOff'})
   if(r?.ok)reset.textContent=tr('مرورگر آزاد شد','Browsing unblocked')
   else error(issues[r?.error]||issues.guard)
  }
  document.querySelector('main').replaceChildren(reset)
  document.querySelector('nav').hidden=true
  error(tr('تنظیمات خوانده نشد.','Cannot read settings.'))
  return
 }
 render();await state()
 if(!s.armed&&current.levelOfControl===own&&s.applied){
  try{
   const r=await call('status')
   health=r.running&&r.port===s.port?tr('متصل • خروجی تست نشده','Connected • Exit untested'):tr('هسته متوقف است • قطع و دوباره وصل کن','Engine stopped • Reconnect')
  }catch{health=tr('ارتباط با هسته قطع است','Engine unreachable')}
  await state()
 }
}
if(proxy){
setupEngines()
proxy.onChange.addListener(()=>{if(s&&!busy){health='';$('msg').textContent='';state()}})
vault.events.onmessage=async()=>{
 if(busy||editing)return
 const {config}=await vault.get()
 if(!busy&&!editing&&config&&JSON.stringify(config)!==JSON.stringify(s)){s=config;health='';render();await state()}
}
init().catch(()=>error(tr('بارگذاری تنظیمات ناموفق بود. افزونه را از chrome://extensions دوباره بارگذاری کن.','Could not load settings. Reload in chrome://extensions.')))
}else{
 $('notice').hidden=false
 $('notice').textContent=tr('این صفحه باید از آیکون افزونه باز شود. در chrome://extensions حالت Developer mode را فعال و با Load unpacked پوشهٔ SelectRoute را انتخاب کن.','Open from the extension icon. In chrome://extensions enable Developer mode and load the SelectRoute folder with Load unpacked.')
 document.querySelector('main').hidden=true
 document.querySelector('nav').hidden=true
 $('open').hidden=true
}
