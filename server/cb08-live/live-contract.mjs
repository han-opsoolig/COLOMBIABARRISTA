export const BASE='/api/dj/live';
export const AUTO='/api/dj/autodj';
export const CHUNK=192000, MAXJSON=16384, LEASE_MS=3500;
export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SOURCE=/^[A-Za-z0-9_-]{8,50}$/;
export const REV=/^[A-Za-z0-9_-]{8,80}$/;
export const BEARER=/^Bearer eyJ[A-Za-z0-9_-]{10,512}\.[A-Za-z0-9_-]{10,4096}\.[A-Za-z0-9_-]{10,1024}$/;
export function route(path,method){
 if(path===AUTO+'/playlist'&&method==='GET')return {name:'auto_get',max:0};
 if(path===AUTO+'/playlist'&&method==='PUT')return {name:'auto_put',max:MAXJSON,type:'application/json'};
 if(path===AUTO+'/activate'&&method==='POST')return {name:'auto_activate',max:MAXJSON,type:'application/json'};
 if(path===BASE+'/start'&&method==='POST')return {name:'start',max:MAXJSON,type:'application/json'};
 if(path===BASE+'/status'&&method==='GET')return {name:'status',max:0};
 if(path===BASE+'/stop'&&method==='POST')return {name:'stop',max:MAXJSON,type:'application/json'};
 const m=new RegExp('^'+BASE+'/([a-zA-Z0-9-]{36})/chunk$').exec(path);
 if(m&&UUID.test(m[1])&&method==='POST')return {name:'chunk',id:m[1],max:CHUNK,type:'application/octet-stream'};
 return null;
}
export function uniqueSources(a){return Array.isArray(a)&&a.length<=200&&a.every(x=>typeof x==='string'&&SOURCE.test(x))&&new Set(a).size===a.length;}
export function validPlan(p){return !!p&&Object.keys(p).sort().join(',')==='approvalRevision,channels,codec,microphone,sampleRate,sourceIds'&&p.codec==='pcm_s16le'&&p.sampleRate===48000&&p.channels===2&&REV.test(p.approvalRevision||'')&&typeof p.microphone==='boolean'&&uniqueSources(p.sourceIds)&&(p.microphone||p.sourceIds.length>0);}
export function validSeq(s){return typeof s==='string'&&/^(0|[1-9][0-9]{0,9})$/.test(s)&&Number(s)<4294967296;}
export const noStore={'cache-control':'private, no-store','x-content-type-options':'nosniff','cross-origin-resource-policy':'same-origin','referrer-policy':'no-referrer'};
export const reply=(status,body)=>Response.json(body,{status,headers:noStore});
const enc=new TextEncoder();
export async function sha256(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof bytes==='string'?enc.encode(bytes):bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');}
export async function sign(secret,method,path,ts,nonce,auth,seq,body,environment,greetingClaim="",greetingSource="",callId=""){
 const k=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const canonical=['cb-dj-live-v2',environment,method,path,ts,nonce,await sha256(auth),seq,greetingClaim,greetingSource,callId,await sha256(body)].join('\n');
 return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',k,enc.encode(canonical)))).map(x=>x.toString(16).padStart(2,'0')).join('');
}
export const validSecret=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43,128}$/.test(s);
