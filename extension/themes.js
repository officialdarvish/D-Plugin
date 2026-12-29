const words={
 settings:tr('تنظیمات','Settings'),appearance:tr('ظاهر افزونه','Appearance'),rules:tr('قوانین سایت','Site rules'),
 route:tr('مسیر ترافیک شما','Your traffic route'),mode:tr('محدودهٔ اتصال','Routing mode'),
 selected:tr('فقط سایت‌های انتخابی','Selected sites only'),all:tr('کل کروم','All Chrome'),
 switch:tr('انتخاب سریع سرور','Switch server'),draft:tr('تغییرات را در قوانین سایت اعمال کنید.','Apply changes in Site rules.')}
for(const el of document.querySelectorAll('[data-copy]'))el.append(words[el.dataset.copy])
const get=id=>document.getElementById(id)
function setSkin(){
 const name=localStorage.getItem('dp.theme')
 get('theme').value=document.documentElement.dataset.theme=['atlas','indigo'].includes(name)?name:'onyx'
}
setSkin()
get('theme').onchange=()=>{localStorage.setItem('dp.theme',get('theme').value);setSkin();paint()}
window.addEventListener('storage',e=>{if(e.key==='dp.theme'){setSkin();if(s)state()}})
get('search').placeholder=tr('جستجوی سرور…','Search servers…')
get('search').setAttribute('aria-label',get('search').placeholder)
get('deskSub').setAttribute('aria-label',tr('اشتراک','Subscription'))
get('deskSub').onchange=()=>{get('subs').value=get('deskSub').value;get('search').value='';get('subs').onchange()}
get('search').oninput=servers
get('mainAction').onclick=()=>get(get('off').hidden?'connect':'off').click()

for(const b of document.querySelectorAll('[data-choice]'))b.onclick=()=>{
 document.querySelector('[data-mode='+b.dataset.choice+']').click()
 paint()
 if(!get('pending').hidden||b.dataset.choice==='some'&&!get('rules').value.trim())get('sites').click()
}
function servers(){
 const box=get('results'),q=get('search').value.trim().toLowerCase()
 box.replaceChildren()
 const locked=get('nodes').disabled
 const list=sub()?.nodes||[]
 list.forEach((n,i)=>{
  const label=clean(n.label)
  if(!label.toLowerCase().includes(q))return
  const row=document.createElement('button'),name=document.createElement('bdi'),tag=document.createElement('span')
  name.dir='ltr';name.textContent=label
  const selected=i===get('nodes').selectedIndex
  row.setAttribute('aria-pressed',selected)
  tag.textContent=selected?tr('انتخاب‌شده','Selected'):locked?tr('قفل','Locked'):tr('انتخاب','Select')
  row.disabled=locked||busy
  row.append(name,tag)
  row.onclick=()=>{get('nodes').selectedIndex=i;get('nodes').onchange();box.querySelector('[aria-pressed=true]')?.focus()}
  box.append(row)
 })
 if(!box.children.length)box.textContent=list.length?tr('نتیجه‌ای پیدا نشد','No matches'):tr('سروری موجود نیست','No servers yet')
}
function paint(){
 if(!s)return
 const controlled=current?.levelOfControl===own
 const matched=controlled&&s.applied&&current.value?.pacScript?.data===s.applied
 const ok=matched&&(s.armed?s.phase==='live':health.startsWith(tr('متصل','Connected')))
 document.body.dataset.signal=ok?'on':controlled||s.applied?'warning':'off'
 if(controlled&&!matched)get('state').textContent=tr('مسیر تأیید نشد • ابتدا قطع کنید','Route unconfirmed • Disconnect first')
 const all=s.mode==='all'
 get('scope').textContent=all?words.all:words.selected
 get('outside').textContent=all?tr('درخواست‌های قابل مسیریابی کروم','Proxy-eligible Chrome requests'):tr('سایر سایت‌ها مستقیم باز می‌شوند','Other sites connect directly')
 get('via').textContent=get('active').textContent
 get('mapServer').disabled=busy
 get('destination').textContent=all?words.all:tr('سایت‌های منتخب','Selected sites')
 get('mapTitle').textContent=ok?words.route:tr('مسیر پیشنهادی','Planned route')
 get('serverLabel').textContent=ok?tr('سرور فعال','Active server'):tr('سرور انتخابی','Selected server')
 const total=new Set(s.rules.split(/[\s,،]+/).filter(Boolean)).size
 get('count').textContent=all?words.all:total.toLocaleString(locale)+tr(' دامنه',total===1?' domain':' domains')
 get('mainAction').textContent=get('off').hidden?get('connect').textContent:get('off').textContent
 for(const id of ['theme','search','mainAction','serverCard'])get(id).disabled=busy
 for(const b of document.querySelectorAll('[data-choice]')){
  b.disabled=busy;b.setAttribute('aria-pressed',get('mode').value===b.dataset.choice)
 }
 get('draft').hidden=get('pending').hidden
 get('deskSub').replaceChildren(...Array.from(get('subs').options,o=>new Option(o.text,o.value)))
 get('deskSub').selectedIndex=get('subs').selectedIndex
 get('deskSub').disabled=get('subs').disabled
 refreshCard()
 servers()
 ice.update(ok)
 panels()
 guardUI(!!ok)
 paintCore()
}

