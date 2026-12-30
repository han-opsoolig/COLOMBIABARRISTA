import {CallController,turnIssuer} from './call-controller.mjs';
import {callRoute} from './call-worker.mjs';
import {UUID} from './live-contract.mjs';
export function createCallAdapter(bridge,env){
 // Deploy is prohibited until verified TURN relay, public stream mix and grant acceptance in isolated station.
 const enabled=env.CB_RADIO_CALL_ENABLED==='1'&&env.CB_RADIO_CALL_PROOF==='1'&&env.CB_DJ_BRIDGE_ENABLED==='1';
 let ice;try{if(enabled)ice=turnIssuer({secret:env.CB_RADIO_TURN_SECRET,urls:JSON.parse(env.CB_RADIO_TURN_URLS||'[]')})}catch{}
 let proofAt=0,proofLease=null;
 const controller=new CallController({enabled,productionProof:enabled,authorize:(b,s)=>bridge.authorize(b,s),ice,
  liveOwner:async()=>{
    const l=bridge.active;if(!l||!l.callBearer||!l.plan?.microphone||!l.sink.accepted?.()||l.sink.failed?.()||bridge.clock()-l.last>3500)return null;
    if(proofLease!==l.id||Date.now()-proofAt>2500){const a=await bridge.getAuth(l.callBearer),state=await bridge.status(a);if(bridge.active!==l||!state.ownLease||state.mode!=='live'||a.grant?.microphone!==true)return null;proofAt=Date.now();proofLease=l.id;}
    if(bridge.active!==l||bridge.clock()-l.last>3500)return null;
    return {uid:l.uid,sid:l.sid,leaseId:l.id,mode:'live',microphone:true,bearer:l.callBearer};
  }});
 return {controller,handle:async(method,url,head,bytes)=>{
   const u=new URL(url,'http://localhost'),r=callRoute(u.pathname,method,u.search);if(!r)return {code:405,body:{enabled:false,call:null,status:'method_not_allowed'}};
   if(bytes.length>r.max||r.max&&head.get('content-type')!=='application/json')return {code:400,body:{enabled:false,call:null,status:'invalid_body'}};
   try{const {bearer}=await bridge.verifiedProxy(method,u.pathname+u.search,head,bytes);
     const body=r.max?JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)):null;
     return await controller.handle({bearer,method,path:u.pathname,body,after:r.after});
   }catch{return {code:403,body:{enabled:false,call:null,status:'proxy_auth'}}}
 }};
}
// Integrator: after confirmed ordinary PCM chunk write, when verified own lease is still active,
// set l.callBearer = bearer in memory (only if l.plan.microphone & call enabled), erase on release.
// Before sending tagged PCM to sink, require call adapter.controller.validateCallChunk.
// Never log bearer, SDP or ICE; always check same call ID and current lease, no bypass.
// DJ public output mix is prior master + accepted caller fader; DJ mic-only return is separate WebRTC track.
export async function validateCallChunk(adapter,callId,auth,leaseId){return UUID.test(callId||'')&&await adapter.controller.validateCallChunk({id:callId,uid:auth.uid,sid:auth.sid,leaseId})}
