import { SENDER } from './config.js';

interface Message {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/** Sends one transactional email through Brevo's API. Throws if Brevo does not accept it. */
export async function sendEmail(apiKey: string, message: Message): Promise<void> {
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: SENDER,
      replyTo: { email: SENDER.email, name: SENDER.name },
      to: [{ email: message.to }],
      subject: message.subject,
      htmlContent: message.html,
      textContent: message.text,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Brevo rejected the email (${response.status})`);
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]!);

/** The double opt-in email. Plain and short: one sentence and one link. */
export function confirmationEmail(link: string): Omit<Message, 'to'> {
  const url = escapeHtml(link);
  return {
    subject: 'Confirm your subscription to the Drafted newsletter',
    text: [
      'Hi,',
      '',
      'Confirm that you want the Drafted newsletter by email:',
      link,
      '',
      'The link works for 3 days. If you did not ask for this, ignore this email and nothing will be sent.',
      '',
      'Saran Mahadev',
    ].join('\n'),
    html: `<!doctype html><html><body style="margin:0;padding:24px;background:#f5efe5;font-family:Georgia,serif;color:#2b211b">
<div style="max-width:520px;margin:0 auto;font-size:17px;line-height:1.6">
<p>Hi,</p>
<p>Confirm that you want the Drafted newsletter by email:</p>
<p><a href="${url}" style="display:inline-block;padding:12px 20px;background:#2b211b;color:#f5efe5;text-decoration:none;border-radius:6px">Confirm subscription</a></p>
<p style="font-size:14px;color:#6b5d52">The link works for 3 days. If you did not ask for this, ignore this email and nothing will be sent.</p>
<p>Saran Mahadev</p>
</div></body></html>`,
  };
}
