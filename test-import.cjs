const assert=require('node:assert/strict'),vm=require('node:vm')
vm.runInThisContext(require('fs').readFileSync(__dirname+'/SelectRoute/parser.js','utf8'))
const id='11111111-1111-4111-8111-111111111111'
const lines=['vless://'+id+'@node.example:443?security=reality&type=tcp&pbk=example&sni=test.example#DE','trojan://fake@node.example:443?security=tls&type=ws#FR','vmess://'+Buffer.from(JSON.stringify({id,add:'node.example',port:443,net:'grpc',tls:'tls'})).toString('base64'),'invalid'].join('\n')
for(const src of [lines,Buffer.from(lines).toString('base64')]){
 const s=parseSub(src);assert.equal(s.nodes.length,3);assert.equal(s.skip,1)
 assert.throws(()=>parseSub(src,'expire=1'))
 assert.throws(()=>parseSub(src,'total=5; download=4; upload=1'))
}
assert.throws(()=>parseSub('<html>bad</html>'))
console.log('PASS plain/base64, protocols, expiry, quota, malformed')
assert.throws(()=>parseSub('<html>login</html>'),/صفحه/)
assert.throws(()=>parseSub('[{"outbounds":[]}]'),/JSON/)
assert.throws(()=>parseSub(''),/خالی/)
assert.equal(parseSub('trojan://fake@node.example:443?security=tls#100%').nodes.length,1)
