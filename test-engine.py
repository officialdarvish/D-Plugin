"""Integration with real Xray. Pass path to host or SelectRouteHost.exe."""
from pathlib import Path
import subprocess as sp,sys,struct,json,base64
uid='e8bfaeb4-412c-4c28-8026-2bf9e2005649'
h=sp.Popen([str(Path(sys.argv[1]).resolve()),'chrome-extension://alcngeojdmjndfeoaejjmjkbnkecojhc/'],stdin=sp.PIPE,stdout=sp.PIPE)
def ask(action,line=""):
 b=json.dumps(dict(action=action,id=55,line=line)).encode()
 h.stdin.write(struct.pack('<I',len(b))+b);h.stdin.flush()
 size=struct.unpack('<I',h.stdout.read(4))[0]
 r=json.loads(h.stdout.read(size));assert r['id']==55
 return r
try:
 assert 'error' in ask('start','not-a-node')
 links=[f'vless://{uid}@node.invalid:443?security=tls&type={n}' for n in ('tcp','ws','grpc','xhttp')]
 links+=['trojan://synthetic@node.invalid:443?security=tls&type=tcp','vmess://'+base64.b64encode(json.dumps(dict(id=uid,add='node.invalid',port=443,net='ws',tls='tls')).encode()).decode()]
 for i,line in enumerate(links):
  r=ask('start',line)
  assert r.get('port'),(i,r)
  assert ask('status')['running']
  assert ask('stop')['ok']
 print('PASS 6 real core start/stop configurations. No remote handshake tested here.')
finally:
 h.stdin.close();h.wait(timeout=5)
