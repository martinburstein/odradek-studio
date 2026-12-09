import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createStudioSetup} from '../src/studio-setup.mjs';
import {createPresetServer} from '../src/preset-server.mjs';
import {SETUP_CHECKLIST} from '../public/presets/home-model.js';
import {homeChecklistForConnection} from '../public/sync/client.js';

const facts=Object.fromEntries(SETUP_CHECKLIST.map(([key])=>[key,true]));
test('Home facts transfer only to the exact current arm connection',()=>{
 const incoming={serialConnectionId:'old-connection',confirmations:{...facts,toolReady:true}};
 assert.equal(homeChecklistForConnection(incoming,{serialConnectionId:'new-connection'}),null);
 assert.equal(homeChecklistForConnection({...incoming,serialConnectionId:null},{serialConnectionId:null}),null);
 assert.equal(homeChecklistForConnection({...incoming,confirmations:{...incoming.confirmations,supervised:false}},{serialConnectionId:'old-connection'}),null);
 assert.equal(homeChecklistForConnection(incoming,{serialConnectionId:'old-connection'}).supervised,true);
});
function fixture(options={}){
 let time=1700000000000,owner=null,connection='connection-one',epoch=0,seq=0,manualReady=!options.hold,angle=170,history=[];
 const calls=[];
 const api=async(route,body)=>{
  calls.push({route,body});
  if(route==='status')return {mode:'serial',connected:true,serialConnectionId:connection,owner,armed:false,commissioned:false,history,telemetryUpdatedAt:new Date(time).toISOString(),measured:{base:0,shoulder:0,elbow:1.5,gripper:angle*Math.PI/180,source:'hardware'},motorHealth:{v:1210,torswitchB:1,torswitchS:1,torswitchE:1,torswitchH:1},ownership:{active:!!owner,ownedByThisDevice:!!owner},movement:{active:false,session:null,historyReady:manualReady},execution:{stopEpoch:epoch}};
  if(route==='manual/state')return {ready:manualReady,reason:'Existing movement hold'};
  if(route==='owner'){owner=body.owner;return {};}
  if(route==='release'){owner=null;epoch++;return {};}
  if(route==='movement/session')return {session:{id:'finite-session'}};
  if(route==='movement/execute'){time+=12000;angle=149.7;if(options.failed)return {state:'blocked',result:{error:'Unexpected manual joint displacement',cleanupVerified:true}};return {id:'completed-row',state:'complete',result:{cleanupVerified:true}};}
  throw Error('Unexpected operation: '+route);
 };
 const camera={
  status:async()=>({device:'Test camera',fresh:!options.cameraOffline,robotAccess:false,error:options.cameraOffline?'Camera disconnected':null,sequence:options.frozen?1:++seq,receivedAt:new Date(options.frozen?1700000000000:time).toISOString()}),
  snapshot:async()=>({bytes:Buffer.from('in-memory-image'),type:'image/jpeg',receivedAt:new Date(time).toISOString()})
 };
 const setup=createStudioSetup({api,camera,now:()=>time,wait:async ms=>{time+=ms;}});
 return {setup,calls,camera,changeConnection:()=>{connection='connection-two';time+=2000;},disable:()=>{manualReady=false;time+=2000;},disconnectCamera:()=>{options.cameraOffline=true;time+=2000;},externalStop:reason=>{time+=2000;epoch++;history.push({kind:'stop',reason,at:new Date(time).toISOString()});}};
}
async function loaded(f){f.setup.ahh('browser');await f.setup.settled();assert.equal((await f.setup.state('browser')).ahh.state,'passed');}
async function checked(f){await loaded(f);f.setup.cheese('browser');await f.setup.settled();let s=await f.setup.state('browser');assert.equal(s.cheese.state,'decoding');await f.setup.decoded('browser',{probeId:s.cheese.probeId,width:1280,height:720});}

