document.body.classList.toggle('popup',location.search==='?popup')
document.documentElement.toggleAttribute('data-popup',location.search==='?popup')
const paths={
gear:'M10 2h4l.6 2.4 2 .9 2.3-1.1 2.6 3.2-1.6 2 .5 2.3 2 1.4-1 4-2.6-.1-1.5 1.7.2 2.4-3.8 1.2-1.6-2h-2l-1.6 2-3.6-1.9.5-2.4-1.3-1.8-2.4-.2-.6-4 2.2-1.2.7-2.2-1.4-2.1 3-2.7 2.1 1.3 2-.8z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
power:'M12 2v10 M6.4 5.2a9 9 0 1 0 11.2 0',
expand:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
shield:'M12 2l9 4v5q0 7-9 11Q3 18 3 11V6zM8 12l3 3 5-6',
pulse:'M2 12h5l3-9 4 18 3-9h5',server:'M3 4h18v6H3zM3 14h18v6H3zM7 7h1m-1 10h1',
route:'M7 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0M7 5h9a3.5 3.5 0 1 1 0 7H8a3.5 3.5 0 1 0 0 7h12m-3-3 3 3-3 3',
list:'M3 6h1m4 0h13M3 12h1m4 0h13M3 18h1m4 0h13',
globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
sync:'M21 4v6h-6M3 20v-6h6M4 9a9 9 0 0 1 16-2l1 3M3 14l1 3a9 9 0 0 0 16-2',
pen:'M4 15L17 2l5 5L9 20l-6 1zM14 5l5 5',trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
plus:'M12 4v16M4 12h16'}
for(const e of document.querySelectorAll('[data-icon]'))e.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[e.dataset.icon]+'"/></svg>')
function page(name){
 for(const el of document.querySelectorAll('main section'))el.hidden=el.id!==name
 for(const el of document.querySelectorAll('nav button'))el.setAttribute('aria-pressed',el.dataset.page===name)
 document.getElementById('msg').textContent=''
 document.body.dataset.page=name
 document.querySelector('main').scrollTop=0
 window.scrollTo(0,0)
}
for(const el of document.querySelectorAll('[data-page]'))el.onclick=()=>page(el.dataset.page)
page('home')
function modeUI(){
 const v=$('mode').value
 $('rulebox').hidden=$('rules').hidden=v==='all';$('allnote').hidden=v!=='all'
 for(const el of document.querySelectorAll('[data-mode]'))el.setAttribute('aria-pressed',el.dataset.mode===v)
}
for(const el of document.querySelectorAll('[data-mode]'))el.onclick=()=>{$('mode').value=el.dataset.mode;modeUI();remember()}
function listUI(){
 $('list').replaceChildren()
 if(!s.list.length){$('list').textContent=tr('هنوز اشتراکی اضافه نکرده‌ای.','No subscriptions yet.');$('subs').add(new Option(tr('افزودن از بخش اشتراک‌ها','Add in Subscriptions'),''));$('nodes').add(new Option(tr('بدون سرور','No server'),''))}
 s.list.forEach((v,i)=>{
 const b=document.createElement('button'),n=document.createElement('small')
 b.textContent=clean(v.name);n.textContent=v.nodes.length.toLocaleString(locale)+tr(' سرور',v.nodes.length===1?' server':' servers');b.append(n)
 b.setAttribute('aria-pressed',i===s.index)
 b.onclick=()=>{$('subs').value=i;$('subs').onchange()}
 const row=document.createElement('div'),status=document.createElement('small')
 row.className='subrow'
 status.textContent=summary(v);status.className=v.error?'failed':''
 row.append(b,status);$('list').append(row)
 })
 if(current?.levelOfControl!==own)$('active').textContent=$('nodes').selectedOptions[0]?.textContent||tr('انتخاب سرور','Select server')
}
function ask(del){
 const d=$('modal');d.returnValue=''
 $('caption').textContent=del?tr('حذف اشتراک','Remove subscription'):tr('تغییر نام اشتراک','Rename subscription')
 $('newName').hidden=del;$('newName').value=clean(sub().name)
 $('question').textContent=del?tr('اشتراک «','Remove “')+clean(sub().name)+tr('» و سرورهای آن حذف شوند؟','” and its servers?'):''
 $('approve').classList.toggle('danger',del);$('approve').textContent=del?tr('حذف','Remove'):tr('ذخیره','Save')
 d.showModal();if(!del){$('newName').focus();$('newName').select()}
 return new Promise(resolve=>d.onclose=()=>resolve(d.returnValue==='ok'))
}

function summary(x){
 if(x?.localEngine)return tr('پروفایل محلی • ','Local profile • ')+engines[x.localEngine]
 if(!x)return ''
 return [x.error?reasonText(x.error):"",x.updated?tr('آخرین دریافت موفق ','Last updated ')+new Date(x.updated).toLocaleString(locale):!x.nodes.length?tr('در انتظار دریافت','Waiting for refresh'):''].filter(Boolean).join(' • ')
}
