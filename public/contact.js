(() => {
  const form=document.querySelector('.compose form');
  const status=form.querySelector('[role="status"]');
  const submit=form.querySelector('[type="submit"]');
  const fields=[...form.querySelectorAll('input,textarea')];
  const email=document.querySelector('.address a[href^="mailto:"]');
  function report(kind,message) {
    status.dataset.kind=kind;
    status.textContent=message;
    if(kind==='error') {
      const link=document.createElement('a');
      link.href=email.href;
      link.textContent=email.textContent;
      status.append(' Email me at ',link,'.');
    }
  }

  let pending;
  submit.disabled=false;
  form.addEventListener('input',()=>{
    if(!submit.disabled)report('','Your details are saved privately so I can reply.');
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(submit.disabled)return;
    const data=Object.fromEntries(new FormData(form));
    for(const name of ['sender','email','message'])data[name]=data[name].trim();
    if(!data.sender||!data.message)return report('error','Please enter your name and message.');
    const content=JSON.stringify(data);
    if(pending?.content!==content)pending={content,id:crypto.randomUUID()};
    submit.disabled=true;
    fields.forEach(field=>field.readOnly=true);
    submit.textContent='Sending…';
    report('','Saving your message…');
    const controller=new AbortController();
    const deadline=setTimeout(()=>controller.abort(),15000);
    try {
      const response=await fetch('/api/contact',{
        method:'POST',mode:'same-origin',credentials:'same-origin',redirect:'error',
        signal:controller.signal,headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...data,id:pending.id})
      });
      if(response.status===429)report('error','Too many messages. Please wait 15 minutes before retrying.');
      else if([400,413,415].includes(response.status))report('error','Please check your name, email and message.');
      else if(response.status===409){
        pending=null;
        report('error','That request ID was already used for another message. Please retry.');
      } else if([200,201].includes(response.status)&&(await response.json()).ok===true){
        pending=null;
        form.reset();
        report('success','Thanks! I’ve received your message.');
      } else throw Error('Delivery unconfirmed');
    } catch {
      report('error',controller.signal.aborted?'No confirmation after 15 seconds. You can retry safely.':'I couldn’t confirm delivery. Please try again.');
    } finally {
      clearTimeout(deadline);
      fields.forEach(field=>field.readOnly=false);
      submit.disabled=false;
      submit.textContent='Send message';
    }
  });
})();
