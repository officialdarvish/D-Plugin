"""Linux loopback lab. Put host and matching Linux xray in the supplied directory."""
import os,sys,subprocess as sp,threading,struct,json,time,socket,http.server,tempfile
from pathlib import Path
root=Path(sys.argv[1]).resolve()
xr=str(root/'xray')
def port():
 with socket.socket() as s:s.bind(('127.0.0.1',0));return s.getsockname()[1]
def rpc(action,**kw):
 b=json.dumps(dict(action=action,id=1,**kw)).encode()
 host.stdin.write(struct.pack('<I',len(b))+b);host.stdin.flush()
 size=struct.unpack('<I',host.stdout.read(4))[0]
 return json.loads(host.stdout.read(size))
class Site(http.server.BaseHTTPRequestHandler):
 hits=0
 def do_CONNECT(self):
  self.send_response(200);self.end_headers();self.wfile.flush()
  self.close_connection=False
 def do_GET(self):
  Site.hits+=1;self.send_response(200);self.end_headers();self.wfile.write(b'selectroute-ok')
 def log_message(self,*a):pass
with tempfile.TemporaryDirectory() as tmp:
 cert,key=tmp+'/lab.crt',tmp+'/key'
 sp.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=lab.example.com','-addext','subjectAltName=DNS:lab.example.com','-keyout',key,'-out',cert],check=True,stderr=sp.DEVNULL)
 tlsPort=port()
 # The release trusts the bundled CAs. For loopback only use this isolated
 # temporary certificate store, with TLS verification still enabled.
 import shutil
 shutil.copy2(root/'host',Path(tmp)/'host')
 wrapper=Path(tmp)/'xray'
 wrapper.write_text("""#!/usr/bin/env python3
import json,sys,os,tempfile
cfg=json.load(sys.stdin)
cfg['outbounds'][0]['streamSettings']['tlsSettings']['useSystemCA']=True
data=tempfile.TemporaryFile()
data.write(json.dumps(cfg).encode())
data.seek(0)
os.dup2(data.fileno(),0)
os.execv("""+repr(xr)+""",sys.argv)
""")
 wrapper.chmod(0o700)
 os.environ['SSL_CERT_FILE']=cert;os.environ['XRAY_LOCATION_CERT']=tmp;os.environ['SSL_CERT_DIR']=tmp
 site=http.server.HTTPServer(('127.0.0.1',0),Site)
 threading.Thread(target=site.serve_forever,daemon=True).start()
 keys=sp.check_output([xr,'x25519']).decode().splitlines()
 private,public=[x.split(':')[-1].strip() for x in keys[:2]]
 import re
 pairs=sp.check_output([xr,'vlessenc']).decode()
 n=int(sys.argv[2])
 enc=re.findall('"encryption": "([^"]+)"',pairs)[n]
 dec=re.findall('"decryption": "([^"]+)"',pairs)[n]
 uid='c209c311-22bd-463f-84db-61ac64c68c9b';p=port()
 cfg=dict(inbounds=[dict(listen='127.0.0.1',port=p,protocol='vless',settings=dict(clients=[dict(id=uid)],decryption=dec),streamSettings=dict(network='ws',security='tls',tlsSettings=dict(certificates=[dict(certificateFile=cert,keyFile=key)],alpn=['http/1.1']),wsSettings=dict(path='/ws')))],outbounds=[dict(protocol='http',settings=dict(servers=[dict(address='127.0.0.1',port=site.server_port)]))])
 server=sp.Popen([xr,'run','-format','json','-c','stdin:'],stdin=sp.PIPE,stdout=sp.DEVNULL,stderr=sp.DEVNULL)
 server.stdin.write(json.dumps(cfg).encode());server.stdin.close()
 host=sp.Popen([str(Path(tmp)/'host'),'chrome-extension://alcngeojdmjndfeoaejjmjkbnkecojhc/'],stdin=sp.PIPE,stdout=sp.PIPE)
 try:
  time.sleep(.4);assert server.poll() is None
  line=f'vless://{uid}@127.0.0.1:{p}?type=ws&path=%2Fws&security=tls&encryption={enc}&sni=lab.example.com&fp=chrome&alpn=http%2F1.1%2Ch2%2Ch3#lab'
  assert rpc('status')['mode']=='proxy-head-keepalive'
  r=rpc('start',line=line);assert 'port' in r,r
  def fetch():
   return sp.run(['curl','-fsS','--max-time','5','--noproxy','','--proxy','socks5h://127.0.0.1:'+str(r['port']),'http://target.invalid/'],capture_output=True)
  result=fetch();assert result.stdout==b'selectroute-ok',result.stderr
  server.kill();server.wait()
  assert fetch().returncode!=0 and Site.hits==1
  assert rpc('stop')['ok'] and not rpc('status')['running']
  print('PASS native framing, ping capability, Xray VLESS WS TLS encrypted transfer, server stop, local core stop')
 finally:
  host.stdin.close();host.wait(timeout=5);server.kill();server.wait();site.shutdown()
