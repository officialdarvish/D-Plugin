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
 const original=structuredClone(config.list)
 assert.equal((await ctx.serial({action:'connect'})).ok,true)
 assert.equal(config.startedAt,1000)
 now=3400
 assert.equal((await ctx.serial({action:'restore'})).ok,true)
 assert.equal(config.startedAt,3400)
 assert.equal((await ctx.serial({action:'off'})).ok,true)
 assert.equal(config.startedAt,undefined)
 assert.deepEqual(original,config.list)
 ctx.native=async()=>({error:'host'})
 assert.equal((await ctx.serial({action:'connect'})).error,'host')
 assert.equal(config.startedAt,undefined)
 console.log('PASS connect, restore, disconnect, failed start, original subscriptions')
})().catch(err=>{console.error(err);process.exitCode=1})
