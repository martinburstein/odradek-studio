// Navigation only. The original Manual and Sync modules own every control.
for(const link of document.querySelectorAll('[data-studio-tab]'))link.addEventListener('click',event=>{event.preventDefault();parent.postMessage({studioTab:link.dataset.studioTab},'http://127.0.0.1:8790');});
if(location.pathname==='/studio/automatic/index.html')window.addEventListener('message',event=>{
 if(event.origin!=='http://127.0.0.1:8790'||event.source!==parent||event.data?.type!=='odradek-home-checklist')return;
 const f=event.data.confirmations,keys=['motorPower','baseSecured','stationaryNoContact','workspaceClear','stylusSecure','cablesSlack','supervised','cameraView'];
 const valid=f&&keys.every(key=>f[key]===true);
 window.dispatchEvent(new CustomEvent('studio:home-setup',{detail:valid?{confirmations:{...f,toolReady:f.stylusSecure},serialConnectionId:event.data.serialConnectionId}:null}));
});
