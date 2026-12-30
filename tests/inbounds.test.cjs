const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/fixtures/inbounds-synthetic.txt','utf8').trim();
function context(cap=true){
 const calls=[];
 const ctx=vm.createContext({URL,TextEncoder,TextDecoder,atob,btoa,Uint8Array,native:async(action,args)=>{calls.push(action);return action==='status'?{inboundFormats:cap}:{port:29000}}});
 for(const script of ['parser','engine-worker'])vm.runInContext(fs.readFileSync(__dirname+'/../extension/'+script+'.js','utf8'),ctx)
 return {ctx,calls}
}
test('17 synthetic Sanaei formats: 16 accepted, invalid SNI rejected',()=>{
 const {ctx}=context(), res=ctx.parseSub(source)
 assert.equal(res.nodes.length,16);assert.equal(res.skip,1)
 assert.equal(res.nodes.filter(n=>n.label.includes('NO TLS')).length,3)
 assert.equal(res.nodes.filter(n=>n.label.includes('wireguard / udp')).length,2)
 assert.equal(ctx.parseSub(btoa(source)).nodes.length,16)
 assert.match(res.skipReason,/SNI/)
});
test('reject unsafe options and malformed key/address/DNS/MTU',()=>{
 const {ctx}=context();const lines=source.split('\n'),wg=lines[15];
 for(const invalid of [wg.replace('mtu=1280','mtu=0'),wg.replace('address=10.66.0.2%2F32','address=10.66.0.2%2F33'),wg.replace('dns=1.1.1.1%2C+1.0.0.1','dns=example.invalid'),wg.replace(/publickey=[^&]+/,'publickey=bad'),wg.replace('#','&insecure=1#'),lines[0].replace('#','&allowInsecure=1#'),lines[7].replace('#','&sni=example.invalid#')]){
  assert.throws(()=>ctx.parseSub(invalid));
 }
});
test('older bridge cannot silently start new inbound',async()=>{
 const {ctx,calls}=context(false);const lines=source.split('\n');
 for(const line of [lines[7],lines[15]])assert.equal((await ctx.runNode({url:'https://example.invalid'},{line})).error,'upgradeInbound');
 assert.deepEqual(calls,['status','status']);
});
