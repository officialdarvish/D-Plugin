'use strict';
// Own only the settings this add-on can modify; clear our overrides on disconnect.
const privacyValues = [
 ['networkPredictionEnabled', false],
 ['webRTCIPHandlingPolicy', 'disable_non_proxied_udp']
];
const privacyScope = {scope:'regular'};
async function unprotectRoute() {
 const results=await Promise.allSettled(privacyValues.map(async ([name])=>{
  const option=chrome.privacy?.network?.[name];
  if(option&&(await option.get({incognito:false})).levelOfControl==='controlled_by_this_extension')
    await option.clear(privacyScope);
 }));
 return results.every(r=>r.status==='fulfilled');
}
async function protectRoute() {
 try {
  for(const [name,value] of privacyValues){
   const option=chrome.privacy?.network?.[name];
   if(!option)throw Error('privacy-unavailable');
   const old=await option.get({incognito:false});
   if(!['controllable_by_this_extension','controlled_by_this_extension'].includes(old.levelOfControl))
     throw Error('privacy-not-controllable');
   await option.set({value,...privacyScope});
   const active=await option.get({incognito:false});
   if(active.levelOfControl!=='controlled_by_this_extension'||active.value!==value)
     throw Error('privacy-not-active');
  }
 } catch(e) {await unprotectRoute(); throw e;}
}
