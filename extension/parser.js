const badLink='ساختار لینک یا پورت سرور نامعتبر است'
const badMode='ترکیب پروتکل، انتقال یا امنیت پشتیبانی نمی‌شود'
const badSS='روش رمزگذاری، کلید یا افزونهٔ Shadowsocks پشتیبانی نمی‌شود'
const badTLS='گزینهٔ ناسازگار گواهی یا امنیت اتصال'
const badWG='ساختار کلید، نشانی، DNS یا MTU وایرگارد نامعتبر است'
const badSNI='نام سرور TLS/SNI نامعتبر است'
const badProxy='پروکسی باید نشانی و پورت صریح و گزینه‌های معتبر داشته باشد'
const proxyKinds=['http','https','socks','socks5','socks5h']
function needsInboundHost(line){
 return /^wireguard:\/\//i.test(line||'')||(/^vless:\/\//i.test(line||'')&&(()=>{try{return (new URL(line).searchParams.get('security')||'none')==='none'}catch{return false}})())
}
function validSNI(x){
 if(!x)return true
 if(x.startsWith('[')&&x.endsWith(']'))return validIP(x.slice(1,-1))
 return validIP(x)||x.length<=253&&x.replace(/\.$/,'').split('.').every(p=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(p))
}
function validIP(x){
 if(/^\d+\.\d+\.\d+\.\d+$/.test(x))return x.split('.').every(n=>+n<=255&&String(+n)===n)
 if(!x.includes(':')||/[^a-f0-9:.]/i.test(x))return false
 try{return new URL('http://['+x+']').hostname.startsWith('[')}catch{return false}
}
function verifyWG(u,q){
 if(!u.username||u.password||!Number(u.port)||!validSNI(u.hostname)||!['','/'].includes(u.pathname))throw badWG
 const key=x=>{try{return /^[A-Za-z0-9+/]{43}=$/.test(x)&&atob(x).length===32&&btoa(atob(x))===x&&atob(x).split('').some(c=>c.charCodeAt(0)!==0)}catch{return false}}
 if(!key(decodeURIComponent(u.username))||!key(q.get('publickey')||''))throw badWG
 if([...q.keys()].some(k=>!['publickey','address','mtu','dns'].includes(k)))throw badWG
 const addr=(q.get('address')||'').split(',').map(x=>x.trim())
 if(addr.length<1||addr.length>4||addr.some(x=>{const [ip,p,...extra]=x.split('/');return extra.length||!validIP(ip)||!/^\d+$/.test(p||'')||+p>(ip.includes(':')?128:32)}))throw badWG
 const dns=(q.get('dns')||'').split(',').map(x=>x.trim())
 if(!dns.length||dns.length>4||dns.some(x=>!validIP(x)))throw badWG
 if(dns.some(x=>!addr.some(a=>a.includes(':')===x.includes(':'))))throw badWG
 const mtu=q.get('mtu')||'1420'
 if(!/^\d+$/.test(mtu)||+mtu<576||+mtu>1500||(addr.some(x=>x.includes(':'))&&+mtu<1280))throw badWG
}
function needsNewHost(line){
 return encryptedVless(line)||/^(ss|https?|socks(?:5h?)?):\/\//i.test(line||'')||/[?&]type=(?:httpupgrade|splithttp)\b/i.test(line||'')
}
function plainForward(line){
 if(/^vless:\/\//i.test(line||'')){try{const q=new URL(line).searchParams;return (q.get('security')||'none')==='none'&&!encryptedVless(line)}catch{return false}}
 if(!/^(?:http|socks(?:5h?)?):\/\//i.test(line||''))return false
 try{return new URL(line).searchParams.get('security')!=='tls'}catch{return false}
}
function verifySS(raw){
 let source=raw.slice(5).split('#',1)[0].replace(/\?$/,'')
 if(source.includes('?'))throw badSS
 const legacy=!source.includes('@')
 if(legacy)source=decode64(source)
 const i=source.lastIndexOf('@')
 if(i<1)throw badSS
 const server=source.slice(i+1).replace(/\/$/,'')
 if(!/^(?:\[[a-fA-F0-9:.]+\]|[^:@%/\\\s]+):\d+$/.test(server)||!Number(new URL('ss://'+server).port))throw badLink
 let auth=source.slice(0,i)
 if(!auth.includes(':'))auth=decode64(decodeURIComponent(auth))
 const sep=auth.indexOf(':'),method=auth.slice(0,sep),pass=legacy?auth.slice(sep+1):decodeURIComponent(auth.slice(sep+1))
 if(sep<=0||!pass||/[\0\r\n]/.test(pass))throw badSS
 if(/^2022-blake3-(aes-128-gcm|aes-256-gcm|chacha20-poly1305)$/.test(method)){
  const size=method.includes('128')?16:32
  try{for(const k of pass.split(':'))if(k.length%4||atob(k).length!==size)throw badSS}catch{throw badSS}
 }else if(!/^(aes-(128|256)-gcm|x?chacha20-(ietf-)?poly1305)$/.test(method))throw badSS
 return method
}
function parseNode(line,number){
 if(line.length>16384||/[\r\n\0]/.test(line)||!line.includes('://'))throw badLink
 const type=line.split(':',1)[0].toLowerCase()
 let label='',net='tcp',security
 const fragment=()=>{try{return decodeURIComponent(line.slice(line.indexOf('#')+1))}catch{return ''}}
 if(type==='vmess'){
  const j=JSON.parse(decode64(line.slice(8).split('#',1)[0]))
  if(!j.id||!j.add||!Number.isInteger(+j.port)||+j.port<1||+j.port>65535)throw badLink
  if(Number(j.aid||0)!==0||!['none',''].includes(j.type||'')&&j.net==='tcp')throw badMode
  for(const key of ['insecure','allowInsecure','skip-cert-verify','pcs','ech','pinSHA256','pinnedPeerCertificateChainSha256','verifyPeerCertByName','extra'])
   if(j[key]&&!['false','0'].includes(String(j[key])))throw badTLS
  label=j.ps;net=j.net||'tcp';security=j.tls
  if(!validSNI(j.sni||''))throw badSNI
  if(security==='reality'&&(!j.pbk||!j.sni))throw badMode
 }else if(type==='ss'){
  security=verifySS(line)
  if(line.includes('#'))label=fragment()
 }else{
  if(!['vless','trojan','wireguard',...proxyKinds].includes(type))throw badMode
  const u=new URL(line),q=u.searchParams
  if(!u.hostname||/[\s\\%]/.test(u.hostname))throw badLink
  if(line.includes('#'))label=fragment()
  for(const [k,v] of q){
   if(q.getAll(k).length!==1||/[\0\r\n]/.test(v))throw badLink
   if(/^(insecure|allowinsecure|skip-cert-verify)$/i.test(k)&&!['0','false'].includes(v))throw badTLS
   if(/^(pcs|pinsha256|pinnedpeercertificatechainsha256|pinnedpeercertsha256|ech|ed|extra|pqv|mldsa65verify|verifypeercertbyname|plugin)$/i.test(k)&&v)throw badTLS
  }
  net=q.get('type')||'tcp'
  if(type==='wireguard'){verifyWG(u,q);net='udp';security='wireguard'}else if(proxyKinds.includes(type)){
   const authority=line.slice(line.indexOf('://')+3).split(/[/?#]/,1)[0]
   if(!/:\d+$/.test(authority)||!Number(authority.split(':').pop())||!['','/'].includes(u.pathname)||net!=='tcp')throw badProxy
   if(authority.includes('@')&&(!u.username||!u.password||decodeURIComponent(u.username).includes(':')||/[\0\r\n]/.test(decodeURIComponent(u.username+u.password))))throw badProxy
   if(type.startsWith('socks')&&[u.username,u.password].some(v=>new TextEncoder().encode(decodeURIComponent(v)).length>255))throw badProxy
   if([...q.keys()].some(k=>!['sni','type','fp','alpn','security'].includes(k)))throw badProxy
   security=q.get('security')||(type==='https'?'tls':'none')
   if(!['none','tls'].includes(security)||type==='https'&&security!=='tls'||security==='none'&&['sni','fp','alpn'].some(k=>q.has(k)))throw badTLS
   if(security==='none')security='NO TLS'
  }else{
   if(!u.username||!Number(u.port))throw badLink
   if(q.has('encryption')&&q.get('encryption')!=='none'&&!encryptedVless(line))throw badMode
   if(q.get('headerType')&&q.get('headerType')!=='none')throw badMode
   if(q.get('flow')&&(type!=='vless'||!['tcp','raw'].includes(net)||!/^xtls-rprx-vision(-udp443)?$/.test(q.get('flow'))))throw badMode
   security=q.get('security')||(type==='trojan'?'tls':'none')
   if(!validSNI(q.get('sni')||''))throw badSNI
   if(security==='none'&&(!['tcp','raw'].includes(net)||type!=='vless'||q.get('flow')||['sni','fp','alpn','pbk','sid','spx'].some(k=>q.has(k))))throw badMode
   if(security==='reality'&&(!q.get('sni')||!q.get('pbk')))throw badMode
  }
 }
 if(['vless','trojan','vmess'].includes(type)){
  if(!['tcp','raw','ws','grpc','xhttp','splithttp','httpupgrade'].includes(net)||!['tls','reality',...(type==='vless'?['none']:[])].includes(security))throw badMode
  if(security==='reality'&&!['tcp','raw','xhttp','splithttp','grpc'].includes(net))throw badMode
 }
 let title=String(label||'Node '+number).replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,100)
 if(/[:][/]|@|[?&#=]|[a-z0-9_-]{24,}/i.test(title))title='Node '+number
 return {line,label:title+' · '+type+' / '+net+' / '+(security==='none'?'NO TLS':security)}
}

function encryptedVless(line){
 if(!/^vless:\/\//i.test(line||''))return false
 try{return new URL(line).searchParams.get('encryption')?.startsWith('mlkem768x25519plus.')===true}catch{return false}
}
function decode64(s){
 const b=atob(s.replace(/-/g,'+').replace(/_/g,'/').replace(/\s/g,''));
 return new TextDecoder().decode(Uint8Array.from(b,x=>x.charCodeAt(0)))
}
function parseSub(body,meta=''){
 const values=Object.fromEntries([...meta.matchAll(/(\w+)\s*=\s*(\d+)/g)].map(m=>[m[1],+m[2]]))
 if(values.expire&&values.expire*1000<=Date.now())throw Error('اشتراک منقضی شده')
 if(values.total&&(values.upload||0)+(values.download||0)>=values.total)throw Error('حجم تمام شده')
 let raw=body.trim()
 if(!/^[<{[]/.test(raw)&&!raw.includes('://'))try{raw=decode64(raw)}catch{throw Error('فرمت ناسازگار؛ لینک استاندارد /sub/ لازم است')}
 raw=raw.trim()
 if(!raw)throw Error('پاسخ اشتراک خالی است')
 if(/^</.test(raw))throw Error('پنل صفحهٔ وب فرستاد؛ لینک مستقیم ساب را وارد کن')
 if(/^[{[]/.test(raw))throw Error('پاسخ JSON است؛ لینک استاندارد متنی یا Base64 سنایی را بگیر')
 let nodes=[],skip=0,skipReason=''
 for(const line of raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)){
  try{nodes.push(parseNode(line,nodes.length+1))}
  catch(e){skip++;if(!skipReason)skipReason=[badLink,badMode,badSS,badTLS,badProxy,badWG,badSNI].includes(e)?e:badLink}
 }
 if(!nodes.length)throw Error(skipReason||badMode)
 return {nodes,skip,skipReason,expiry:values.expire||0}
}