get('mapServer').onclick=()=>get('serverCard').click()
for(const b of document.querySelectorAll('button[data-page=home]'))b.addEventListener('click',()=>{if(s)paint()})

const card=get('serverCard'),picker=get('configPicker'),rows=get('configRows'),query=get('filterConfigs'),applyChoice=get('applyChoice')
let chosen=-1,snapshot
const pickText=tr('انتخاب سرور','Choose server')
get('pickTitle').append(pickText)
query.placeholder=tr('جستجوی کانفیگ…','Search configurations…')
query.setAttribute('aria-label',query.placeholder)
get('backChoice').textContent=tr('انصراف','Cancel')
function refreshCard(){
 const n=sub()?.nodes[get('nodes').selectedIndex]
 card.disabled=busy||!n
 const title=clean(current?.levelOfControl===own?s.active:n?.label)
 if(n&&title){
  get('active').textContent=title.replace(/ · (?:vless|vmess|trojan|ss) \/ [^·]+$/i,'')||title
  get('via').textContent=get('active').textContent
  card.title=pickText+' · '+title
 }else card.title=pickText
 if(!picker.hidden){
  if(snapshot.item!==sub()||snapshot.previous!==sub()?.index)closePicker(false)
  else drawPicker()
 }
}
function closePicker(focus=true){
 picker.hidden=true
 get('home').classList.remove('choosing')
 card.setAttribute('aria-expanded','false')
 if(focus)card.focus({preventScroll:true})
}
function markChoice(){
 for(const row of rows.querySelectorAll('button')){
  const active=+row.value===chosen
  row.setAttribute('aria-pressed',active)
  row.tabIndex=active?0:-1
 }
 if(!rows.querySelector('[tabindex="0"]')&&rows.firstElementChild)rows.firstElementChild.tabIndex=0
 applyChoice.disabled=busy||chosen===snapshot.previous||!rows.querySelector('[aria-pressed=true]')
 applyChoice.textContent=busy?tr('در حال تغییر…','Switching…'):snapshot.live?tr('تغییر و اتصال مجدد','Switch & reconnect'):tr('انتخاب','Select')
}
function drawPicker(){
 const q=query.value.trim().toLowerCase()
 rows.replaceChildren()
 snapshot.item.nodes.forEach((n,i)=>{
  const label=clean(n.label)||tr('سرور','Server')
  if(q&&!label.toLowerCase().includes(q)&&String(i+1)!==q)return
  const row=document.createElement('button'),number=document.createElement('small'),name=document.createElement('bdi'),mark=document.createElement('span')
  number.textContent=String(i+1).padStart(2,'0')
  name.dir='ltr';name.textContent=label
  row.title=label;row.value=i
  if(encryptedVless(n.line))mark.textContent='VLESS+'
  if(i===snapshot.previous)mark.textContent=tr('فعلی','Current')
  row.disabled=busy;row.append(number,name,mark)
  row.onclick=()=>{chosen=i;markChoice();get('pickError').textContent=''}
  rows.append(row)
 })
 if(!rows.children.length)rows.textContent=tr('نتیجه‌ای پیدا نشد','No matches')
 query.disabled=get('backChoice').disabled=busy
 markChoice()
}
card.onclick=()=>{
 if(busy||!sub()?.nodes.length)return
 get('msg').textContent=get('pickError').textContent=query.value=''
 snapshot={item:sub(),previous:sub().index,live:!!s.applied||current?.levelOfControl===own}
 chosen=snapshot.previous
 get('pickSub').textContent=clean(sub().name)+' · '+sub().nodes.length.toLocaleString(locale)
 picker.hidden=false
 get('home').classList.add('choosing')
 card.setAttribute('aria-expanded','true')
 drawPicker()
 document.querySelector('main').scrollTop=0
 rows.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'})
 query.focus({preventScroll:true})
}
query.oninput=drawPicker
get('backChoice').onclick=()=>closePicker()
picker.onkeydown=e=>{
 if(busy||e.isComposing)return
 if(e.key==='Escape'){e.preventDefault();closePicker();return}
 if(e.target===query&&e.key==='Enter'){e.preventDefault();rows.firstElementChild?.click();if(!applyChoice.disabled)applyChoice.focus();return}
 if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return
 if(e.target===query&&['Home','End'].includes(e.key))return
 e.preventDefault()
 const row=e.target.closest('#configRows button')
 const next=e.key==='Home'?rows.firstElementChild:e.key==='End'?rows.lastElementChild:e.key==='ArrowDown'?row?.nextElementSibling||rows.firstElementChild:row?.previousElementSibling||rows.lastElementChild
 next?.focus()
 next?.scrollIntoView({block:'nearest'})
}
for(const b of document.querySelectorAll('button[data-page]'))b.addEventListener('click',()=>closePicker(false))
applyChoice.onclick=async()=>{
 if(busy||applyChoice.disabled||snapshot.item!==sub())return
 const {live,previous,item}=snapshot
 if(live&&!allowTransport([item.nodes[chosen]]))return
 const draft=get('pending').hidden?null:[get('mode').value,get('rules').value]
 busy=true
 document.querySelectorAll('button,input,textarea,select').forEach(el=>el.disabled=true)
 markChoice()
 if(live){health='';document.body.dataset.signal='waiting';ice.setProbe(null)}
 let result
 try{
  result=await chrome.runtime.sendMessage({action:'choose',revision:s.revision,index:chosen,group:s.index,previous,live,updated:item.updated,startedAt:s.startedAt})
  s=(await vault.get()).config
  render()
  if(draft&&s.applied){get('mode').value=draft[0];get('rules').value=draft[1];modeUI()}
  snapshot.item=sub()
  if(result?.ok&&sub()?.index===chosen){
   if(live)health=tr('متصل • خروجی تست نشده','Connected • Exit untested')
   closePicker(false)
  }else if(result?.restored){
   health=tr('متصل • خروجی تست نشده','Connected • Exit untested')
   get('pickError').textContent=tr('تغییر ناموفق بود. سرور قبلی دوباره وصل شد.','Switch failed. Previous server restored.')
  }else throw Error()
 }catch{
  closePicker(false)
  if(live)health=tr('ارتباط تأیید نشد','Connection unconfirmed')
  error(issues[result?.error]||tr('تغییر تأیید نشد. پنجره را دوباره باز کنید.','Switch unconfirmed. Reopen the popup.'))
 }finally{
  busy=false
  await state()
  if(picker.hidden)card.focus({preventScroll:true})
  else query.focus()
 }
}

new MutationObserver(()=>{
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
 get('state').animate([{opacity:.55},{opacity:1}],{duration:170})
}).observe(get('state'),{childList:true})

