"""Synthetic tests for URI formats and supported Xray transport combinations."""
from pathlib import Path
import base64, json, os, re, struct, subprocess as sp, sys, uuid
from urllib.parse import quote,urlencode
root=Path(sys.argv[1]).resolve()
uid=str(uuid.uuid4())
pub=sp.check_output([str(root/'xray'),'x25519']).decode().splitlines()[1].split(':')[-1].strip()
def b64(s):return base64.urlsafe_b64encode(s.encode()).decode().strip('=')
cases=[]
for proto in ('vless','vmess','trojan'):
 for sec,networks in [('tls',['tcp','raw','ws','httpupgrade','grpc','xhttp','splithttp']),('reality',['tcp','grpc','xhttp'])]:
  for net in networks:
   q=dict(type=net,security=sec,sni='server.invalid',fp='chrome')
   if sec=='reality':q.update(pbk=pub,sid='abcd',spx='/lab')
   if net=='grpc':q.update(serviceName='lab')
   if proto=='vmess':
    info=dict(id=uid,add='node.invalid',port=443,net=net,tls=sec,path='lab' if net=='grpc' else '/',sni='server.invalid',fp='chrome',pbk=pub if sec=='reality' else '',sid='abcd')
    line='vmess://'+b64(json.dumps(info))
   else:line=f'{proto}://{uid}@node.invalid:443?'+urlencode(q)
   cases.append((f'{proto}/{sec}/{net}',line))
for method in ['aes-128-gcm','aes-256-gcm','chacha20-ietf-poly1305','xchacha20-ietf-poly1305','2022-blake3-aes-128-gcm','2022-blake3-aes-256-gcm','2022-blake3-chacha20-poly1305']:
 pw=base64.b64encode(os.urandom(16 if '128' in method else 32)).decode()
 cred=method+':'+pw
 cases.append(('ss/'+method,'ss://'+(b64(cred) if not method.startswith('2022') else method+':'+quote(pw,safe=''))+'@node.invalid:1234#lab'))
cases.append(('ss/legacy','ss://'+b64('aes-256-gcm:sample@node.invalid:1234')))
for scheme in ['http','https','socks','socks5','socks5h']:
 for user in ['', 'demo:s%40mple@']:
  cases.append((scheme+('/auth' if user else '/anonymous'),scheme+'://'+user+'node.invalid:1234#lab'))
cases.append(('socks5/tls','socks5://node.invalid:1234?security=tls&sni=server.invalid'))
js="""const fs=require('fs'),vm=require('vm'),a=require('assert/strict')
vm.runInThisContext(fs.readFileSync('SelectRoute/parser.js','utf8'))
const text=fs.readFileSync(0,'utf8')
for(const payload of [text,Buffer.from(text).toString('base64')]){
 let r=parseSub(payload);a.equal(r.nodes.length,text.split('\\n').length);a.equal(r.skip,0)
 a.ok(r.nodes.every(n=>n.label.length<80&&!n.label.includes('@')))
}
for(const bad of ['ss://YQ@node.invalid:1234?plugin=bad','http://example.test/data','https://node.invalid:443?security=none','https://node.invalid:443?allowInsecure=1','socks4://node.invalid:1234','ss://rc4:invalid@node.invalid:1234','vless://test@node.invalid:1234?type=ws&security=reality&sni=lab&pbk=lab']){
 a.throws(()=>parseSub(bad));const r=parseSub(text+'\\n'+bad);a.equal(r.skip,1);a.ok(r.skipReason&&!r.skipReason.includes('@'))
}
"""
sp.run(['node','-e',js],input='\n'.join(l for _,l in cases).encode(),check=True)
print('PASS text, Base64 imports',len(cases),'and rejection/partial import for seven invalid options')
h=sp.Popen([str(root/'host'),'chrome-extension://alcngeojdmjndfeoaejjmjkbnkecojhc/'],stdin=sp.PIPE,stdout=sp.PIPE)
def ask(a,line=''):
 b=json.dumps(dict(id=1,action=a,line=line)).encode()
 h.stdin.write(struct.pack('<I',len(b))+b);h.stdin.flush()
 size=struct.unpack('<I',h.stdout.read(4))[0]
 return json.loads(h.stdout.read(size))
failed=[]
try:
 for label,line in cases:
  r=ask('start',line)
  if not r.get('port') or not ask('status')['running']:failed.append(label)
  else:print('PASS',label)
  ask('stop')
 assert not failed,failed
finally:
 h.stdin.close();h.wait(timeout=5)

