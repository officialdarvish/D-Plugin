const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict')
const listener={addListener(){}}
let now=1000,config={index:0,list:[{nodes:[{label:'Local demo'}],index:0}]},value
const settings={
 get:async()=>({value,levelOfControl:value?'controlled_by_this_extension':'controllable_by_this_extension'}),
 set:async args=>{value=args.value},clear:async()=>{value=null}
}
const ctx=vm.createContext({
 importScripts(){}, Date:{now:()=>now},changing:false,hostPort:true,
 chrome:{runtime:{onMessage:listener,onStartup:listener,onInstalled:listener},proxy:{settings}},
 vault:{get:async()=>({config:structuredClone(config)}),set:async x=>{config=x.config}},
 protectRoute:async()=>{},unprotectRoute:async()=>true,localPAC:()=>'demo',
 native:async()=>({port:123})
})
vm.runInContext(fs.readFileSync('SelectRoute/parser.js','utf8'),ctx)
vm.runInContext(fs.readFileSync('SelectRoute/subscriptions.js','utf8'),ctx)
;(async()=>{
 let clears=0
 settings.clear=async()=>{clears++;value=null}
 config.list[0].nodes=[{label:'A',line:'A'},{label:'B',line:'B'}]
 const nodes=structuredClone(config.list[0].nodes)
 const choose=(index,extra={})=>ctx.serial({action:'choose',group:0,index,live:!!config.applied,previous:config.list[0].index,startedAt:config.startedAt,...extra})
 assert.equal((await choose(1)).ok,true)
 assert.equal(config.list[0].index,1)
 assert.equal((await choose(2)).error,'busy')
 assert.equal((await ctx.serial({action:'connect'})).ok,true)
 assert.equal((await choose(0,{startedAt:42})).error,'busy')
 ctx.native=async(_,args)=>args.line==='A'?{error:'config'}:{port:456}
 assert.equal((await choose(0)).restored,true)
 assert.equal(config.active,'B')
 assert.equal(config.list[0].index,1)
 ctx.native=async()=>({port:789})
 assert.equal((await choose(0)).ok,true)
 assert.equal(config.active,'A')
 assert.equal(config.list[0].index,0)
 ctx.native=async()=>({error:'host'})
 assert.equal((await choose(1)).restored,false)
 assert.equal(config.list[0].index,0)
 assert.equal(clears,0)
 assert(value.pacScript.mandatory)
 assert.deepEqual(config.list[0].nodes,nodes)
 console.log('PASS offline selection, stale input, failed switch, rollback, live switching, no proxy clear')
})().catch(err=>{console.error(err);process.exitCode=1})
