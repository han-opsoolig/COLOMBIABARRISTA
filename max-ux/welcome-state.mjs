// Local-only preference; no IP, fingerprint, credentials, identifiers, or network.
export const WELCOME_KEY='cb-max-welcome-v2';
const finished=new Set(['complete','skipped','member']);
export function welcomeState(storage,sessionStorage){
 let local=false,member=false;
 const read=key=>{try{return storage?.getItem(key)||sessionStorage?.getItem(key)||''}catch{try{return sessionStorage?.getItem(key)||''}catch{return ''}}};
 const write=(key,value)=>{for(const s of [storage,sessionStorage])try{s?.setItem(key,value)}catch{}};
 local=finished.has(read(WELCOME_KEY));
 return {
  decision(auth){if(auth==='member'){member=true;local=true;write(WELCOME_KEY,'complete');return 'member'}return local||member?'returning':'first'},
  finish(reason){if(!['complete','skipped'].includes(reason))return false;local=true;write(WELCOME_KEY,reason);return true},
  knownMember(){return member},
  completed(){return local},
 };
}
export const IDLE_MS=120000;
// Reset only by genuine interaction, visibility/route changes, or explicit opening.
// One reminder per continuous idle bout; no repeat until activity resumes.
export function idleReminder({clock={setTimeout:(f,n)=>setTimeout(f,n),clearTimeout:id=>clearTimeout(id)},canNotify,show,hide,idleMs=IDLE_MS}){
 let timer=null,stopped=false,notified=false;
 const clear=()=>{if(timer!==null)clock.clearTimeout(timer);timer=null};
 function schedule(){if(timer!==null||stopped||notified||!canNotify())return;timer=clock.setTimeout(()=>{timer=null;if(stopped||notified||!canNotify())return;notified=true;show()},idleMs)}
 function reset(){if(stopped)return;notified=false;clear();hide();schedule()}
 function pause(){clear();hide()}
 function dismiss(){clear();notified=true;hide()}
 return {reset,pause,dismiss,dispose(){stopped=true;clear();hide()},schedule};
}
