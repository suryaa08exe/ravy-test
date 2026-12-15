// Browsing and local saves stay available to students without collecting accounts.
export function mountAccount(){
 const by=id=>document.getElementById(id),button=by('account'),dialog=by('account-dialog'),options=by('account-options');
 button.addEventListener('click',()=>dialog.showModal());
 dialog.addEventListener('close',()=>button.focus());
 const text=document.createElement('p');
 text.textContent='Student accounts aren’t open yet. You can still browse and save listings on this device.';
 options.replaceChildren(text);
 const link=document.createElement('a');link.className='outline';
 const registration=document.body.dataset.ownerPortal==='on';
 link.href=registration?'/owner-dashboard':'#owners';
 link.textContent=registration?'Open owner dashboard':'List your business';
 if(!registration)link.addEventListener('click',()=>dialog.close());
 options.append(link);
}
