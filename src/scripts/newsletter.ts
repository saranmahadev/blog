// Newsletter forms and the sign-up modal. Without JavaScript the forms still post to /api/subscribe and land
// on a result page; the confirm and unsubscribe pages need the token copied in from the link.

const MESSAGES: Record<string, string> = {
  invalid: 'That does not look like a valid email address.',
  busy: 'Too many attempts from this network. Try again in an hour.',
  send: 'The confirmation email could not be sent. Try again in a moment.',
  send_failed: 'The confirmation email could not be sent. Try again in a moment.',
  expired: 'This link is invalid or has expired. Subscribe again to get a new one.',
};

// Browser storage can be missing or throw (private windows), so every access is guarded.
const SUBSCRIBED = 'newsletter:subscribed';
const PROMPTED = 'newsletter:prompted';
const PROMPT_AGAIN_AFTER_MS = 14 * 24 * 60 * 60 * 1000;
const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not remembered: the reader may be asked again, which is harmless.
  }
};

const show = (form: ParentNode, text: string) => {
  const message = form.querySelector<HTMLElement>('[data-message]');
  if (!message) return;
  message.textContent = text;
  message.hidden = false;
};

// ---- Modal -------------------------------------------------------------------------------------------------

const modal = () => document.getElementById('newsletter-modal') as HTMLDialogElement | null;

const openModal = () => {
  const dialog = modal();
  if (!dialog || dialog.open || document.querySelector('dialog[open]')) return;
  dialog.showModal();
  write(PROMPTED, String(Date.now()));
  dialog.querySelector<HTMLInputElement>('input[type="email"]')?.focus();
};

const closeModal = () => modal()?.close();

// Registered once: module scripts are not re-run when the page router swaps the body.
document.addEventListener('click', async (event) => {
  const target = event.target as HTMLElement;
  const copy = target.closest<HTMLButtonElement>('[data-copy-link]');
  if (copy) {
    try {
      await navigator.clipboard.writeText(location.href);
      copy.textContent = 'Copied';
      window.setTimeout(() => (copy.textContent = 'Copy link'), 1600);
    } catch {
      copy.textContent = 'Press Ctrl+C to copy the address bar';
    }
    return;
  }
  if (target.closest('[data-newsletter-open]')) {
    // On the newsletter pages the form is already there: let the link navigate instead of stacking a modal on it.
    if (location.pathname.startsWith('/newsletter/')) return;
    event.preventDefault();
    openModal();
  } else if (target.closest('[data-newsletter-close]') || target === modal()) {
    closeModal();
  }
});

let stopPrompt: (() => void) | undefined;

/**
 * On a post, offer the modal once: after the reader is well into the article (or has stayed a while), never if they
 * have subscribed, and not again for two weeks after it has been shown.
 */
const schedulePrompt = () => {
  stopPrompt?.();
  stopPrompt = undefined;
  if (!document.querySelector('[data-newsletter-prompt]') || read(SUBSCRIBED)) return;
  if (Date.now() - Number(read(PROMPTED) ?? 0) < PROMPT_AGAIN_AFTER_MS) return;

  const article = document.querySelector<HTMLElement>('article .prose');
  const onScroll = () => {
    if (!article) return;
    const { top, height } = article.getBoundingClientRect();
    if (height > 0 && -top / height > 0.5) {
      stop();
      openModal();
    }
  };
  const timer = window.setTimeout(() => {
    stop();
    openModal();
  }, 60_000);
  const stop = () => {
    window.clearTimeout(timer);
    window.removeEventListener('scroll', onScroll);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  stopPrompt = stop;
};

// ---- Forms -------------------------------------------------------------------------------------------------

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
          write(SUBSCRIBED, '1');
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

  schedulePrompt();
};

document.addEventListener('astro:page-load', setup);
