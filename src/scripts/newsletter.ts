// Progressive enhancement for the newsletter forms. Without JavaScript the subscribe form still posts to
// /api/subscribe and lands on a result page; the confirm and unsubscribe forms need the token copied in.

const MESSAGES: Record<string, string> = {
  invalid: 'That does not look like a valid email address.',
  busy: 'Too many attempts from this network. Try again in an hour.',
  send: 'The confirmation email could not be sent. Try again in a moment.',
  send_failed: 'The confirmation email could not be sent. Try again in a moment.',
  expired: 'This link is invalid or has expired. Subscribe again to get a new one.',
};

const show = (form: ParentNode, text: string) => {
  const message = form.querySelector<HTMLElement>('[data-message]');
  if (!message) return;
  message.textContent = text;
  message.hidden = false;
};

const setup = () => {
  const params = new URLSearchParams(location.search);
  const error = params.get('error');

  // Error sent back from the server after a plain HTML form post.
  if (error) {
    const form = document.querySelector('[data-subscribe], [data-token]');
    // On the confirm and unsubscribe pages an error always means the emailed link, never the address.
    if (form) show(form, form.matches('[data-token]') ? MESSAGES.expired! : (MESSAGES[error] ?? MESSAGES.expired!));
  }

  // Confirm and unsubscribe pages: the emailed link carries the token in ?t=, the button posts it.
  for (const form of document.querySelectorAll<HTMLFormElement>('[data-token]')) {
    const token = params.get('t');
    const field = form.querySelector<HTMLInputElement>('input[name="t"]');
    const button = form.querySelector<HTMLButtonElement>('button');
    if (token && field) field.value = token;
    else {
      if (button) button.disabled = true;
      if (!error) show(form, MESSAGES.expired!);
    }
  }

  for (const form of document.querySelectorAll<HTMLFormElement>('[data-subscribe]')) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
      const message = form.querySelector<HTMLElement>('[data-message]');
      if (message) message.hidden = true;
      button.disabled = true;
      try {
        const response = await fetch(form.action, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify(Object.fromEntries(new FormData(form))),
        });
        const result = (await response.json()) as { ok: boolean; code: string };
        if (result.ok) {
          location.assign('/newsletter/check-email/');
          return;
        }
        show(form, MESSAGES[result.code] ?? 'Something went wrong. Try again in a moment.');
      } catch {
        show(form, 'Something went wrong. Check your connection and try again.');
      }
      button.disabled = false;
    });
  }
};

document.addEventListener('astro:page-load', setup);
