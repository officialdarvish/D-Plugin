"""Loopback-only real inbound test: no customer credentials or internet endpoints."""
import argparse, base64, json, os, re, socket, struct, subprocess, tempfile, time
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import threading
from urllib.parse import quote, urlencode

p=argparse.ArgumentParser()
p.add_argument('engine_dir',type=Path)
a=p.parse_args()
engine=a.engine_dir.resolve()
xray=engine/'xray'
uid='30303030-1010-4190-8181-111111111111'

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header('Content-Length','4')
        self.end_headers(); self.wfile.write(b'PASS')
    def log_message(self,*a): pass

def freeport(kind=socket.SOCK_STREAM):
    with socket.socket(socket.AF_INET,kind) as s:
        s.bind(('127.0.0.1',0));return s.getsockname()[1]

def keypair(kind):
    res=subprocess.check_output([xray,kind],text=True)
    return re.search(r'PrivateKey: (\S+)',res)[1],re.search(r'Password \(PublicKey\): (\S+)',res)[1]

def exchange(host,action,**kw):
    d=json.dumps(dict(id=1,action=action,**kw)).encode()
    host.stdin.write(struct.pack('<I',len(d))+d);host.stdin.flush()
    n,=struct.unpack('<I',host.stdout.read(4));return json.loads(host.stdout.read(n))

def readn(sock,n):
    b=b''
    while len(b)<n:
        v=sock.recv(n-len(b))
        if not v: raise EOFError('SOCKS connection closed')
        b+=v
    return b

def exercise(host,line):
    r=exchange(host,'start',line=line)
    assert 'port'in r,r
    try:
        with socket.create_connection(('127.0.0.1',r['port']),timeout=15) as c:
            c.settimeout(15);c.sendall(b'\x05\x01\x00');assert readn(c,2)==b'\x05\x00'
            c.sendall(b'\x05\x01\x00\x01'+socket.inet_aton('198.51.100.10')+struct.pack('!H',80))
            b=readn(c,4);assert b[1]==0,b
            if b[3]==1: readn(c,4+2)
            elif b[3]==4: readn(c,16+2)
            elif b[3]==3: readn(c,readn(c,1)[0]+2)
            c.sendall(b'GET / HTTP/1.1\r\nHost: fixture.invalid\r\nConnection: close\r\n\r\n')
            data=b''
            while b'PASS' not in data:
                v=c.recv(4096)
                if not v: break
                data+=v
            assert b'200 OK' in data and b'PASS' in data,data[:80]
    finally:
        assert exchange(host,'stop')['ok']

def launch(folder,ins,echo):
    cfg={'log':{'loglevel':'debug'},'inbounds':[ins],'outbounds':[{'protocol':'freedom','settings':{'redirect':f'127.0.0.1:{echo}','finalRules':[{'action':'allow','ip':['127.0.0.1/32'],'port':str(echo),'network':'tcp'},{'action':'block'}]}}]}
    f=folder/'server.json'; f.write_text(json.dumps(cfg));log=folder/'server.log'
    with log.open('wb') as l:
        proc=subprocess.Popen([xray,'run','-c',f],stdout=l,stderr=l)
    time.sleep(.5)
    if proc.poll() is not None: raise RuntimeError(log.read_text())
    return proc
def run():
  server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
  thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
  with tempfile.TemporaryDirectory() as t:
    folder=Path(t)
    with subprocess.Popen([engine/'bridge','chrome-extension://alcngeojdmjndfeoaejjmjkbnkecojhc/'],stdin=subprocess.PIPE,stdout=subprocess.PIPE) as host:
      try:
        assert exchange(host,'status')['inboundFormats']
        # Plain VLESS: prove an actual proxied HTTP response, not just SOCKS readiness.
        port=freeport();ins={'listen':'127.0.0.1','port':port,'protocol':'vless','settings':{'clients':[{'id':uid}],'decryption':'none'},'streamSettings':{'network':'tcp','security':'none'}}
        proc=launch(folder,ins,server.server_port)
        try:
            exercise(host,f'vless://{uid}@127.0.0.1:{port}?encryption=none&security=none&type=tcp')
            print('PASS plain VLESS TCP local HTTP',flush=True)
        finally: proc.terminate();proc.wait(timeout=10)
        # WireGuard: independently generated keys and server; no kernel TUN.
        sk,sp=keypair('wg'); ck,cp=keypair('wg');port=freeport(socket.SOCK_DGRAM)
        ins={'listen':'127.0.0.1','port':port,'protocol':'wireguard','settings':{'secretKey':sk,'address':['10.66.0.1/24'],'peers':[{'publicKey':cp,'allowedIPs':['10.66.0.2/32']}],'mtu':1280,'noKernelTun':True}}
        proc=launch(folder,ins,server.server_port)
        try:
            line=f'wireguard://{quote(ck,safe="")}@127.0.0.1:{port}?'+urlencode({'publickey':sp,'address':'10.66.0.2/32','mtu':1280,'dns':'1.1.1.1, 1.0.0.1'})
            exercise(host,line)
            print('PASS WireGuard UDP tunnel local HTTP',flush=True)
        finally: proc.terminate();proc.wait(timeout=10)
      finally:
        host.stdin.close();host.wait(timeout=8)
  server.shutdown()
if __name__=='__main__':run()
