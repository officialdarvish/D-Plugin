let hostPort,seq=0
const waiting=new Map()
function native(action,args={}){
 if(!hostPort){
  const port=chrome.runtime.connectNative('com.selectroute.engine')
  hostPort=port
  port.onMessage.addListener(r=>{const cb=waiting.get(r.id);if(cb)cb(r)})
  port.onDisconnect.addListener(()=>{
   void chrome.runtime.lastError
   if(hostPort!==port)return
   hostPort=null
   if(typeof loss==='function')loss('host')
   for(const cb of waiting.values())cb({error:'host'})
  })
 }
 return new Promise(resolve=>{
  const id=++seq,timer=setTimeout(()=>finish({error:'timeout'}),35000)
  function finish(r){clearTimeout(timer);waiting.delete(id);resolve(r)}
  waiting.set(id,finish)
  try{hostPort.postMessage({id,action,...args})}catch{finish({error:'host'})}
 })
}
function localPAC(mode,rules,port){
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('port')
 const proxy='SOCKS5 127.0.0.1:'+port
 if(mode==='all')return 'function FindProxyForURL(url,host){return "'+proxy+'";}'
 const hosts=[...new Set(rules.split(/[\s,،]+/).filter(Boolean).map(RouteChrome.domain))]
 if(!hosts.length)throw Error('rules')
 const conf=RouteChrome.validate({enabled:true,profiles:[{id:'p',name:'local',server:'local.invalid',port}],rules:hosts.map(host=>({host,id:'p'}))})
 return RouteChrome.pac(conf).replaceAll('HTTPS local.invalid:'+port,proxy)
}
