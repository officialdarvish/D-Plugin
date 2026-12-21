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
tls=cfg['outbounds'][0].get('streamSettings',{}).get('tlsSettings')
if tls is not None:tls['useSystemCA']=True
data=tempfile.TemporaryFile()
data.write(json.dumps(cfg).encode())
data.seek(0)
os.dup2(data.fileno(),0)
os.execv("""+repr(xr)+""",sys.argv)
""")
 wrapper.chmod(0o700)
 os.environ['SSL_CERT_FILE']=cert;os.environ['XRAY_LOCATION_CERT']=tmp;os.environ['SSL_CERT_DIR']=tmp
 site=http.server.ThreadingHTTPServer(('127.0.0.1',0),Site)
 threading.Thread(target=site.serve_forever,daemon=True).start()
 import base64,uuid
 uid=str(uuid.uuid4())
 pw=base64.b64encode(os.urandom(32)).decode()
 host=sp.Popen([str(Path(tmp)/'host'),'chrome-extension://alcngeojdmjndfeoaejjmjkbnkecojhc/'],stdin=sp.PIPE,stdout=sp.PIPE)
 failed=[]
 try:
  for kind in ['http','https','socks5','socks5-tls','ss','ss2022','vmess','trojan','vless']:
   p=port()
   users=[{'user':'demo','pass':'lab'}]
   tls=kind in ['https','socks5-tls','vmess','trojan','vless']
   st=dict(network='tcp')
   if tls:st.update(security='tls',tlsSettings=dict(certificates=[dict(certificateFile=cert,keyFile=key)],alpn=['http/1.1']))
   if kind in ['http','https','socks5','socks5-tls']:
    proto='socks' if kind.startswith('socks') else 'http'
    cfg=dict(accounts=users)
    if proto=='socks':cfg.update(auth='password')
    line=f"{kind.split('-')[0]}://demo:lab@127.0.0.1:{p}"+('?security=tls&sni=lab.example.com' if tls else '')
   elif kind.startswith('ss'):
    proto='shadowsocks'
    method='aes-256-gcm' if kind=='ss' else '2022-blake3-aes-256-gcm'
    cfg=dict(method=method,password=pw,network='tcp')
    cred=base64.urlsafe_b64encode((method+':'+pw).encode()).decode().strip('=')
    line=f'ss://{cred}@127.0.0.1:{p}#lab'
   elif kind=='vmess':
    proto=kind
    cfg=dict(clients=[dict(id=uid,alterId=0)])
    st.update(network='ws',wsSettings=dict(path='/ws'))
    line='vmess://'+base64.b64encode(json.dumps(dict(id=uid,add='127.0.0.1',port=p,net='ws',tls='tls',sni='lab.example.com',path='/ws',alpn='http/1.1')).encode()).decode()
   else:
    proto=kind
    cfg=dict(clients=[dict(password=uid)]) if proto=='trojan' else dict(clients=[dict(id=uid)],decryption='none')
    line=f'{kind}://{uid}@127.0.0.1:{p}?type=tcp&security=tls&sni=lab.example.com'
   config=dict(inbounds=[dict(listen='127.0.0.1',port=p,protocol=proto,settings=cfg,streamSettings=st)],outbounds=[dict(protocol='http',settings=dict(servers=[dict(address='127.0.0.1',port=site.server_port)]))])
   server=sp.Popen([xr,'run','-format','json','-c','stdin:'],stdin=sp.PIPE,stdout=sp.DEVNULL,stderr=sp.DEVNULL)
   try:
    server.stdin.write(json.dumps(config).encode());server.stdin.close()
    time.sleep(.45)
    assert server.poll() is None,'server'
    before=Site.hits
    r=rpc('start',line=line)
    assert r.get('port'),'client'
    result=sp.run(['curl','-fsS','--max-time','7','--noproxy','','--proxy','socks5h://127.0.0.1:'+str(r['port']),'http://target.invalid/'],capture_output=True)
    assert result.stdout==b'selectroute-ok' and Site.hits==before+1,('transfer',result.returncode,Site.hits-before)
    print('PASS loopback',kind,flush=True)
   except AssertionError as e:
    failed.append((kind,str(e)));print('FAIL',kind,str(e),flush=True)
   finally:
    rpc('stop');server.kill();server.wait()
 finally:
  host.stdin.close();host.wait(timeout=5);site.shutdown()
 assert not failed,failed
