'use strict';
const a=require('node:assert/strict'), vm=require('node:vm');
require('./SelectRoute/core.js');
const {domain,validate,pac}=global.RouteChrome;
const s={enabled:true,profiles:[{id:'p1',name:'A',server:'proxy.one.example',port:443},{id:'p2',name:'B',server:'proxy.two.example',port:444}],rules:[{host:'*.example.com',id:'p1'},{host:'api.example.com',id:'p2'},{host:'bypass.example.com',id:'direct'}]};
const f=vm.runInNewContext(pac(validate(s))+';FindProxyForURL');
for(const [host,want] of Object.entries({'example.com':'HTTPS proxy.one.example:443','Sub.Example.Com.':'HTTPS proxy.one.example:443','f.example.com':'HTTPS proxy.one.example:443','api.example.com':'HTTPS proxy.two.example:444','bypass.example.com':'DIRECT','evil-example.com':'DIRECT','example.com.evil.test':'DIRECT','else.test':'DIRECT'}))
  a.equal(f('https://'+host,host),want);
a.equal(domain('https://www.Example.COM/a?q=b'),'www.example.com');
a.equal(domain('مثال.ایران'),'xn--mgbh0fb.xn--mgba3a4f16a');
for(const h of ['https://user:pass@domain.test','evil.test"\r','127.0.0.1','localhost','foo.localhost','https://[::1]/','vless://myserver'])
  a.throws(()=>domain(h));
for(const server of ['https://proxy.one.example','proxy.one.example:443','*.proxy.one.example','127.0.0.1','p.test;DIRECT','p.test@x.test'])
  a.throws(()=>validate({...s,profiles:[{...s.profiles[0],server}]}));
a.throws(()=>validate({...s,rules:[...s.rules,s.rules[0]]}));
a.throws(()=>validate({...s,profiles:[]}));
a.throws(()=>validate({...s,rules:[]}));
a.throws(()=>validate({...s,profiles:[{...s.profiles[0],port:70000}]}));
a.doesNotThrow(()=>validate({enabled:false,profiles:[],rules:[]}));
console.log('PASS matching, precedence, no direct fallback in routed decisions, safe parsing and validation');
const local=vm.runInNewContext(require('fs').readFileSync('SelectRoute/local.js','utf8')+';localPAC',{RouteChrome})
for(const mode of ['some','all']){
 const source=local(mode,'example.net\n*.example.com',32198)
 const match=vm.runInNewContext(source+';FindProxyForURL')
 for(const host of ['example.com','api.example.com','example.net','evil-example.com','cdn.example.net']){
 const selected=['example.com','api.example.com','example.net'].includes(host)
 a.equal(match('https://'+host,host),mode==='all'||selected?'SOCKS5 127.0.0.1:32198':'DIRECT')
 }
}
console.log('PASS Windows local PAC modes')