test('startup polling is read-only, later steps reject out of order, no loading on page open',async()=>{
 const f=fixture();const s=await f.setup.state('browser');assert.equal(s.ahh.state,'idle');assert.equal(s.entered,false);
 assert(f.calls.every(c=>c.body===undefined));assert.throws(()=>f.setup.cheese('browser'),/Say Ahh/);await assert.rejects(f.setup.enter('browser',{confirmations:facts}),/Finish/);
});
test('one local button runs only 150-degree gripper motion and a full placement window',async()=>{
 const f=fixture();await loaded(f);const sessions=f.calls.filter(c=>c.route==='movement/session');assert.equal(sessions.length,1);assert.deepEqual(sessions[0].body.moves,[{joint:'gripper',targetDegrees:150}]);
 const s=await f.setup.state('browser');assert(Math.abs(s.ahh.measuredDegrees-149.7)<1e-9);assert.equal(s.cheese.state,'idle');assert.equal(s.entered,false);assert.equal(f.setup.clock().phase,'synced');
});
test('an opening failure never turns green or advances to camera and has no retry',async()=>{
 const f=fixture({failed:true});f.setup.ahh('browser');await f.setup.settled();const s=await f.setup.state('browser');assert.equal(s.ahh.state,'error');assert.equal(s.cheese.state,'idle');assert.match(s.error,/displacement/);assert.equal(f.calls.filter(c=>c.route==='movement/execute').length,1);
});
test('current movement hold blocks loading without claiming ownership or moving',async()=>{
 const f=fixture({hold:true});f.setup.ahh('browser');await f.setup.settled();assert.equal((await f.setup.state('browser')).ahh.state,'error');assert(f.calls.every(c=>c.body===undefined));
});
test('camera must advance and the browser must decode its diagnostic image before green',async()=>{
 const f=fixture();await loaded(f);const motionCount=f.calls.filter(c=>c.body).length;f.setup.cheese('browser');await f.setup.settled();let s=await f.setup.state('browser');assert.equal(s.cheese.state,'decoding');
 await assert.rejects(f.setup.enter('browser',{confirmations:facts}),/Finish/);
 await assert.rejects(f.setup.decoded('browser',{probeId:s.cheese.probeId,width:1,height:1}),/decode/);
 s=await f.setup.decoded('browser',{probeId:s.cheese.probeId,width:1280,height:720});assert.equal(s.cheese.state,'passed');assert.equal(f.calls.filter(c=>c.body).length,motionCount);
 assert.equal(f.setup.frame('browser').bytes.toString(),'in-memory-image');
});
for(const key of ['cameraOffline','frozen'])test(`${key} never passes the camera step`,async()=>{
 const f=fixture({[key]:true});await loaded(f);f.setup.cheese('browser');await f.setup.settled();assert.equal((await f.setup.state('browser')).cheese.state,'error');
});
test('all current setup facts are required, and entering Studio sends no movement',async()=>{
 const f=fixture();await checked(f);const before=f.calls.filter(c=>c.body).length;
 await assert.rejects(f.setup.enter('browser',{confirmations:{...facts,stylusSecure:false}}),/checkbox/);
 const s=await f.setup.enter('browser',{confirmations:facts});assert.equal(s.entered,true);assert.deepEqual(s.confirmations,facts);assert.equal(f.calls.filter(c=>c.body).length,before);
});
test('connection changes clear passed steps and stored confirmations',async()=>{
 const f=fixture();await checked(f);await f.setup.enter('browser',{confirmations:facts});f.changeConnection();const s=await f.setup.state('browser');assert.equal(s.ahh.state,'idle');assert.equal(s.cheese.state,'idle');assert.equal(s.confirmations,null);assert.equal(s.entered,false);
});
test('source/history holds appearing after camera checks block entry',async()=>{
 const f=fixture();await checked(f);f.disable();await assert.rejects(f.setup.enter('browser',{confirmations:facts}),/Existing movement hold/);assert.equal((await f.setup.state('browser')).entered,false);
});
test('Stop invalidates completion and no checklist can override it',async()=>{
 const f=fixture();await checked(f);f.setup.stop();await assert.rejects(f.setup.enter('browser',{confirmations:facts}),/Finish/);assert.equal((await f.setup.state('browser')).ahh.state,'idle');
});
test('a Stop from the embedded Manual controller also clears startup progress',async()=>{
 const f=fixture();await checked(f);f.externalStop('Operator software stop');const s=await f.setup.state('browser');assert.equal(s.ahh.state,'idle');assert.equal(s.cheese.state,'idle');assert.equal(s.entered,false);
});
test('ordinary ownership release does not clear the current setup',async()=>{
 const f=fixture();await checked(f);f.externalStop('Command owner released');assert.equal((await f.setup.state('browser')).cheese.state,'passed');
});
test('camera loss after a passed diagnostic clears entry and camera completion',async()=>{
 const f=fixture();await checked(f);await f.setup.enter('browser',{confirmations:facts});f.disconnectCamera();const s=await f.setup.state('browser');assert.equal(s.cheese.state,'error');assert.equal(s.ahh.state,'passed');assert.equal(s.entered,false);assert.equal(s.confirmations,null);
});
test('HTTP startup mutations require the existing local session and origin',async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'studio-home-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));const f=fixture();const app=await createPresetServer({directory,port:0,setup:f.setup});t.after(()=>app.close());
 const page=await fetch(app.url),cookie=page.headers.get('set-cookie').split(';')[0];
 assert.match(page.headers.get('content-security-policy'),/img-src 'self' blob:;/);
 assert.equal((await fetch(app.url+'/api/setup')).status,401);
 const body={method:'POST',headers:{cookie,'content-type':'application/json'},body:'{}'};
 assert.equal((await fetch(app.url+'/api/setup/ahh',body)).status,403);
 assert.equal((await fetch(app.url+'/api/setup/ahh',{...body,headers:{...body.headers,origin:'https://example.com'}})).status,403);
 assert.equal((await fetch(app.url+'/api/setup/ahh',{...body,headers:{...body.headers,origin:app.url},body:JSON.stringify({move:{joint:'base',targetDegrees:100}})})).status,400);
 assert.equal(f.calls.filter(c=>c.body).length,0);
 for(const asset of ['home.js','home.css','home-model.js'])assert.equal((await fetch(app.url+'/'+asset)).status,200);
 const start=await fetch(app.url+'/api/setup/ahh',{...body,headers:{...body.headers,origin:app.url}});assert.equal(start.status,202);await f.setup.settled();assert.equal((await (await fetch(app.url+'/api/setup',{headers:{cookie}})).json()).ahh.state,'passed');
});
