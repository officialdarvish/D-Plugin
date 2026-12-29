// Local profile inventory is read only after an explicit user action. A group
// stores file IDs only. Native host rechecks each file on every start.
const engines={
 'sing-box':'sing-box', mihomo:'mihomo (Clash Meta)', brook:'Brook',
 amneziawg:'AmneziaWG', mieru:'Mieru', juicity:'Juicity', usque:'Usque (MASQUE)',
 naive:'NaiveProxy', tor:'Tor Expert Bundle', snowflake:'Snowflake (Tor PT)',
 dnstt:'DNSTT', noizdns:'NoizDNS', slipstream:'Slipstream',
 minivpn:'OpenVPN (minivpn)', openvpn:'OpenVPN', openconnect:'OpenConnect (CSTP)', sstp:'SSTP (MS-SSTP)'
}
const adapterKeys=['openvpn','sstp']
const experimentalWarning=tr('minivpn فقط برای پژوهش است. برای اطلاعات واقعی یا حساس استفاده نکنید. این انتخاب در اتصال مجدد هم استفاده خواهد شد. ادامه می‌دهید؟','minivpn is research only. Never use it with real or sensitive data. This choice also applies on reconnect. Continue?')
let availableCores
function setupEngines(){
 get('coreTitle').append(tr('افزودن هستهٔ محلی','Add a local core'))
 get('coreLabel').textContent=tr('هسته یا اتصال ویندوز','Core or Windows connection')
 get('coreCheck').textContent=tr('بررسی نصب','Check installation')
 get('coreAdd').textContent=tr('افزودن پروفایل‌ها','Add profiles')
 get('coreGuide').textContent=tr('راهنمای نصب و قالب فایل‌ها ↗','Setup & file formats ↗')
 const select=get('coreKind')
 for(const [key,name] of Object.entries(engines))select.add(new Option(name,key))
 select.onchange=paintCore
 paintCore()
}
function paintCore(){
 const key=get('coreKind').value,row=availableCores?.[key]
 const vpn=adapterKeys.includes(key)
 get('corePath').textContent='%LOCALAPPDATA%\\DPlugin\\profiles\\'+key+'\\'
 get('coreHint').textContent=key==='minivpn'?tr('پژوهشی • برای داده‌های واقعی استفاده نکنید.','Research only • Never use with real data.'):
 vpn?tr('ابتدا VPN ویندوز را وصل کنید. قطع مسیر مرورگر، VPN سیستم را قطع نمی‌کند.','Connect the Windows VPN first. Disconnecting Chrome leaves the VPN running.'):
 tr('پروفایل JSON را در پوشهٔ زیر قرار دهید. اشتراک‌های عادی با Xray-core اجرا می‌شوند.','Place local JSON profiles below. Regular subscriptions use Xray-core.')
 get('coreStatus').textContent=!row?tr('هنوز بررسی نشده','Not checked'):!row.installed?tr('فایل اجرایی لازم پیدا نشد','Required executable missing'):
 row.profiles.length?tr('تعداد پروفایل‌ها • ','Profiles found • ')+row.profiles.length.toLocaleString(locale):tr('فایل پروفایل پیدا نشد','No profile files found')
 get('coreAdd').disabled=busy||!!s?.applied||!!s?.armed||current?.levelOfControl===own||!row?.installed||!row.profiles.length
}
async function inspectCores(){
 availableCores=undefined
 paintCore()
 availableCores=(await call('cores')).cores
 paintCore()
}
async function addCore(refresh=false){
 const key=refresh?sub()?.localEngine:get('coreKind').value
 requireOK(Object.hasOwn(engines,key),issues.profile)
 await inspectCores()
 const row=availableCores?.[key]
 requireOK(row?.installed,issues.missingCore)
 requireOK(row.profiles.length,issues.profile)
 if(key==='minivpn'&&!confirm(experimentalWarning))return
 const before=structuredClone(s)
 let i=s.list.findIndex(x=>x.localEngine===key)
 if(i===-1)i=s.list.push({name:engines[key],localEngine:key})-1
 const group=s.list[i],selected=group.nodes?.[group.index]?.profile
 const nodes=row.profiles.map(profile=>({label:engines[key]+' · '+profile,profile}))
 Object.assign(group,{nodes,experimental:key==='minivpn',index:Math.max(0,row.profiles.indexOf(selected)),updated:Date.now(),skip:0,expiry:0})
 s.index=i
 try{await save()}catch(e){s=before;render();throw e}
 render()
 if(!refresh){get('coreBox').open=false;page('home')}
 return tr('پروفایل‌های محلی • ','Local profiles • ')+nodes.length.toLocaleString(locale)
}
