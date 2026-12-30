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
      const response = await fetch(window.PORTFOLIO_API + '/api/contact', {
        method: 'POST', credentials: 'omit', headers: {'Content-Type': 'application/json'},
        signal: AbortSignal.timeout(95000), body: JSON.stringify({...data, id: requestId})
      });
      if (response.status === 429) {
        report('error','Too many messages. Please wait 15 minutes or contact me by email.');
      } else if ([400,413].includes(response.status)) {
        report('error','Please check your name, email and message before trying again.');
      } else if (response.ok && (await response.json()).ok === true) {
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
