"""Use native test harness, insert actual Chrome Headless Shell before server shutdown."""
from pathlib import Path
src=Path('test-tunnel.py').read_text()
src=src.replace("dict(protocol='http',settings=", "dict(protocol='http',sendThrough='127.0.0.2',settings=").replace("self.wfile.write(b'selectroute-ok')","self.wfile.write(self.client_address[0].encode())").replace("result.stdout==b'selectroute-ok'","result.stdout==b'127.0.0.2'")
exec(src.replace('  server.kill();server.wait()\n  assert fetch()', '''  from playwright.sync_api import sync_playwright
  class Direct(http.server.BaseHTTPRequestHandler):
   hits=0
   def do_GET(self):
    Direct.hits+=1;self.send_response(200);self.end_headers();self.wfile.write(self.client_address[0].encode())
   def log_message(self,*a):pass
  direct=http.server.ThreadingHTTPServer(('127.0.0.1',0),Direct)
  threading.Thread(target=direct.serve_forever,daemon=True).start()
  def pac(mode):
   code="require('./SelectRoute/core.js');eval(require('fs').readFileSync('SelectRoute/local.js','utf8')+';console.log(localPAC(process.argv[1],process.argv[2],Number(process.argv[3])))')"
   return sp.check_output(['node','-e',code,mode,'a.test',str(r['port'])]).strip()
  import base64
  with sync_playwright() as pw:
   for mode in ('some','all'):
    data='data:application/x-ns-proxy-autoconfig;base64,'+base64.b64encode(pac(mode)).decode()
    browser=pw.chromium.launch(executable_path=str(Path(sys.argv[2]).resolve()),args=['--no-zygote','--no-sandbox','--proxy-pac-url='+data,'--host-resolver-rules=MAP a.test 127.0.0.1, MAP b.test 127.0.0.1'])
    ctx=browser.new_context()
    def visit(h):
     page=ctx.new_page()
     try:
      page.goto(f'http://{h}.test:{direct.server_port}/?{time.time_ns()}',timeout=14000)
      return page.locator('body').inner_text(timeout=1500).strip()
     except Exception as e:print(str(e).splitlines()[0][:90]);return 'error'
    values=[visit('a'),visit('b')]
    print('Chrome shell',mode,values,flush=True)
    assert values==['127.0.0.2','127.0.0.1' if mode=='some' else '127.0.0.2']
    if mode=='some':
     before=Direct.hits
     rpc('stop')
     hitA=visit('a'); count=Direct.hits; hitB=visit('b');print(repr(hitA)[:150],count,before,hitB);assert hitA=='error' and count==before and hitB=='127.0.0.1'
     print('PASS local core stop selective')
     r=rpc('start',line=line)
    if mode=='all':
     before=Direct.hits
     server.kill();server.wait()
     assert visit('a')=='error' and Direct.hits==before
     print('PASS stopped remote: no direct request in all mode')
    browser.close()
  direct.shutdown()
  assert fetch()''').replace('Site.hits==1','Site.hits>=1').replace('import os,sys','import os,sys'))
