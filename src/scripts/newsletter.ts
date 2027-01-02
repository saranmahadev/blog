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

// Registered once: module scripts are not re-run when the page router swaps the body. It listens in the capture phase,
// ahead of the router, so a link that opens the modal (the header button) is not also followed as a navigation.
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
  if (target.closest('[data-issues-open]')) {
    setSheet(true);
  } else if (target.closest('[data-issues-close]')) {
    setSheet(false);
  } else if (target.closest('[data-newsletter-open]')) {
    // On the newsletter page the form is right there on wide screens: take the reader to it instead of stacking a modal.
    const inline = document.querySelector<HTMLInputElement>('.nl-masthead input[type="email"]');
    if (inline && inline.offsetParent !== null) {
      event.preventDefault();
      inline.scrollIntoView({ block: 'center', behavior: 'smooth' });
      inline.focus({ preventScroll: true });
    } else if (inline || !location.pathname.startsWith('/newsletter/')) {
      // A phone (the form is folded away) or any other page: the modal. The confirm and unsubscribe pages just navigate.
      event.preventDefault();
      openModal();
    }
  } else if (target.closest('[data-newsletter-close]') || target === modal()) {
    closeModal();
  }
}, true);

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && document.querySelector('[data-nl].is-sheet-open')) setSheet(false);
});

// ---- Issue list: sort, date filter, and the phone's issue sheet ------------------------------------------------

/** On a phone the issue list is a sheet that slides up from the bottom bar. */
function setSheet(open: boolean) {
  const wrap = document.querySelector<HTMLElement>('[data-nl]');
  if (!wrap) return;
  wrap.classList.toggle('is-sheet-open', open);
  wrap.querySelector<HTMLElement>('.nl-backdrop')!.hidden = !open;
  const opener = wrap.querySelector<HTMLElement>('[data-issues-open]');
  opener?.setAttribute('aria-expanded', String(open));
  if (open) wrap.querySelector<HTMLElement>('.nl-list a')?.focus();
  else opener?.focus();
}

interface View {
  sort: 'desc' | 'asc';
  from: string;
  to: string;
}
const VIEW_KEY = 'newsletter:issues-view';
const DEFAULT_VIEW: View = { sort: 'desc', from: '', to: '' };

const loadView = (): View => {
  try {
    return { ...DEFAULT_VIEW, ...JSON.parse(sessionStorage.getItem(VIEW_KEY) ?? '{}') };
  } catch {
    return { ...DEFAULT_VIEW };
  }
};

const setupIssueList = () => {
  const nav = document.querySelector<HTMLElement>('.nl-list');
  const list = nav?.querySelector('ol');
  if (!nav || !list) return;

  const toggle = nav.querySelector<HTMLButtonElement>('[data-filter-toggle]')!;
  const panel = nav.querySelector<HTMLElement>('.nl-filter-panel')!;
  const count = nav.querySelector<HTMLElement>('[data-count]')!;
  const result = nav.querySelector<HTMLElement>('[data-result]')!;
  const none = nav.querySelector<HTMLElement>('[data-none]')!;
  const from = panel.querySelector<HTMLInputElement>('input[name="from"]')!;
  const to = panel.querySelector<HTMLInputElement>('input[name="to"]')!;
  const sorts = [...panel.querySelectorAll<HTMLInputElement>('input[name="nl-sort"]')];
  const items = [...list.children] as HTMLElement[];
  const view = loadView();

  const apply = () => {
    const direction = view.sort === 'asc' ? 1 : -1;
    const ordered = [...items].sort(
      (a, b) => direction * (a.dataset.date!.localeCompare(b.dataset.date!) || Number(a.dataset.issue) - Number(b.dataset.issue)),
    );
    let shown = 0;
    for (const item of ordered) {
      list.append(item);
      const day = item.dataset.date!;
      item.hidden = (!!view.from && day < view.from) || (!!view.to && day > view.to);
      if (!item.hidden) shown++;
    }
    const filtered = shown !== items.length;
    count.textContent = filtered ? `${shown} of ${items.length}` : String(items.length);
    result.textContent = filtered ? `Showing ${shown} of ${items.length}` : '';
    none.hidden = shown > 0 || items.length === 0;
    toggle.dataset.active = String(filtered || view.sort !== 'desc');
    try {
      sessionStorage.setItem(VIEW_KEY, JSON.stringify(view));
    } catch {
      // Not remembered across pages: the list simply opens in its default order.
    }
  };

  from.value = view.from;
  to.value = view.to;
  for (const radio of sorts) radio.checked = radio.value === view.sort;

  panel.addEventListener('change', () => {
    view.sort = sorts.find((radio) => radio.checked)?.value === 'asc' ? 'asc' : 'desc';
    view.from = from.value;
    view.to = to.value;
    apply();
  });
  panel.querySelector('[data-filter-reset]')!.addEventListener('click', () => {
    Object.assign(view, DEFAULT_VIEW);
    from.value = to.value = '';
    for (const radio of sorts) radio.checked = radio.value === 'desc';
    apply();
  });
  toggle.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute('aria-expanded', String(!panel.hidden));
  });
  // Coming back with a filter already set: show the panel so it is clear why some issues are missing.
  if (view.sort !== 'desc' || view.from || view.to) {
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
  }
  apply();
};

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

  setupIssueList();
  schedulePrompt();
};

document.addEventListener('astro:page-load', setup);
