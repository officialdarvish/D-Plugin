const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs');
const operations=[];
function pref(key,base){
 let own=false,value=base;
 return {
  blocked:false,ignore:false,
  async get(){return {levelOfControl:this.blocked?'controlled_by_other_extensions':own?'controlled_by_this_extension':'controllable_by_this_extension',value}},
  async set(o){assert.equal(o.scope,'regular');operations.push(['set',key,o.value]);if(!this.ignore){own=true;value=o.value}},
  async clear(o){assert.equal(o.scope,'regular');assert(own);operations.push(['clear',key]);own=false;value=base;}
 };
}
const prediction=pref('prediction',true),rtc=pref('rtc','default');
const f=vm.runInNewContext(fs.readFileSync('SelectRoute/privacy.js','utf8')+';({protectRoute,unprotectRoute})',
 {chrome:{privacy:{network:{networkPredictionEnabled:prediction,webRTCIPHandlingPolicy:rtc}}}});
(async()=>{
 await f.protectRoute();
 assert.equal((await prediction.get()).value,false);
 assert.equal((await rtc.get()).value,'disable_non_proxied_udp');
 assert.equal(await f.unprotectRoute(),true);
 assert.equal((await prediction.get()).value,true);
 assert.equal((await rtc.get()).value,'default');
 rtc.blocked=true;
 await assert.rejects(f.protectRoute(),/privacy-not-controllable/);
 assert.equal((await prediction.get()).value,true);
 assert.equal(operations.filter(x=>x[0]==='clear'&&x[1]==='rtc').length,1);
 rtc.blocked=false;rtc.ignore=true;
 await assert.rejects(f.protectRoute(),/privacy-not-active/);
 assert.equal((await prediction.get()).value,true);
 console.log('PASS privacy settings applied and verified; disconnect and partial-apply rollback restore prior settings');
})().catch(e=>{console.error(e);process.exitCode=1});
