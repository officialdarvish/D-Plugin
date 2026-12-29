const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')

function fixture(available=true) {
 const calls=[]
 const ctx=vm.createContext({native:async (action,args)=>{
  calls.push([action,args])
  return action==='status'?{localProfiles:available}:{port:29125}
 }})
 for(const script of ['parser','engine-worker']){
  vm.runInContext(fs.readFileSync(__dirname+'/../extension/'+script+'.js','utf8'),ctx)
 }
 return {ctx,calls}
}
test('legacy subscriptions still use only Xray',async()=>{
 const {ctx,calls}=fixture(false)
 const line='socks5://127.0.0.1:19080'
 await ctx.runNode({url:'https://example.invalid'},{line})
 await ctx.runNode({url:'https://example.invalid'},{line},true)
 assert.deepEqual(calls.map(x=>x[0]),['start','ping'])
 assert.throws(()=>ctx.parseSub('brook://server?server=example.invalid'))
})
test('subscription data cannot select or supply a local profile',async()=>{
 const {ctx,calls}=fixture()
 const result=await ctx.runNode({url:'https://example.invalid',localEngine:'tor'},{profile:'x'})
 assert.equal(result.error,'profile')
 assert.equal(calls.length,0)
})
test('new profile commands require an affirmative bridge capability',async()=>{
 const {ctx,calls}=fixture(false)
 const result=await ctx.runNode({localEngine:'tor'},{profile:'x'})
 assert.equal(result.error,'upgradeCore')
 assert.equal(calls.length,1)
})
test('local connection and ping only forward selected identifiers',async()=>{
 const {ctx,calls}=fixture()
 for(const test of [false,true]) await ctx.runNode({localEngine:'sing-box'},{profile:'office',label:'secret'},test)
 assert.deepEqual(calls.map(x=>x[0]),['status','startProfile','status','pingProfile'])
 assert.deepEqual({...calls[1][1]},{engine:'sing-box',profile:'office',experimental:false})
})
