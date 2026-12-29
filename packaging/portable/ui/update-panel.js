(()=>{
 const ui=(tag,parent,text,cls)=>{
  const e=document.createElement(tag)
  if(text)e.textContent=text
  if(cls)e.className=cls
  if(parent)parent.append(e)
  return e
 }
 const send=(op,params={})=>chrome.runtime.sendMessage({action:'portableUpdate',op,lang,...params})
 const version=chrome.runtime.getManifest().version
 const bar=ui('div',null,'','up-bar')
 bar.dataset.updater='';bar.hidden=true
 document.querySelector('main').before(bar)
 const headline=ui('b',bar)
 const view=ui('button',bar,tr('مشاهده','Review'))
 const dismiss=ui('button',bar,tr('۲۴ ساعت بعد','In 24 hours'))
 const panel=ui('div',null,'','card up-panel')
 panel.dataset.updater=''
 $('guardCard').after(panel)
 const top=ui('div',panel,'','up-line')
 ui('h2',top,tr('به‌روزرسانی برنامه','App updates'))
 ui('bdi',top,'v'+version,'up-version').dir='ltr'
 const label=ui('strong',panel)
 const status=ui('small',panel)
 status.setAttribute('role','status')
 const meter=ui('progress',panel);meter.max=100
 const notes=ui('a',panel,tr('تغییرات نسخه در گیت‌هاب ↗','Release notes on GitHub ↗'))
 notes.target='_blank';notes.rel='noopener noreferrer'
 const controls=ui('div',panel,'','tools')
 const check=ui('button',controls,tr('بررسی نسخه','Check now'))
 const install=ui('button',controls,'','primary')
 const options=ui('details',panel)
 ui('summary',options,tr('تنظیمات و سابقه','Preferences and history'))
 const toggles={}
 const settings={
  auto:tr('بررسی خودکار هر ۶ ساعت','Check every 6 hours'),
  notify:tr('اعلان سیستم','Desktop notifications'),
  download:tr('دانلود خودکار، نصب با تأیید من','Download automatically, ask before installing'),
  beta:tr('دریافت نسخه‌های آزمایشی','Include pre-releases')
 }
 for(const [key,text] of Object.entries(settings)){
  const row=ui('label',options)
  const input=ui('input',row);input.type='checkbox';toggles[key]=input
  ui('span',row,text)
  input.onchange=async()=>{
   if(key==='notify'&&input.checked){
    try{if(!await chrome.permissions.request({permissions:['notifications']}))input.checked=false}
    catch{input.checked=false}
   }
   await send('preferences',{key,value:input.checked})
  }
 }
 ui('small',options,tr('بررسی و دانلود مستقیماً از گیت‌هاب و خارج از مسیر کروم انجام می‌شود. هیچ اشتراک یا پروفایلی ارسال نمی‌شود.','Checks and downloads contact GitHub outside Chrome routing. No profiles or subscriptions are sent.'))
 const history=ui('div',options,'','up-history')
 const undo=ui('button',options)
 const clients=ui('details',panel)
 ui('summary',clients,tr('هسته‌های نصب‌شده','Installed clients'))
 ui('small',clients,tr('نسخهٔ تأییدشدهٔ همین بسته جایگزین فایل هستهٔ انتخابی می‌شود. ممکن است نسخهٔ دستی جدیدتر باشد.','Replaces the selected client with this build’s pinned version. A manual installation may be newer.'))
 const line=ui('div',clients,'','up-line')
 const list=ui('select',line);list.dir='ltr';list.setAttribute('aria-label',tr('نام هسته','Client name'))
 const sync=ui('button',line,tr('همگام‌سازی','Sync client'))
 const undoCore=ui('button',clients)
 const errors={
  host:tr('رابط آپدیت پیدا نشد. Setup-Portable.cmd را در محل نصب اجرا کن.','Run Setup-Portable.cmd in your Portable folder to register the updater.'),
  network:tr('اتصال به گیت‌هاب برقرار نشد. اینترنت را بررسی کن.','Cannot reach GitHub. Check your connection.'),
  limit:tr('محدودیت گیت‌هاب. یک ساعت دیگر امتحان کن.','GitHub rate limit. Retry in an hour.'),
  signature:tr('اصالت بسته تأیید نشد. نصب متوقف شد.','Signature or checksum invalid. Installation stopped.'),
  package:tr('بسته نامعتبر یا ناسازگار است.','Invalid or incompatible package.'),
  disk:tr('فضای خالی و دسترسی نوشتن در محل نصب را بررسی کن.','Check free space and write access in your Portable folder.'),
  locked:tr('فایل در حال استفاده است. برنامه‌های مرتبط را ببند و دوباره تلاش کن.','File in use. Close other instances and retry.'),
  recovery:tr('بازیابی کامل نشد. پوشهٔ .updates را نگه دار و راهنمای نصب را ببین.','Recovery incomplete. Keep .updates and see the installation guide.'),
  connected:tr('برای این عملیات ابتدا اتصال را قطع کن.','Disconnect before continuing.'),
  manual:tr('این نسخه نیاز به نصب دستی بستهٔ Portable دارد.','Install this Portable package manually.'),
  stale:tr('نسخه تغییر کرده است. دوباره بررسی کن.','The release has changed. Check again.'),
  busy:tr('آپدیتر مشغول است. کمی بعد دوباره امتحان کن.','Updater busy. Retry shortly.'),
  reload:tr('افزونه را در chrome://extensions دوباره بارگذاری کن.','Reload D Plugin in chrome://extensions.')
 }
 const phases={
  check:tr('بررسی نسخه در گیت‌هاب…','Checking GitHub…'),
  download:tr('دانلود و بررسی بسته…','Downloading and verifying…'),
  install:tr('پشتیبان‌گیری و نصب…','Backing up and installing…'),
  rollback:tr('بازگردانی نسخهٔ قبل…','Restoring previous version…'),
  core:tr('دریافت هستهٔ تأییدشده…','Fetching pinned client…'),
  undoCore:tr('بازگردانی هسته…','Restoring client…')
 }
 let data={}
 function renderPanel(s){
  data=s
  const v=s.candidate?.version
  const waiting=!!s.pending
  const time=s.checked?new Date(s.checked).toLocaleString(locale,{dateStyle:'short',timeStyle:'short'}):''
  bar.hidden=!v||!waiting&&s.snooze>Date.now()
  headline.textContent=waiting?tr('نصب پس از قطع اتصال','Install on disconnect'):tr('نسخهٔ جدید ','Update available ')+v
  dismiss.hidden=waiting
  label.textContent=v?'v'+v+(s.candidate.preview?tr(' · آزمایشی',' · Preview'):'')+' · '+(s.candidate.size/1048576).toFixed(1)+' MB'+(s.cached?tr(' · دانلود شد',' · Downloaded'):''):
   s.checked&&!s.error?tr('برنامه به‌روز است','You’re up to date'):tr('نسخهٔ قابل حمل ویندوز','Windows Portable')
  status.textContent=phases[s.phase]||(s.error?errors[s.error]||errors.disk:waiting?tr('پس از قطع دستی نصب می‌شود.','Waiting for you to disconnect.'):s.result?errors.reload:time?tr('آخرین بررسی · ','Last checked · ')+time:tr('نصب با تأیید شما انجام می‌شود.','You decide when to install.'))
  status.classList.toggle('up-error',!!s.error&&!s.phase)
  meter.hidden=s.phase!=='download'
  notes.hidden=!v
  if(v)notes.href='https://github.com/officialdarvish/D-Plugin/releases/tag/v'+encodeURIComponent(v)
  install.hidden=!v
  install.textContent=waiting?tr('لغو نصب زمان‌بندی‌شده','Cancel pending install'):s.cached?tr('نصب به‌روزرسانی','Install update'):tr('دانلود و نصب','Download & install')
  for(const [key,input] of Object.entries(toggles))input.checked=!!s[key]
  for(const e of [...panel.querySelectorAll('button,input,select'),dismiss])e.disabled=!!s.phase
  check.disabled=check.disabled||waiting
  undo.hidden=!s.previous;undo.textContent=tr('بازگشت به نسخهٔ ','Revert to ')+s.previous
  history.replaceChildren()
  for(const row of s.history||[])ui('small',history,new Date(row.at).toLocaleDateString(locale)+' · '+(row.action==='undoCore'||row.action==='rollback'?tr('بازگشت به ','Restored '):tr('نصب ','Installed '))+row.to)
  clients.hidden=!s.cores?.length&&!s.priorCore
  const chosen=list.value
  list.replaceChildren(...(s.cores||[]).map(k=>new Option(k,k,false,k===chosen)))
  line.hidden=!s.cores?.length
  undoCore.hidden=!s.priorCore;undoCore.textContent=tr('بازگردانی ','Restore ')+s.priorCore
 }
 view.onclick=()=>{page('settings');panel.scrollIntoView({block:'center'})}
 check.onclick=()=>send('check')
 dismiss.onclick=()=>send('later')
 install.onclick=()=>{
  if(data.pending)return send('cancel')
  if((s?.armed||s?.applied)&&!confirm(tr('دانلود اکنون انجام می‌شود و نصب بعد از قطع دستی اتصال خواهد بود. ادامه می‌دهی؟','Download now and install after you disconnect manually?')))return
  send('install',{target:data.candidate.version})
 }
 undo.onclick=()=>{if(confirm(tr('نسخهٔ قبلی برنامه بازگردانی شود؟','Restore the previous application version?')))send('rollback')}
 sync.onclick=()=>{if(confirm(tr('فایل‌های این هسته با نسخهٔ تأییدشده جایگزین شوند؟','Replace this client with the pinned build?')))send('core',{core:list.value})}
 undoCore.onclick=()=>{if(confirm(tr('نسخهٔ قبلی هسته برگردد؟','Restore the previous client?')))send('undoCore')}
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local')return
  if(changes.updates)renderPanel(changes.updates.newValue)
  if(changes.updateProgress)meter.value=changes.updateProgress.newValue
 })
 chrome.storage.local.get(['updates','updateProgress']).then(({updates,updateProgress})=>{
  renderPanel(updates||{auto:true});meter.value=updateProgress||0
  send('open')
 })
})()
