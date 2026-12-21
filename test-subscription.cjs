const fs=require('node:fs'), path=require('node:path'),os=require('node:os'),vm=require('node:vm'),assert=require('node:assert/strict')
const https=require('node:https'), {execFileSync}=require('node:child_process')
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'selectroute-'))
const key=path.join(folder,'key'),cert=path.join(folder,'cert')
execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'ignore'})
const ca=fs.readFileSync(cert)
const httpsFetch=(url,options)=>new Promise((resolve,reject)=>{
 const req=https.get(url,{ca,headers:options.headers,signal:options.signal},res=>{
 const chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>resolve({ok:res.statusCode===200,status:res.statusCode,headers:{get:k=>res.headers[k]},text:async()=>Buffer.concat(chunks).toString()}))
 });req.on('error',reject)
})
let count=0
const server=https.createServer({key:fs.readFileSync(key),cert:ca},(req,res)=>{
 count++
 assert.equal(req.url,'/sub/lab')
 if(count===3){res.writeHead(410);return res.end()}
 const line='vless://11111111-1111-4111-8111-111111111111@lab.invalid:443?security=tls&type=tcp#demo'+count
 res.end(Buffer.from(line).toString('base64'))
})
server.listen(0,'127.0.0.1',async()=>{
 try{
 const url='https://127.0.0.1:'+server.address().port+'/sub/lab'
 let config={list:[{url,nodes:[]}]}
 const event={addListener(){}}
 const context=vm.createContext({chrome:{runtime:{onMessage:event,onStartup:event,onInstalled:event},proxy:{settings:{get:async()=>({levelOfControl:'controllable_by_this_extension'})}}},vault:{get:async()=>({config}),set:async o=>{config=o.config}},URL,TextDecoder,atob,fetch:httpsFetch,AbortSignal,importScripts(){}})
 for(const f of ['parser','subscriptions'])vm.runInContext(fs.readFileSync('SelectRoute/'+f+'.js','utf8'),context)
 for(let i=1;i<=2;i++){assert.equal((await context.update(url,0)).count,1);assert(config.list[0].nodes[0].label.includes('demo'+i))}
 assert((await context.update(url,0)).error);assert(config.list[0].nodes[0].label.includes('demo2'))
 console.log('PASS local HTTPS: add, refresh, retain after 410 (Node TLS adapter)')
 }finally{server.close();fs.rmSync(folder,{recursive:true,force:true})}
})
