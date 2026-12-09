import fs from 'node:fs/promises';

const phases=new Set(['standby','opening','placement','reading','synced','error','preview-done']);
export async function readLoadingClock(file,now=Date.now()){
 try{
  const s=JSON.parse(await fs.readFile(file,'utf8'));
  if(!/^[a-f0-9-]{36}$/i.test(s.id??'')||!phases.has(s.phase)||typeof s.preview!=='boolean'||typeof s.message!=='string'||s.message.length>500||!Number.isFinite(s.expiresAt)||s.expiresAt<=now||s.expiresAt>now+180000)return null;
  if(s.phase==='placement'&&(!Number.isFinite(s.deadline)||s.deadline>now+10000))return null;
  if(s.phase==='synced'&&(!Number.isFinite(s.measuredDegrees)||!Number.isFinite(Date.parse(s.measuredAt))))return null;
  return s;
 }catch{return null;}
}
