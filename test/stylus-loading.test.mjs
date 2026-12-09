import test from 'node:test';
import assert from 'node:assert/strict';
import {runSayAhh,PLACEMENT_MS} from '../apps/waveshare-robotic-arm/src/stylus-loading.mjs';
import * as model from '../apps/waveshare-robotic-arm/public/manual/model.js';

function fixture(options={}){
 let time=100000,owner=null,complete=false,waited=false,epoch=1;
 const calls=[],views=[],waits=[];
 const api=async(route,body)=>{
  calls.push({route,body});
  if(route==='status')return {
   mode:'serial',connected:!(waited&&options.disconnected),armed:false,commissioned:false,owner,
   measured:{base:0,shoulder:0,elbow:1.5,gripper:(waited?(options.finalDegrees??147.3):170)*Math.PI/180,source:'hardware'},
   telemetryUpdatedAt:new Date(time-(waited&&options.stale?3000:0)).toISOString(),
   manual:{ready:true},serialConnectionId:waited&&options.reconnect?'other':'connection',
   ownership:{active:!!owner,ownedByThisDevice:!!owner},
   movement:{historyReady:!options.blocked,active:false,session:null},
   execution:{stopEpoch:epoch+(waited&&options.stopped?1:0)}
  };
  if(route==='manual/state')return {ready:!options.blocked,reason:'Existing movement hold'};
  if(route==='owner'){owner=body.owner;return {};}
  if(route==='release'){owner=null;epoch+=options.stopBeforeBaseline?2:1;return {};}
  if(route==='movement/session')return {session:{id:'one-session'}};
  if(route==='movement/execute'){
   // Opening takes time; its duration must not consume the placement window.
   time+=12000;complete=true;
   if(options.throws)throw Error('Unexpected manual joint displacement');
   return {id:'one-row',state:options.failed?'blocked':'complete',result:{cleanupVerified:!options.cleanupFailed,error:options.failed?'Opening failed':undefined}};
  }
  throw Error('Unexpected route '+route);
 };
 return {calls,views,waits,options:{api,model,clock:{update:v=>views.push({...v,at:time,complete})},now:()=>time,uuid:()=> 'test-command',emit:()=>{},wait:async ms=>{assert(complete);waits.push(ms);time+=ms;waited=true;}}};
}

test('one 150-degree target, then full 10 seconds, then a differing measured angle with no closing',async()=>{
 const f=fixture();const result=await runSayAhh(f.options);
 const sessions=f.calls.filter(c=>c.route==='movement/session');
 assert.equal(sessions.length,1);assert.deepEqual(sessions[0].body.moves,[{joint:'gripper',targetDegrees:150}]);
 assert.equal(f.calls.filter(c=>c.route==='movement/execute').length,1);
 assert.deepEqual(f.waits,[PLACEMENT_MS]);assert.equal(PLACEMENT_MS,10000);
 assert.equal(f.views.find(v=>v.phase==='placement').at,112000);
 assert.equal(f.views.find(v=>v.phase==='synced').at,122000);
 assert(Math.abs(result.measuredDegrees-147.3)<1e-9);assert.equal(result.noClosingCommand,true);
 const release=f.calls.findIndex(c=>c.route==='release');assert(release>f.calls.findIndex(c=>c.route==='movement/execute'));
 assert.equal(f.calls.at(-1).route,'status');
});

test('existing hold prevents ownership and all movement',async()=>{
 const f=fixture({blocked:true});await assert.rejects(runSayAhh(f.options),/Existing movement hold/);
 assert(f.calls.every(c=>c.body===undefined));assert.equal(f.waits.length,0);
});

for(const mode of ['failed','throws','cleanupFailed'])test(`${mode}: release ownership, no countdown and no retry`,async()=>{
 const f=fixture({[mode]:true});await assert.rejects(runSayAhh(f.options));
 assert.equal(f.calls.filter(c=>c.route==='movement/execute').length,1);
 assert.equal(f.calls.at(-1).route,'release');assert.equal(f.waits.length,0);
 assert(!f.views.some(v=>v.phase==='placement'||v.phase==='synced'));
});

for(const mode of ['stale','disconnected','stopped','reconnect','stopBeforeBaseline'])test(`${mode} prevents a sync claim and sends no extra target`,async()=>{
 const f=fixture({[mode]:true});await assert.rejects(runSayAhh(f.options));
 assert.equal(f.calls.filter(c=>c.route==='movement/execute').length,1);
 assert(!f.views.some(v=>v.phase==='synced'));
});
