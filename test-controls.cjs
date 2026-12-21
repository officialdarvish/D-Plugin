const {JSDOM}=require('jsdom'),fs=require('fs'),assert=require('node:assert/strict')
const tick=()=>new Promise(resolve=>setTimeout(resolve,25))
async function run(popup,){
 const dom=new JSDOM(fs.readFileSync('SelectRoute/index.html','utf8'),{pretendToBeVisual:true,runScripts:'dangerously',url:'https://example.test/index.html'+(popup?'?popup':'')})
 const w=dom.window,d=w.document,$=id=>d.getElementById(id)
 let value,config,opened=false,deny=false,fail=false,offline=false,deniedSet=false
 const listener={addListener(){}}
 w.localStorage.setItem('dp.language','fa')
 w.scrollTo=()=>{}
 w.matchMedia=()=>({matches:true,addEventListener(){}})
 w.HTMLCanvasElement.prototype.getContext=()=>null
 w.HTMLElement.prototype.scrollIntoView=()=>{}
 w.TextEncoder=TextEncoder
 Object.defineProperty(w.crypto,'subtle',{value:require('node:crypto').webcrypto.subtle})
 let probes=0
 w.confirm=()=>true
 w.chrome={runtime:{async openOptionsPage(){opened=true}},storage:{local:{async setAccessLevel(){},async get(){return {config}},async set(o){config=structuredClone(o.config)}},onChanged:listener},permissions:{async request(){return !deny}},proxy:{settings:{onChange:listener,async get(){return {levelOfControl:value?'controlled_by_this_extension':'controllable_by_this_extension',value}},async set(o){if(deniedSet)throw Error();value=o.value},async clear(){value=null}}}}
 w.fetch=async url=>{
 if(offline)throw Error()
 if(url.includes('panel.example'))return {ok:!fail,status:410,headers:{get:()=>''},text:async()=>['DE','NL'].map(x=>'trojan://demo@node.example:443?security=tls&type=ws#'+x).join('\n')}
 return {ok:true,json:async()=>({ip:url.includes('start')?'a':'b',id:'mock'})}
 }
 function pref(){
 let active=false,value
 return {get:async()=>({value,levelOfControl:active?'controlled_by_this_extension':'controllable_by_this_extension'}),set:async o=>{value=o.value;active=true},clear:async()=>{active=false}}
 }
 w.chrome.privacy={network:{networkPredictionEnabled:pref(),webRTCIPHandlingPolicy:pref()}}
 const vm=require('vm')
 const handlers=[]
 let running=false
 Object.assign(w.chrome.runtime,{id:'test',onInstalled:listener,onStartup:listener,getURL:x=>'https://example.test/'+x,
 connectNative(){let cb;return {onMessage:{addListener(f){cb=f}},onDisconnect:listener,postMessage(m){
 if(m.action==='start')running=true
 if(m.action==='stop')running=false
 cb({id:m.id,port:34567,running,mode:'proxy-head-keepalive',ms:m.action==='ping'?[45,10][probes++]:85,error:offline?'probe':null})
 }}},
 onMessage:{addListener(f){handlers.push(f)}},sendMessage(m){return new Promise(resolve=>handlers.forEach(h=>h(m,{id:'test',url:w.location.href},resolve)))}})
 const ctx=vm.createContext({vault:w.chrome.storage.local,chrome:w.chrome,fetch:w.fetch,URL,AbortSignal,setTimeout,clearTimeout,TextDecoder,atob,importScripts(){}})
 for(const f of ['parser','core','local','privacy','subscriptions'])vm.runInContext(fs.readFileSync('SelectRoute/'+f+'.js','utf8'),ctx)
 for(const src of [...d.querySelectorAll('script')]){
 const script=d.createElement('script');script.textContent=src.getAttribute('src')==='vault.js'?'const vault={...chrome.storage.local,events:{}}':fs.readFileSync('SelectRoute/'+src.getAttribute('src'),'utf8');d.body.append(script)
 }
 await tick()
 async function click(id){
  const b=$(id);assert(!b.disabled&&!b.closest('[hidden]'),id+' unavailable')
  b.click();await tick()
 }
 const page=n=>{d.querySelector('nav [data-page='+n+']').click();assert(!$(n).hidden)}
 const msg=x=>assert($('msg').textContent.includes(x),x+' / '+$('msg').textContent)
 const dlg=$('modal')
 dlg.showModal=()=>dlg.open=true
 dlg.querySelector('form').onsubmit=e=>{e.preventDefault();dlg.returnValue=e.submitter.value;dlg.open=false;dlg.dispatchEvent(new w.Event('close'))}
 async function answer(ok){dlg.querySelector('[value='+(ok?'ok':'cancel')+']').click();await tick()}
 if(popup){await click('open');assert(opened)}
 await click('connect');assert(!$('manage').hidden)
 await click('add');msg('لینک')
 $('url').value='bad';await click('add');msg('نامعتبر')
 $('url').value='https://panel.example/sub/test'
 deny=true;await click('add');msg('مجوز');deny=false
 offline=true;await click('add');msg('لینک ذخیره');assert.equal(config.list.length,1);assert.equal(config.list[0].nodes.length,0)
 offline=false;$('refresh').click();await tick()
 assert.equal(config.list[0].nodes.length,2)
 page('settings');await click('quick');msg('موفق')
 await click('checkHost');msg('آماده')
 await click('best');assert.equal(config.list[0].index,1)
 d.querySelector('[data-mode=some]').click()
 await click('manageLink');$('title').value='B';$('url').value='https://panel.example/sub/two'
 await click('add');assert.equal(config.index,1)
 page('manage');$('list').children[0].querySelector('button').click();await tick();assert.equal(config.index,0)
 await click('rename');$('newName').value='changed';await answer(true);assert.equal(config.list[0].name,'changed')
 await click('rename');$('newName').value='bad';await answer(false);assert.equal(config.list[0].name,'changed')
 await click('remove');await answer(false);assert.equal(config.list.length,2)
 page('settings');$('subs').value=1;$('subs').onchange();$('nodes').value=1;$('nodes').onchange();await tick()
 assert.equal(config.list[1].index,1)
 page('manage');await click('refresh');assert.equal(config.list[1].index,1)
 fail=true;await click('refresh');msg('منقضی');assert.equal(config.list[1].nodes.length,2);fail=false
 page('settings');await click('apply');msg('دامنه')
 $('rules').value='*.example.org';$('rules').oninput();await click('apply');assert.equal(config.rules,'*.example.org')
 deniedSet=true;await click('connect');msg('نپذیرفت');deniedSet=false
 await click('connect');assert(value.pacScript.mandatory);assert.equal(d.body.dataset.signal,'on');assert(value.pacScript.data.includes('SOCKS5 127.0.0.1:34567'))
 page('home');await click('serverCard');assert.equal($('configRows').childElementCount,2)
 $('configRows').firstChild.click();await click('backChoice');assert.equal(config.list[1].index,1)
 await click('serverCard');$('configRows').firstChild.click();await click('applyChoice')
 assert.equal(config.list[1].index,0);assert.equal(d.body.dataset.signal,'on')
 assert(value.pacScript.mandatory);assert.equal(config.active,config.list[1].nodes[0].label)
 page('manage');assert($('add').disabled);page('settings')
 d.querySelector('[data-mode=all]').click();await click('apply');assert(!value.pacScript.data.includes('DIRECT'))
 page('settings');d.querySelector('[data-mode=some]').click();$('rules').value='';await click('apply');msg('دامنه');assert(!value.pacScript.data.includes('DIRECT'))
 $('rules').value='example.org';await click('apply');assert(value.pacScript.data.includes('DIRECT'))
 await click('probe');assert.equal($('measured').textContent,'85 ms')
 offline=true;await click('probe');msg('موفق نبود');assert(value.pacScript.mandatory)
 offline=false;await click('off');assert(!value)
 page('manage');await click('remove');await answer(true);assert.equal(config.list.length,1)
 await click('remove');await answer(true);assert.equal(config.list.length,0);assert($('refresh').disabled)
 dom.window.close()
 console.log('PASS',popup?'popup':'panel','control flow with mock APIs')
}
run(true).then(()=>run(false))
