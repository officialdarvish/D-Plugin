// Labels for the compact panels and the manual latency control.
const panelText={
 routing:tr('قوانین سایت','Site rules'),tools:tr('راهنما و نصب','Setup & help'),
 subscriptions:tr('اشتراک‌ها','Subscriptions'),settings:tr('تنظیمات','Settings'),
 privacy:tr('حریم خصوصی اشتراک','Subscription privacy'),
 add:tr('افزودن اشتراک','Add subscription'),servers:tr('سرورها','Servers'),
 active:tr('سرور فعال','Active server'),pick:tr('انتخاب سرور','Select server'),
 best:tr('سنجش سرورها','Test servers'),test:tr('تست رابط','Test Bridge'),
 testInfo:tr('دو درخواست HEAD از طریق پراکسی به example.com ارسال می‌شود. زمان درخواست دوم روی همان اتصال TLS نمایش داده می‌شود.','Two HEAD requests go through the proxy to example.com. Only the second request on the same TLS connection is timed.'),
 routeInfo:tr('در زمان اتصال، پیش‌بارگذاری و UDP مستقیم WebRTC در کل پروفایل محدود می‌شوند.','Preloading and direct WebRTC UDP are restricted across this profile while connected.'),
}
for(const el of document.querySelectorAll('[data-phrase]'))el.append(panelText[el.dataset.phrase])
function showAdd(){
 get('addbox').open=true
 get('title').focus()
}
get('quick').title=tr('به‌روزرسانی اشتراک','Refresh subscription')
get('quick').setAttribute('aria-label',get('quick').title)
get('open').title=tr('پنل کامل','Full view')
get('rulesGroup').addEventListener('toggle',()=>{if(get('rulesGroup').open)get('rulesGroup').scrollIntoView({block:'nearest'})})
function panels(){
 get('subscriptionTools').hidden=!s.list.length
 if(!s.list.length)get('addbox').open=true
 get('subCount').textContent=s.list.length.toLocaleString(locale)+tr(' اشتراک',s.list.length===1?' subscription':' subscriptions')
 get('measureMode').textContent='Via proxy  ·  HEAD  ·  Keep-Alive'
 get('modeTag').textContent=s.mode==='all'?words.all:tr('منتخب','Selected')
}

