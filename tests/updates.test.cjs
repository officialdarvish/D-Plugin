const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
function fixture(state={},err=''){
 const alarms=new Map(),storage={updates:state},calls=[],config={},ui={}
 const listen={addListener(){}}
 const chrome={
  runtime:{getManifest:()=>({version:'1.3.0'}),onInstalled:listen,onStartup:listen,
   reload:()=>ui.reload=true,
   connectNative(name){
    assert.equal(name,'com.selectroute.updater.portable')
    let handler
    return {onMessage:{addListener(f){handler=f}},onDisconnect:listen,disconnect(){},
     postMessage(q){
      calls.push(q)
      const r={ok:true,previous:'',cores:[]}
      if(q.action==='check')Object.assign(r,{candidate:{version:'1.4.0',size:2000}})
      if(q.action==='download'){handler({percent:100});r.cached=true}
      if(q.action==='install'){r.installed=q.target;r.previous='1.3.0'}
      handler(err?{error:err}:r)
     }
    }
   }},
  storage:{local:{get:async()=>structuredClone(storage),set:async o=>Object.assign(storage,structuredClone(o))}},
  action:{setBadgeText:async p=>ui.badge=p.text,setBadgeBackgroundColor:async()=>{}},
  alarms:{get:async name=>alarms.get(name),create:async(n,v)=>alarms.set(n,v),clear:async n=>alarms.delete(n),onAlarm:listen},
  notifications:{create:async(id,o)=>ui.notification=o,onClicked:listen},i18n:{getUILanguage:()=>'en'}
 }
 const ctx=vm.createContext({chrome,enqueue:f=>f(),vault:{get:async()=>({config})},blockedRule:async()=>false,
  prefs:{get:async()=>({levelOfControl:'controllable'})},owner:'active',hostPort:null})
 vm.runInContext(fs.readFileSync(__dirname+'/../packaging/portable/ui/updates.js','utf8'),ctx)
 return {run:ctx.portableUpdates,calls,storage,config,ui,alarms}
}
test('startup checks once and waits for consent, with localized reminders',async()=>{
 const {run,calls,storage,alarms,ui}=fixture({notify:true})
 await run({op:'startup',lang:'fa'})
 await run({op:'open'})
 assert.deepEqual(calls.map(x=>x.action),['check'])
 assert.equal(alarms.get('portable-updates').periodInMinutes,360)
 assert.equal(ui.badge,'↑')
 assert.match(ui.notification.message,/نسخه/)
 await run({op:'later'})
 assert.equal(ui.badge,'')
 assert.ok(storage.updates.snooze>Date.now()+23*3600000)
 await run({op:'preferences',key:'auto',value:false})
 await run({op:'timer'})
 assert.equal(calls.length,1)
 assert.equal(alarms.has('portable-updates'),false)
})
test('background downloads never install or stop a protected connection',async()=>{
 const {run,calls,storage,config,ui}=fixture({download:true})
 config.armed=true
 await run({op:'check'})
 assert.deepEqual(calls.map(x=>x.action),['check','download'])
 assert.equal(storage.updateProgress,100)
 assert.equal((await run({op:'install',target:'1.4.0'})).ok,true)
 assert.equal(storage.updates.pending,'1.4.0')
 assert.equal(config.armed,true)
 assert.equal(ui.reload,undefined)
 config.armed=false
 await run({op:'resume'})
 assert.equal(calls.at(-1).action,'install')
 assert.equal(ui.reload,true)
 assert.equal(storage.updates.previous,'1.3.0')
 assert.equal(storage.updates.history.length,1)
})
test('failed signatures never offer installation, network errors retry',async()=>{
 const a=fixture({download:true},'signature')
 await a.run({op:'check'})
 assert.equal(a.storage.updates.candidate,null)
 assert.equal(a.calls.length,1)
 assert.equal(a.storage.updates.error,'signature')
 const b=fixture({},'network')
 await b.run({op:'check'})
 assert.equal(b.alarms.get('portable-retry').delayInMinutes,30)
})
test('consent is bound to the displayed version and can be cancelled',async()=>{
 const {run,calls,config,storage}=fixture()
 await run({op:'check'})
 await run({op:'install',target:'1.9.9'})
 assert.equal(calls.length,1)
 await run({op:'check'})
 config.applied='mandatory PAC'
 await run({op:'install',target:'1.4.0'})
 await run({op:'cancel'})
 config.applied=''
 await run({op:'resume'})
 assert.equal(storage.updates.pending,'')
 assert.ok(!calls.some(q=>q.action==='install'))
})
