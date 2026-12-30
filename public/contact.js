(() => {
  const form = document.querySelector('.compose form');
  const status = form.querySelector('[role="status"]');
  const submit = form.querySelector('[type="submit"]');
  const fields = [...form.querySelectorAll('input,textarea')];
  const report = (kind, text) => {
    status.dataset.kind = kind;
    status.textContent = text;
  };
  if (!window.PORTFOLIO_API) {
    report('error', 'The form is offline. Please use my email address above.');
    return;
  }
  const remote = window.PORTFOLIO_API + '/api/contact';
  const local = ['localhost','127.0.0.1'].includes(location.hostname);
  const post = async body => {
    const routes = local ? [remote,remote] : ['/api/contact',remote,'/api/contact'];
    for (const [i,url] of routes.entries()) {
      const ctl = new AbortController();
      const timeout = setTimeout(() => ctl.abort(), i === 0 ? 28000 : 35000);
      try {
        const response = await fetch(url, {
          method: 'POST', credentials: 'omit', headers: {'Content-Type': 'application/json'},
          signal: ctl.signal, body
        });
        if ([400,413,429].includes(response.status)) return response.status;
        if (response.ok && (await response.json()).ok === true) return 200;
      } catch {
        // An interrupted response can follow a successful insert. Reuse the same ID.
      } finally { clearTimeout(timeout); }
      if (i + 1 < routes.length) {
        report('', 'Still connecting. Retrying automatically…');
        await new Promise(resolve => setTimeout(resolve, i ? 6000 : 2500));
      }
    }
    throw Error('Unconfirmed delivery');
  };
  form.closest('details').addEventListener('toggle', e => {
    if (e.target.open) fetch(local ? window.PORTFOLIO_API + '/healthz' : '/api/ready',
      {credentials:'omit',cache:'no-store'}).catch(() => {});
  }, {once:true});
  submit.disabled = false;
  let requestId;
  form.addEventListener('input', () => {
    requestId = null;
    report('', 'Your details are saved privately so I can reply.');
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const data = Object.fromEntries(new FormData(form));
    for (const key of ['sender','email','message']) data[key] = data[key].trim();
    if (!data.sender || !data.message) {
      report('error', 'Please enter your name and message.');
      return;
    }
    requestId ??= crypto.randomUUID();
    submit.disabled = true;
    fields.forEach(el => el.readOnly = true);
    submit.textContent = 'Sending…';
    report('', 'Saving your message…');
    const slow = setTimeout(() => report('', 'The server is waking up. This can take about a minute.'), 4500);
    try {
      const code = await post(JSON.stringify({...data, id: requestId}));
      if (code === 429) {
        report('error','Too many messages. Please wait 15 minutes or contact me by email.');
      } else if ([400,413].includes(code)) {
        report('error','Please check your name, email and message before trying again.');
      } else if (code === 200) {
        form.reset();
        requestId = null;
        report('success','Thanks! I’ve received your message.');
      } else throw Error();
    } catch {
      report('error','I couldn’t confirm delivery. Retry here or email me directly.');
    } finally {
      clearTimeout(slow);
      fields.forEach(el => el.readOnly = false);
      submit.disabled = false;
      submit.textContent = 'Send message';
    }
  });
})();
