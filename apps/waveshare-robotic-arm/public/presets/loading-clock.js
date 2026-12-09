export function mountLoadingClock({api}){
 const popup=document.createElement('dialog');popup.id='loading-clock';popup.className='loading-clock';popup.setAttribute('aria-label','Loading countdown');
 popup.innerHTML='<output aria-label="Seconds remaining">10</output>';
 document.body.append(popup);
 const number=popup.querySelector('output');
 let current=null,seenId=null,dismissedId=null,localDeadline=null;
 popup.addEventListener('cancel',()=>{dismissedId=current?.id;});
 function render(s,serverNow){
  current=s;if(!s){popup.close();return;}
  seenId=s.id;
  localDeadline=Number.isFinite(s.deadline)?performance.now()+Math.max(0,s.deadline-serverNow):null;
  if(s.phase!=='placement'||s.id===dismissedId||localDeadline===null){popup.close();return;}
  number.textContent=String(Math.ceil(Math.max(0,s.deadline-serverNow)/1000));
  if(!popup.open)popup.show();
 }
 function frame(){
  if(current?.phase==='placement'&&localDeadline!==null){
   const left=Math.max(0,localDeadline-performance.now());number.textContent=String(Math.ceil(left/1000));
   if(left===0){dismissedId=current.id;popup.close();}
  }
  requestAnimationFrame(frame);
 }
 async function poll(){
  try{const data=await api('loading-clock'+(seenId?'?seen='+encodeURIComponent(seenId):''));render(data.clock,data.serverNow);}
  catch{popup.close();current=null;}
  setTimeout(poll,200);
 }
 requestAnimationFrame(frame);void poll();return {popup};
}
