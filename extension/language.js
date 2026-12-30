const lang=localStorage.getItem('dp.language')||(/^fa(?:-|$)/i.test(chrome.i18n?.getUILanguage?.()||navigator.language)?'fa':'en')
const tr=(fa,en)=>lang==='fa'?fa:en,locale=tr('fa-IR','en-US')
document.documentElement.lang=lang
document.documentElement.dir=tr('rtl','ltr')
class DisplayError extends Error{}
const clean=value=>!value?'':/[:][/]|@|[?&#=]|[a-z0-9_-]{24,}/i.test(value)?tr('نام پنهان','Hidden name'):value
const known={
 'ساختار کلید، نشانی، DNS یا MTU وایرگارد نامعتبر است':'Invalid WireGuard key, address, DNS or MTU',
 'نام سرور TLS/SNI نامعتبر است':'Invalid TLS server name (SNI)',
 'ساختار لینک یا پورت سرور نامعتبر است':'Invalid server link or port',
 'ترکیب پروتکل، انتقال یا امنیت پشتیبانی نمی‌شود':'Unsupported protocol, transport or security combination',
 'روش رمزگذاری، کلید یا افزونهٔ Shadowsocks پشتیبانی نمی‌شود':'Unsupported Shadowsocks cipher, key or plugin',
 'گزینهٔ ناسازگار گواهی یا امنیت اتصال':'Unsupported TLS or certificate option',
 'پروکسی باید نشانی و پورت صریح و گزینه‌های معتبر داشته باشد':'Proxy requires an explicit port and valid options',
  "دریافت این اشتراک در حال انجام است": "Refresh already in progress",
  "لینک HTTPS معتبر لازم است": "Enter a valid HTTPS link",
  "ابتدا کنترل پروکسی را آزاد کن": "Release proxy control first",
  "اشتراک پیدا نشد": "Subscription missing",
  "لینک تغییر مسیر دارد؛ آدرس مستقیم HTTPS ساب را وارد کن": "Use a direct HTTPS link without redirects",
  "دسترسی به اشتراک رد شد": "Subscription access denied",
  "پنل دسترسی را رد کرد": "Panel denied access",
  "لینک اشتراک پیدا نشد": "Subscription link missing",
  "اشتراک منقضی شده": "Subscription expired",
  "تعداد درخواست‌ها زیاد است؛ کمی صبر کن": "Too many requests. Try again later",
  "خطای HTTP ": "HTTP error ",
  "حجم اشتراک بیش از حد مجاز است": "Subscription too large",
  "مهلت ۱۸ ثانیه‌ای سرور تمام شد": "Server timed out after 18 seconds",
  "دریافت ناموفق؛ شبکه، مجوز دامنه و گواهی TLS را بررسی کن": "Check your network, site permission and TLS certificate",
  "ذخیرهٔ فهرست ممکن نشد؛ فضای ذخیره‌سازی را بررسی کن": "Could not save servers. Check available storage",
  "حجم تمام شده": "Data limit reached",
  "فرمت ناسازگار؛ لینک استاندارد /sub/ لازم است": "Use a standard /sub/ link",
  "پاسخ اشتراک خالی است": "Empty subscription",
  "پنل صفحهٔ وب فرستاد؛ لینک مستقیم ساب را وارد کن": "Received a web page. Use a direct subscription link",
  "پاسخ JSON است؛ لینک استاندارد متنی یا Base64 سنایی را بگیر": "Received JSON. Use a text or Base64 Sanaei subscription",
  "سرور سازگار پیدا نشد؛ ساب متنی یا Base64 با TLS یا REALITY لازم است": "No compatible servers. Use text or Base64 with TLS or REALITY",
  "دامنه یا لینک معتبر وارد کن.": "Enter a valid domain or URL",
  "دامنه نامعتبر است.": "Invalid domain",
  "یک دامنهٔ عمومی وارد کن، نه IP یا آدرس محلی.": "Enter a public domain instead of an IP or local address"
}
function reasonText(value){
 if(/^خطای HTTP [0-9]{3}$/.test(value))return tr(value,'HTTP '+value.slice(-3))
 return Object.hasOwn(known,value)?tr(value,known[value]):tr('دریافت ناموفق بود. دوباره تلاش کن.','Refresh failed. Try again.')
}
const labels={
  "پنل کامل": "Full view",
  "اتصال به رابط جداگانهٔ Windows x64 و Xray نیاز دارد.": "Requires Windows x64 Bridge and Xray.",
  "راهنما و حریم خصوصی ↗": "Help & privacy",
  "اتصال": "Connection",
  "اشتراک‌ها": "Subscriptions",
  "بررسی تنظیمات": "Checking settings",
  "قطع": "Disconnect",
  "تست HTTPS با example.com": "Test HTTPS via example.com",
  "انتخاب سرور": "Select server",
  "مدیریت": "Manage",
  "اشتراک": "Subscription",
  "به‌روزرسانی": "Refresh",
  "سرور": "Server",
  "تست رابط ویندوز": "Test Bridge",
  "محدودهٔ اتصال": "Routing scope",
  "انتخابی": "Selected sites",
  "کل مرورگر": "All Chrome",
  "سایت‌های منتخب": "Selected sites",
  "هر دامنه در یک خط • برای زیردامنه‌ها از ": "One domain per line. Use ",
  " استفاده کن.": " for subdomains.",
  "تغییرات هنوز اعمال نشده‌اند. تا زمان تأیید، مسیر قبلی فعال است.": "Pending changes. Previous route remains active until applied.",
  "ذخیرهٔ مسیر": "Save routing",
  "درخواست‌های وب قابل‌پروکسی Chrome از این مسیر عبور می‌کنند. WebRTC و UDP تضمین نمی‌شوند.": "Covers proxy-eligible Chrome web requests. WebRTC and UDP coverage may vary.",
  "اشتراک‌های من": "My subscriptions",
  "تغییر نام": "Rename",
  "حذف": "Remove",
  "اشتراک جدید": "New subscription",
  "نام اشتراک (اختیاری)": "Subscription name (optional)",
  "لینک استاندارد سنایی": "Sanaei subscription link",
  "ذخیره و دریافت اشتراک": "Save and fetch servers",
  " افزودن و به‌روزرسانی، لینک را مستقیم به میزبان اشتراک می‌فرستد. لینک و اطلاعات ورود در این پروفایل با کلید محلی رمزگذاری و ذخیره می‌شوند. فقط اشتراک مورد اعتماد را وارد کن.": " Adding or refreshing sends the link directly to the provider. Links and credentials are encrypted locally in this profile. Use trusted providers only.",
  "تأیید": "Confirm",
  "انصراف": "Cancel",
  "دامنه‌ها": "Domains",
  "نام جدید": "New name",
  "مثلاً سرورهای شخصی": "My servers",
  "قوانین سایت": "Site rules",
  "به D Plugin خوش آمدید. ابتدا اشتراک خود را اضافه کنید.": "Welcome to D Plugin. Start by adding a subscription."
}
if(lang==='en'){
 const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT)
 while(walker.nextNode()){
  const n=walker.currentNode
  if(Object.hasOwn(labels,n.data))n.data=labels[n.data]
 }
 for(const el of document.querySelectorAll('input,textarea'))for(const attr of ['aria-label','placeholder']){
  const val=el.getAttribute(attr)
  if(labels[val])el.setAttribute(attr,labels[val])
 }
}
const language=document.getElementById('language')
language.value=lang
language.onchange=()=>{localStorage.setItem('dp.language',language.value);location.reload()}
window.addEventListener('storage',e=>{if(e.key==='dp.language')location.reload()})
document.getElementById('sites')?.addEventListener('click',()=>{
 page('settings')
 document.getElementById('rulesGroup').open=true
 const target=document.querySelector('[data-mode=some]')
 target.focus();target.scrollIntoView({block:'center'})
})
document.getElementById('msg')?.addEventListener('keydown',e=>{if(['Enter','Escape',' '].includes(e.key))e.target.click()})
