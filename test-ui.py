from pathlib import Path
import os,json,base64,hashlib
from playwright.sync_api import sync_playwright
root=Path('SelectRoute-Portable/SelectRoute').resolve()
m=json.loads((root/'manifest.json').read_text())
assert m['version']=='1.0.0'
assert ''.join(chr(97+int(ch,16)) for ch in hashlib.sha256(base64.b64decode(m['key'])).hexdigest()[:32])=='nfobdlmgipabklijkgafggfcjlkpaffg'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--single-process','--no-zygote','--no-sandbox'])
 p=b.new_page(viewport={'width':460,'height':598},device_scale_factor=1.5)
 p.set_default_timeout(6000)
 p.add_init_script("window.chrome={proxy:{settings:{get:async()=>({}),onChange:{addListener(){}}}},runtime:{sendMessage:async()=>({error:'host'})},permissions:{}}")
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('dialog',lambda e:e.accept())
 url=root.as_uri()+'/'+m['action']['default_popup']
 p.goto(url)
 def click(sel):
  p.click(sel)
  p.wait_for_function('!busy')
 def shot(name):
  p.mouse.move(1,1);p.evaluate('document.activeElement.blur()');p.wait_for_timeout(210);p.screenshot(path='D-Plugin-1.0.0-'+name+'.png')
 for lang in ['fa','en']:
  for theme in ['onyx','atlas','indigo']:
   p.evaluate('([l,t])=>{localStorage.setItem("dp.language",l);localStorage.setItem("dp.theme",t)}',[lang,theme])
   p.reload();p.wait_for_timeout(350)
   assert p.get_attribute('html','lang')==lang and p.get_attribute('html','data-theme')==theme
   p.evaluate("""async()=>{
    window.connected=false
    const names=['Oslo','Paris','Helsinki','Berlin','Lisbon','Vienna','Stockholm','Prague','London','Zurich','Frankfurt','Madrid']
    s={list:[{name:'Studio 1',index:0,nodes:[{label:'Other group'}]},{name:'Studio 2',index:2,nodes:names.map((x,i)=>({label:x+' '+(i+1)+' | مسیر مستقیم | خط ویژه · vless / tcp / reality'}))}],index:1,mode:'all',rules:''}
    proxy.get=async()=>({levelOfControl:connected?own:'controllable_by_this_extension',value:{pacScript:{data:s.applied,mandatory:true}}})
    chrome.runtime.sendMessage=async m=>{
     if(m.action==='choose'){
      if(m.group!==1||m.previous!==sub().index||m.live!==connected)return {error:'busy'}
      if(m.index===10)return {error:'config',restored:true}
      sub().index=m.index
     }
     if(m.action==='connect'||m.action==='off')connected=m.action==='connect'
     s.applied=connected?'mock':'';s.port=1;s.startedAt=connected?Date.now()-1458000:0;s.active=sub().nodes[sub().index].label
     await save()
     return {ok:true,port:1,ms:42,mode:'proxy-head-keepalive',running:connected}
    }
    await save();render();get('addbox').open=false;await state()
   }""")
   click('#serverCard');click('#configRows button:nth-child(4)');click('#applyChoice')
   assert p.evaluate('sub().index===3&&!connected')
   click('#mainAction' if theme=='atlas' else '#connect')
   assert p.evaluate("document.body.dataset.signal==='on'")
   click('#probe');assert '42' in p.inner_text('#measured')
   for sw,sh in [(25,25),(75,598),(100,600)]:
    p.set_viewport_size(dict(width=sw,height=sh));p.wait_for_timeout(225)
    assert p.evaluate("document.body.offsetWidth===460 && document.documentElement.scrollWidth>=460 && get('serverCard').offsetWidth>=395")
   p.set_viewport_size(dict(width=460,height=598))
   shot(theme+'-'+lang)
   for w,h in [(460,598),(325,468),(320,390)]:
    p.set_viewport_size(dict(width=w,height=h))
    diff=p.evaluate("document.querySelector('main').scrollHeight-document.querySelector('main').clientHeight")
    print(lang,theme,w,'overflow',diff)
    assert diff<=1 and p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    if w==320 and theme=='onyx':shot('narrow-'+lang)
    click('#serverCard svg:last-child')
    p.wait_for_timeout(200)
    assert p.url==url and p.is_visible('#home') and p.is_visible('#configPicker') and p.locator('#configRows button').count()==12
    assert 'Studio 2' in p.inner_text('#pickSub') and 'Other group' not in p.inner_text('#configRows')
    assert p.evaluate("get('applyChoice').getBoundingClientRect().bottom<=innerHeight && rows.clientHeight>80")
    if w==460:
     assert p.evaluate('rows.scrollHeight<=rows.clientHeight+1')
     if theme=='onyx':shot('list-'+lang)
    p.locator('#configRows').hover();p.mouse.wheel(0,1000)
    p.wait_for_function("rows.scrollTop+rows.clientHeight>=rows.scrollHeight-1")
    click('#configRows button:last-child')
    assert p.evaluate('chosen===11&&sub().index===3')
    click('#backChoice')
    p.focus('#serverCard');p.keyboard.press('Enter')
    for _ in range(12):p.keyboard.press('ArrowDown')
    assert p.evaluate('document.activeElement===rows.lastElementChild && rows.lastElementChild.getBoundingClientRect().bottom<=rows.getBoundingClientRect().bottom+1')
    p.keyboard.press('Enter');assert p.evaluate('chosen===11')
    p.keyboard.press('Escape');assert p.evaluate('document.activeElement===card&&sub().index===3')
   p.set_viewport_size(dict(width=460,height=598))
   click('#serverCard');click('#configRows button:nth-child(11)');click('#applyChoice')
   assert p.inner_text('#pickError');click('#backChoice')
   click('#serverCard');p.fill('#filterConfigs','Madrid');p.keyboard.press('Enter');p.keyboard.press('Enter')
   p.wait_for_selector('#configPicker',state='hidden')
   assert p.evaluate("sub().index===11&&connected&&get('active').textContent.includes('Madrid')&&s.list[0].index===0")
   assert '42' not in p.inner_text('#measured')
   if theme=='onyx':
    a=p.evaluate("get('aurora').toDataURL()");p.wait_for_timeout(250)
    assert a!=p.evaluate("get('aurora').toDataURL()")
    p.emulate_media(reduced_motion='reduce');p.wait_for_timeout(100)
    a=p.evaluate("get('aurora').toDataURL()");p.wait_for_timeout(150)
    assert a==p.evaluate("get('aurora').toDataURL()") and p.evaluate("document.querySelector('.wave').getAnimations().length===0")
    p.emulate_media(reduced_motion='no-preference')
   click('#mainAction' if theme=='atlas' else '#off')
   assert p.evaluate('!connected&&!s.applied')
   if theme=='onyx':
    for tab in ['settings','manage']:
     click('nav [data-page='+tab+']');shot(tab+'-'+lang)
   assert not errors,errors
   print('PASS',theme,lang,'row 12 mouse + keyboard, cancel, select, reconnect, disconnect')
 b.close()
