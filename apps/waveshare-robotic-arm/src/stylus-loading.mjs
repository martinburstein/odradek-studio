import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

export const TARGET_DEGREES=150;
export const PLACEMENT_MS=10000;

function idleFeedback(s,now){
 const e=s.execution??{},age=now-Date.parse(s.telemetryUpdatedAt);
 if(!s.connected||s.mode!=='serial'||s.measured?.source!=='hardware')throw Error('Connected physical arm feedback required');
 if(!Number.isFinite(age)||age<0||age>2000||!Number.isFinite(s.measured?.gripper))throw Error('Fresh measured gripper feedback required');
 if(s.owner||s.movement?.active||s.movement?.session||s.task?.active||e.busy||e.lifecycle||e.cleanupPending||e.recoveryRequired||e.outstandingTransportOperations)throw Error('Idle unowned Controller required');
}

// Dependency injection lets offline tests exercise the real sequence without USB.
export async function runSayAhh({api,model,clock,wait=delay,now=Date.now,emit=console.log,uuid=randomUUID}){
 const owner='movement-operator';let owned=false;
 const state=async()=>{const s=await api('status');s.manual=await api('manual/state');return s;};
 try{
  const initial=await state();idleFeedback(initial,now());
  const reason=model.blockedReason(initial,now(),true);if(reason)throw Error(reason);
  await clock.update({phase:'opening',message:'Opening to 150°'});
  await api('owner',{owner});owned=true;
  const current=await state();
  const request=model.moveRequest(current,'gripper',TARGET_DEGREES,now());
  const begun=await api('movement/session',{owner,moves:[request.move],seconds:120,controlMode:'direct-manual'});
  emit(JSON.stringify({event:'admitted',targetDegrees:TARGET_DEGREES,sessionId:begun.session.id}));
  const row=await api('movement/execute',{owner,sessionId:begun.session.id,index:0,commandId:uuid()});
  emit(JSON.stringify({event:'result',targetDegrees:TARGET_DEGREES,id:row.id,state:row.state,outcome:row.result?.outcome,error:row.result?.error,cleanupVerified:row.result?.cleanupVerified}));
  if(row.state!=='complete'||row.result?.cleanupVerified!==true)throw Error(row.result?.error??'Opening incomplete; no retry');
  const deadline=now()+PLACEMENT_MS;
  await clock.update({phase:'placement',deadline,message:'Insert the stylus'});
  emit(JSON.stringify({event:'placement-window',seconds:10}));
  await api('release',{owner});owned=false;
  const baseline=await api('status');idleFeedback(baseline,now());
  if(baseline.serialConnectionId!==current.serialConnectionId||baseline.execution?.stopEpoch!==current.execution?.stopEpoch+1)throw Error('Stop or connection change before placement; sequence ended');
  if(!baseline.movement?.historyReady)throw Error('Movement history needs reconciliation');
  await wait(Math.max(0,deadline-now()));
  await clock.update({phase:'reading',message:'Reading measured gripper position'});
  const final=await api('status');idleFeedback(final,now());
  if(final.serialConnectionId!==baseline.serialConnectionId||final.execution?.stopEpoch!==baseline.execution?.stopEpoch)throw Error('Stop or connection change during placement; sequence ended');
  const result={event:'display-synced',measuredDegrees:final.measured.gripper*180/Math.PI,measuredAt:final.telemetryUpdatedAt,historyReady:final.movement?.historyReady===true,noClosingCommand:true,lastStopAt:final.history?.filter(row=>row.kind==='stop'&&row.reason!=='Command owner released').at(-1)?.at??null};
  await clock.update({phase:'synced',...result,message:result.historyReady?'Measured position · waiting for Say cheese':'Measured position · movement recovery required'});
  emit(JSON.stringify(result));
  return result;
 }catch(error){
  try{await clock.update({phase:'error',message:error.message});}catch{}throw error;
 }finally{
  if(owned)await api('release',{owner});
 }
}
