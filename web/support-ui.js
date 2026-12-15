const byId=id=>document.getElementById(id);
const endpoint='/api/support/';
const sections={housing:'Open PGs & Hostels',food:'Open Mess & Tiffin',events:'Open Campus Events',colleges:'Open Colleges & Universities',owners:'Open owner information'};
async function post(path,payload){
 const r=await fetch(endpoint+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(12000)});
 const d=await r.json();
 if(!r.ok)throw new Error(d.error||'Something went wrong. Try again.');
 return d;
}
export function mountSupport(city){
 const modal=byId('support'), chat=byId('support-chat'), callback=byId('support-callback'), log=byId('support-log'), form=byId('callback-form'), status=byId('callback-status'), question=byId('support-question');
 let busy=false, canCallback=false, callbackHelp='';
 function mode(ai){byId('support-mode').textContent=ai?'RAVY AI SUPPORT':'RAVY GUIDED SUPPORT';byId('support-ai-note').hidden=!ai;}
 async function capability(){
  try{const r=await fetch(endpoint+'status',{cache:'no-store',signal:AbortSignal.timeout(6000)});if(!r.ok)throw new Error();const d=await r.json();canCallback=d.callbacks===true;callbackHelp=d.callbackHelpURL==='https://ravy-kharghar-field-guide.huedaria33.chatgpt.site/#explore'?d.callbackHelpURL:'';mode(d.mode==='ai');}
  catch{mode(false);canCallback=false;callbackHelp='';}
 }
 function add(text,type,section){
  const row=document.createElement('div'),p=document.createElement('p');
  row.className='support-msg '+type;p.textContent=text;row.append(p);
  if(Object.hasOwn(sections,section)){const a=document.createElement('a');a.href=section==='colleges'?'/colleges':'/#'+section;a.textContent=sections[section];a.addEventListener('click',()=>modal.close());row.append(a);}
  log.append(row);while(log.children.length>24)log.firstElementChild.remove();log.scrollTop=log.scrollHeight;
 }
 async function ask(q){
  if(busy||!q)return;
  busy=true;
  const send=byId('support-send').querySelector('button');send.disabled=true;
  add(q,'visitor');
  try{const d=await post('chat',{question:q,city});add(d.text,d.mode==='ai'?'assistant':'guided',d.section);}
  catch{add('Chat couldn’t load an answer. Try again or request a callback.','guided');}
  finally{busy=false;send.disabled=false;}
 }
 byId('support-open').addEventListener('click',()=>{chat.hidden=false;callback.hidden=true;modal.showModal();capability();});
 byId('support-send').addEventListener('submit',e=>{e.preventDefault();const q=question.value.trim();if(q&&!busy){question.value='';ask(q);}});
 chat.addEventListener('click',e=>{const btn=e.target.closest('[data-answer]');if(btn)ask(btn.dataset.answer);});
 byId('show-callback').addEventListener('click',async()=>{
  chat.hidden=true;callback.hidden=false;form.hidden=true;status.textContent='Checking callback availability…';
  await capability();
  status.textContent=canCallback?'':callbackHelp?'Callbacks still use the original RAVY site. Open it, then choose Help & support and Request a callback. ':'Callback requests are temporarily unavailable. No contact details will be collected.';
  if(!canCallback&&callbackHelp){const link=document.createElement('a');link.href=callbackHelp;link.textContent='Open RAVY support';status.append(link);}
  form.hidden=!canCallback;if(canCallback)byId('callback-phone').focus();
 });
 byId('back-to-chat').addEventListener('click',()=>{callback.hidden=true;chat.hidden=false;byId('show-callback').focus();});
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(!canCallback)return;
  const submit=form.querySelector('button');if(submit.disabled)return;
  submit.disabled=true;status.textContent='Saving your request…';
  try{
   const d=await post('callback',{city,phone:byId('callback-phone').value,topic:byId('callback-topic').value,window:byId('callback-window').value,consent:byId('callback-consent').checked});
   if(!d.ref)throw new Error('Could not confirm that the request was saved.');
   status.textContent='Callback requested. Your reference is '+d.ref+'.';
   form.reset();form.hidden=true;status.tabIndex=-1;status.focus();
  }catch(err){status.textContent=err.message==='Failed to fetch'?'Could not confirm your request. Please try again.':err.message;}
  finally{submit.disabled=false;}
 });
 modal.addEventListener('close',()=>{form.reset();byId('support-open').focus({preventScroll:true});});
}
