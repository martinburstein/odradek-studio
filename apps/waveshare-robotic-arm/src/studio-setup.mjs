import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import * as model from '../public/manual/model.js';
import {validateSetupChecklist} from '../public/presets/home-model.js';
import {runSayAhh} from './stylus-loading.mjs';
import {assertLiftHealth} from './z-lift-actuators.mjs';
import {createCameraSource} from './camera-source.mjs';

export function setupControllerClient(root){
 const allowed=new Set(['status','manual/state','owner','release','movement/session','movement/execute']);
 return async(route,body)=>{
  if(!allowed.has(route))throw Error('Unsupported startup operation');
  const {token}=JSON.parse(await fs.readFile(path.join(root,'runtime/access.json'),'utf8'));
  const r=await fetch('http://127.0.0.1:8787/api/'+route,{method:body===undefined?'GET':'POST',headers:{authorization:'Bearer '+token,...(body===undefined?{}:{'content-type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(route==='movement/execute'?150000:60000)});
  const s=await r.json();if(!r.ok||s.error)throw Error(s.error??'Controller unavailable');return s;
 };
}

export function createSetupCamera(){
 const source=createCameraSource({verified:true,url:'http://127.0.0.1:8788/snapshot'});
 return {
  async status(){const r=await fetch('http://127.0.0.1:8788/status',{signal:AbortSignal.timeout(2500)});if(!r.ok)throw Error('Camera service unavailable');return r.json();},
  snapshot:()=>source.snapshot()
 };
}

function checkCamera(s,now){
 const age=now-Date.parse(s.receivedAt);
 if(s.robotAccess!==false||s.fresh!==true||s.error||!Number.isSafeInteger(s.sequence)||s.sequence<1||!Number.isFinite(age)||age<0||age>2000)throw Error(s.error||'Camera has no fresh frames. Check its USB connection, then try Say Cheese again.');
 return s;
}
function checkIdle(s){
 const e=s.execution??{};
 if(s.owner||s.movement?.active||s.movement?.session||s.task?.active||e.busy||e.lifecycle||e.cleanupPending||e.recoveryRequired||e.outstandingTransportOperations)throw Error('Wait for the Controller to finish and release ownership.');
}

export function createStudioSetup({api,camera,load=runSayAhh,wait=delay,now=Date.now}={}){
 const flows=new Map();let active=null,clock=null,cached=null,cacheAt=0,pending=null;
 const get=id=>{
  if(!flows.has(id)){if(flows.size>=64){const unused=[...flows.keys()].find(key=>key!==active?.id);if(unused)flows.delete(unused);}flows.set(id,{id:randomUUID(),ahh:{state:'idle'},cheese:{state:'idle'},entered:false,error:null,binding:null,confirmations:null});}
  return flows.get(id);
 };
 const inspect=async(force=false)=>{
  if(!force&&cached&&now()-cacheAt<1500)return cached;
  if(pending)return pending;
  pending=(async()=>{const s=await api('status');s.manual=await api('manual/state');cached=s;cacheAt=now();return s;})().finally(()=>{pending=null;});return pending;
 };
 const invalidate=(f,message)=>{f.ahh={state:'idle'};f.cheese={state:'idle'};f.entered=false;f.confirmations=null;f.frame=null;f.error=message;f.binding=null;};
 const bind=(f,s)=>{
  if(!s.connected||s.mode!=='serial'||!s.serialConnectionId)throw Error('Connect and power on the identified arm first.');
  if(f.binding&&f.binding!==s.serialConnectionId){invalidate(f,'Arm connection changed. Start setup again.');throw Error(f.error);}
  const stopAt=s.history?.filter(row=>row.kind==='stop'&&row.reason!=='Command owner released').at(-1)?.at??null;
  if(f.binding&&f.ahh.state==='passed'&&f.stopAt!==stopAt){invalidate(f,'Controller stopped. Inspect the arm and start setup again.');throw Error(f.error);}
  return s.serialConnectionId;
 };
 const publicFlow=f=>({id:f.id,connectionId:f.binding,ahh:{...f.ahh},cheese:{...f.cheese},entered:f.entered,error:f.error,confirmations:f.confirmations,checkedAt:f.checkedAt??null});
 const job=(id,f,work)=>{
  if(active)throw Error('A setup operation is already running.');
  const ticket={id,cancelled:false};active=ticket;f.error=null;
  ticket.done=(async()=>{try{await work(ticket);}catch(e){f.error=e.message;if(f.ahh.state==='busy')f.ahh={state:'error'};if(['busy','decoding'].includes(f.cheese.state))f.cheese={state:'error'};}finally{cached=null;if(active===ticket)active=null;}})();
 };
 const ready=async(f)=>{const s=await inspect(true);bind(f,s);checkIdle(s);const reason=model.blockedReason(s,now(),true);if(reason)throw Error(reason);assertLiftHealth(s.motorHealth);return s;};
 return {
  clock:()=>clock&&clock.expiresAt>now()?clock:null,
  async state(id){
   const f=get(id);let equipment;
   try{
    const s=active&&cached?cached:await inspect();
    if(f.binding)try{bind(f,s);}catch(e){if(f.binding)invalidate(f,e.message);}
    if(!active&&f.cheese.state==='passed')try{checkCamera(await camera.status(),now());}catch(e){f.cheese={state:'error'};f.entered=false;f.confirmations=null;f.frame=null;f.error=e.message;}
    equipment={controller:true,arm:s.connected===true&&s.mode==='serial',reason:active?null:model.blockedReason(s,now(),true)||null};
   }
   catch(e){equipment={controller:false,arm:false,reason:e.message};}
   return {...publicFlow(f),equipment,busy:!!active};
  },
  ahh(id){
   const f=get(id);if(f.ahh.state==='passed')throw Error('Loading is already complete. Use Say Cheese or start a new setup.');
   job(id,f,async ticket=>{
    f.ahh={state:'busy'};f.cheese={state:'idle'};f.entered=false;f.confirmations=null;
    const s=await inspect(true);f.binding=bind(f,s);
    const clockId=randomUUID();
    await load({api,model,wait,now,emit:()=>{},clock:{update:async patch=>{
     if(ticket.cancelled)throw Error('Setup stopped.');
     clock={...(clock?.id===clockId?clock:{}),id:clockId,preview:false,...patch,expiresAt:now()+180000};
     if(patch.phase==='placement')f.ahh={state:'busy',phase:'placement',deadline:patch.deadline};
    }}}).then(result=>{
     if(ticket.cancelled)throw Error('Setup stopped.');
     if(!result.historyReady)throw Error('Movement recovery required before completing setup.');
     f.stopAt=result.lastStopAt??null;f.ahh={state:'passed',measuredDegrees:result.measuredDegrees,measuredAt:result.measuredAt};
    });
   });return publicFlow(f);
  },
  cheese(id){
   const f=get(id);if(f.ahh.state!=='passed')throw Error('Complete Say Ahh first.');
   job(id,f,async ticket=>{
    f.cheese={state:'busy'};f.entered=false;f.confirmations=null;await ready(f);
    const first=checkCamera(await camera.status(),now());await wait(350);
    const second=checkCamera(await camera.status(),now());
    if(second.device!==first.device||second.sequence<=first.sequence||Date.parse(second.receivedAt)<=Date.parse(first.receivedAt))throw Error('Camera frames are not advancing. Reconnect the camera and try again.');
    const frame=await camera.snapshot();
    if(!['image/jpeg','image/png','image/webp'].includes(frame.type)||!frame.bytes?.length||frame.bytes.length>2*1024*1024)throw Error('Camera did not return a usable image.');
    if(ticket.cancelled)throw Error('Setup stopped.');
    f.frame=frame;f.cheese={state:'decoding',probeId:randomUUID(),device:second.device,sequence:second.sequence,checkedAt:new Date(now()).toISOString()};
   });return publicFlow(f);
  },
  frame(id){const f=get(id);if(!f.frame||!['decoding','passed'].includes(f.cheese.state))throw Error('Run Say Cheese to obtain a fresh camera image.');if(now()-Date.parse(f.frame.receivedAt)>10000)throw Error('Camera diagnostic image expired. Run Say Cheese again.');return f.frame;},
  async decoded(id,body){
   const f=get(id);if(f.cheese.state!=='decoding'||body.probeId!==f.cheese.probeId||!Number.isInteger(body.width)||!Number.isInteger(body.height)||body.width<320||body.height<240||body.width>8192||body.height>8192)throw Error('Camera image did not decode at a usable resolution.');
   await ready(f);checkCamera(await camera.status(),now());
   f.cheese={...f.cheese,state:'passed',width:body.width,height:body.height};return publicFlow(f);
  },
  failed(id,body){const f=get(id);if(body.probeId!==f.cheese.probeId)throw Error('Camera check changed.');f.cheese={state:'error'};f.frame=null;f.error='Camera image could not be decoded. Check the connection and run Say Cheese again.';return publicFlow(f);},
  async enter(id,body){
   const f=get(id);if(active||f.ahh.state!=='passed'||f.cheese.state!=='passed')throw Error('Finish stylus loading and the camera check first.');
   const confirmations=validateSetupChecklist(body.confirmations);await ready(f);checkCamera(await camera.status(),now());
   f.confirmations=confirmations;f.checkedAt=new Date(now()).toISOString();f.entered=true;return publicFlow(f);
  },
  reset(id){if(active)throw Error('Finish or stop the current operation first.');const f=get(id);invalidate(f,null);clock=null;return publicFlow(f);},
  stop(){if(active)active.cancelled=true;for(const f of flows.values())invalidate(f,'Software stop requested. Inspect the arm before starting again.');clock=clock?{...clock,phase:'error',message:'Setup stopped.',expiresAt:now()+180000}:null;cached=null;},
  async settled(){await active?.done;}
 };
}
