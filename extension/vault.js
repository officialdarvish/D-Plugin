'use strict';
// The local key is non-exportable through Web Crypto. It is not a defense against a compromised profile.
const vault=(()=>{
 const events=new BroadcastChannel('selectroute-config')
 const database=new Promise((resolve,reject)=>{
  const req=indexedDB.open('SelectRoute',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('local')
  req.onerror=()=>reject(req.error)
  req.onsuccess=()=>resolve(req.result)
 })
 async function access(name,value){
  const db=await database
  return new Promise((resolve,reject)=>{
   const tx=db.transaction('local',value===undefined?'readonly':'readwrite')
   const store=tx.objectStore('local')
   const req=value===undefined?store.get(name):store.put(value,name)
   tx.oncomplete=()=>resolve(req.result)
   tx.onabort=()=>reject(tx.error)
  })
 }
 function run(fn){return navigator.locks.request('sr-vault',fn)}
 async function get(){
  return run(async()=>{
   const row=await access('config')
   if(!row)return {}
   const key=await access('key')
   const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv},key,row.data)
   return {config:JSON.parse(new TextDecoder().decode(data))}
  })
 }
 function set({config}){
  const plain=new TextEncoder().encode(JSON.stringify(config))
  return run(async()=>{
   let key=await access('key')
   if(!key){
    key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
    await access('key',key)
   }
   const iv=crypto.getRandomValues(new Uint8Array(12))
   const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,plain)
   await access('config',{iv,data})
   events.postMessage('changed')
  })
 }
 return {get,set,events}
})()
