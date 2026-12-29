// Only use local profiles selected from the encrypted library. Remote
// subscription responses and ping messages cannot supply launch parameters.
async function coreRequest(action,args={}){
 const cap=await native('status')
 if(cap.error)return cap
 if(!cap.localProfiles)return {error:'upgradeCore'}
 return native(action,args)
}
function runNode(group,node,test=false){
 if(!group.localEngine)return test?native('ping',{lines:[node.line]}):native('start',{line:node.line})
 if(group.url||node.line||!node.profile)return {error:'profile'}
 return coreRequest(test?'pingProfile':'startProfile',{engine:group.localEngine,profile:node.profile,experimental:group.experimental===true})
}
