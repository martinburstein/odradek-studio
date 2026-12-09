import {SETUP_CHECKLIST,setupIssue} from './home-model.js';

export function mountHome({api,onEnter,onManual,onRepair,onChecklist}){
 const root=document.createElement('section');root.id='studio-home';root.className='studio-home';
 root.innerHTML=`<div class="home-ambient" aria-hidden="true"></div><div class="home-start"><div class="home-orb" aria-hidden="true"><span>O<span>/</span>S</span></div><h2>Welcome</h2><div class="home-steps"><section class="home-step" data-step="ahh"><button class="home-action" data-action="ahh">Say Ahh!</button><p class="home-detail" data-detail="ahh" hidden></p></section><section class="home-step" data-step="cheese" hidden><button class="home-action" data-action="cheese">Say Cheese!</button><p class="home-detail" data-detail="cheese" hidden></p><details class="home-camera-view"><summary aria-label="Show camera view" title="Camera view">▧</summary><img class="home-camera" alt="Camera diagnostic view of the arm and work area" hidden></details></section><section class="home-step" data-step="go" hidden><button class="home-action" data-action="go">Let’s Go!</button></section></div><form class="home-checklist" hidden><h3>Setup</h3><div class="home-checks"></div><button class="home-action" type="submit" disabled>Enter Studio →</button></form></div><details class="home-service"><summary aria-label="Setup details and manual controls" title="Setup details">⚙</summary><div class="home-service-panel"><p class="home-status" role="status" aria-live="polite">Connecting…</p><p class="home-error" role="alert" hidden></p><button type="button" data-action="repair">Repair Controller</button><button type="button" data-action="manual">Manual controls</button><button type="button" data-action="reset">Start again</button></div></details>`;
 document.querySelector('.tabs').before(root);
 const $=q=>root.querySelector(q),buttons={ahh:$('[data-action=ahh]'),cheese:$('[data-action=cheese]'),go:$('[data-action=go]')};
 const form=$('form');for(const [key,text]of SETUP_CHECKLIST){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.name=key;input.required=true;label.append(input,document.createTextNode(text));$('.home-checks').append(label);}
 let state=null,requesting=false,decoding=null,cameraUrl=null;
 const error=message=>{const el=$('.home-error');el.textContent=setupIssue(message);el.hidden=!message;if(message)$('.home-service').open=true;};
 function render(s){
  state=s;const busy=requesting||s.busy||s.ahh.state==='busy'||['busy','decoding'].includes(s.cheese.state);
  $('.home-status').textContent=s.equipment?.reason?'Arm needs attention · '+setupIssue(s.equipment.reason):s.equipment?.arm?'Controller online · arm connected':'Connect the arm’s USB and motor power to begin.';
  $('.home-service').classList.toggle('needs-attention',!!s.equipment?.reason||!!s.error);$('.home-service>summary').textContent=s.equipment?.reason||s.error?'!':'⚙';
  for(const key of ['ahh','cheese']){const step=s[key],passed=step.state==='passed',card=$('[data-step='+key+']');card.classList.toggle('passed',passed);buttons[key].classList.toggle('passed',passed);buttons[key].disabled=busy||passed;}
  $('[data-step=cheese]').hidden=s.ahh.state!=='passed';$('[data-step=go]').hidden=s.cheese.state!=='passed';
  buttons.ahh.textContent=s.ahh.state==='passed'?'Say Ahh! ✓':s.ahh.state==='busy'?'Loading…':'Say Ahh!';
  $('[data-detail=ahh]').textContent=s.ahh.state==='passed'?'Synced to '+s.ahh.measuredDegrees.toFixed(2)+'° · no closing command':s.ahh.phase==='placement'?'Place the stylus while the clock counts down.':s.ahh.state==='busy'?'Waiting for the opening to complete.':'';
  buttons.cheese.textContent=s.cheese.state==='passed'?'Say Cheese! ✓':['busy','decoding'].includes(s.cheese.state)?'Checking camera…':'Say Cheese!';
  $('[data-detail=cheese]').textContent=s.cheese.state==='passed'?`${s.cheese.device} · ${s.cheese.width} × ${s.cheese.height} · fresh frames and image checked`:'Camera checks cover the connection and image; confirm physical clearance below.';
  buttons.go.disabled=busy||s.cheese.state!=='passed';buttons.go.classList.toggle('passed',s.entered);
  if(s.ahh.state!=='passed'||s.cheese.state!=='passed'){form.hidden=true;form.reset();$('.home-camera').hidden=true;}
  error(s.error);
  onChecklist(s.entered?s:null);
  if(s.cheese.state==='decoding'&&decoding!==s.cheese.probeId)void decodeCamera(s.cheese.probeId);
 }
 async function decodeCamera(probeId){
  decoding=probeId;let nextUrl;
  try{
   const r=await fetch('/api/setup/camera',{cache:'no-store',signal:AbortSignal.timeout(5000)});if(!r.ok)throw Error('Camera image unavailable.');
   const blob=await r.blob();nextUrl=URL.createObjectURL(blob);const image=new Image();image.src=nextUrl;await image.decode();
   const s=await api('setup/decoded',{probeId,width:image.naturalWidth,height:image.naturalHeight});
   if(cameraUrl)URL.revokeObjectURL(cameraUrl);cameraUrl=nextUrl;nextUrl=null;$('.home-camera').src=cameraUrl;$('.home-camera').hidden=false;render(s);
  }catch(e){if(nextUrl)URL.revokeObjectURL(nextUrl);try{render(await api('setup/camera-failed',{probeId}));}catch{error(e.message);}}
 }
 async function action(route){
  if(requesting)return;requesting=true;error(null);if(state)render(state);
  try{render(await api('setup/'+route,{}));}catch(e){error(e.message);}finally{requesting=false;if(state){for(const key of ['ahh','cheese'])buttons[key].disabled=state.busy||['passed','busy','decoding'].includes(state[key].state);}}
 }
 buttons.ahh.onclick=()=>void action('ahh');buttons.cheese.onclick=()=>void action('cheese');
 buttons.go.onclick=()=>{form.hidden=false;form.scrollIntoView({behavior:'smooth',block:'start'});form.querySelector('input')?.focus({preventScroll:true});};
 form.onchange=()=>{form.querySelector('button').disabled=!form.checkValidity();};
 form.onsubmit=async event=>{
  event.preventDefault();if(requesting||!form.checkValidity())return;requesting=true;form.querySelector('button').disabled=true;
  try{const confirmations=Object.fromEntries(SETUP_CHECKLIST.map(([key])=>[key,form.elements.namedItem(key).checked]));const s=await api('setup/enter',{confirmations});render(s);onEnter();}
  catch(e){error(e.message);}finally{requesting=false;form.querySelector('button').disabled=!form.checkValidity();}
 };
 $('[data-action=manual]').onclick=onManual;$('[data-action=repair]').onclick=onRepair;
 $('[data-action=reset]').onclick=async()=>{decoding=null;form.reset();form.hidden=true;await action('reset');};
 async function poll(){try{render(await api('setup'));}catch(e){error('Studio connection unavailable. '+e.message);}setTimeout(poll,1200);}
 void poll();return {show(){root.hidden=false;},hide(){root.hidden=true;},root};
}
