"""Synthetic fixtures only. Linux Xray and Native Messaging over stdin."""
from pathlib import Path
import subprocess as sp,sys,struct,json,base64,re
from urllib.parse import urlencode
root=Path(sys.argv[1]).resolve()
xr=str(root/'xray')
uid='e8bfaeb4-412c-4c28-8026-2bf9e2005649'
public=sp.check_output([xr,'x25519']).decode().splitlines()[1].split(':')[-1].strip()
pairs=sp.check_output([xr,'vlessenc']).decode()
enc=re.findall('"encryption": "([^"]+)"',pairs)
assert len(enc)==2
links=[]
def add(port,net='ws',sec='tls',e='none',sni=True,alpn='http/1.1',ip=False,path='/'):
 q=dict(security=sec,encryption=e,type=net,fp='chrome')
 if sni:q['sni']='server.invalid'
 if sec=='reality':q.update(pbk=public,sid='abcd',spx='/example')
 else:q['alpn']=alpn
 if net=='ws':q['path']=path
 else:q['headerType']='none'
 host='192.0.2.1' if ip else 'node.invalid'
 links.append(f'vless://{uid}@{host}:{port}?'+urlencode(q)+'#Synthetic')
add(1443,'tcp',alpn='h2,http/1.1')
add(2443,ip=True)
add(3443,ip=True)
add(4443,ip=True,e=enc[1])
add(5443,'tcp','reality',enc[0])
links.append('vmess://'+base64.b64encode(json.dumps(dict(id=uid,add='node.invalid',port='6443',net='ws',tls='tls',type='none',aid='0',sni='server.invalid',path='/lab',host='',alpn='http/1.1',scy='auto',fp='chrome')).encode()).decode())
add(7443,e=enc[0],sni=False,alpn='http/1.1,h2,h3')
add(8443,e=enc[0],sni=False,alpn='http/1.1,h3,h2')
add(9443,e=enc[0],sni=False,alpn='http/1.1,h2,h3')
add(10443,'tcp','reality')
add(11443,'tcp','reality')
add(12443,path='/video')
testjs="""const fs=require('fs'),vm=require('vm'),a=require('assert/strict')
vm.runInThisContext(fs.readFileSync('SelectRoute/parser.js','utf8'))
const text=fs.readFileSync(0,'utf8')
for(const payload of [text,Buffer.from(text).toString('base64')]){
 let result=parseSub(payload);a.equal(result.nodes.length,12);a.equal(result.skip,0)
 a.equal(result.nodes.filter(n=>encryptedVless(n.line)).length,5)
 a.ok(result.nodes.every(n=>n.label.length<65 && !n.label.includes('://')))
}"""
sp.run(['node','-e',testjs],input='\n'.join(links).encode(),check=True)
print('PASS text/Base64 12 imports, 5 encrypted, no credentials in labels')
h=sp.Popen([str(root/'host'),'chrome-extension://alcngeojdmjndfeoaejjmjkbnkecojhc/'],stdin=sp.PIPE,stdout=sp.PIPE)
def ask(action,line=""):
 b=json.dumps(dict(action=action,id=55,line=line)).encode()
 h.stdin.write(struct.pack('<I',len(b))+b);h.stdin.flush()
 size=struct.unpack('<I',h.stdout.read(4))[0]
 r=json.loads(h.stdout.read(size));assert r['id']==55
 return r
try:
 assert ask('status')['vlessEncryption']
 assert ask('start',links[0].replace('encryption=none','encryption=bad')).get('error')=='unsupported'
 assert ask('start',links[0].replace('encryption=none','encryption=none&encryption=none')).get('error')=='unsupported'
 for i,line in enumerate(links):
  r=ask('start',line)
  assert r.get('port'),(i,r)
  assert ask('status')['running']
  assert ask('stop')['ok']
 print('PASS 12/12 synthetic configurations initialized on real Xray. No remote handshake.')
finally:
 h.stdin.close();h.wait(timeout=5)

