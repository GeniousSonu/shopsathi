// Transactional email over HTTP. Brevo works with a single verified sender address (no domain);
// Resend needs a verified domain. Configure via Edge Function secrets:
// EMAIL_PROVIDER=brevo|resend, EMAIL_API_KEY, EMAIL_FROM, EMAIL_FROM_NAME (optional).

const BRAND = 'Tillivo';

export type EmailLang = 'en' | 'hi' | 'bn' | 'or';
export type CodePurpose = 'verify_email' | 'reset_password';

export class EmailNotConfiguredError extends Error {}

export function isEmailConfigured(): boolean {
  return Boolean(Deno.env.get('EMAIL_API_KEY') && Deno.env.get('EMAIL_FROM'));
}

export function normalizeEmail(input: unknown): string {
  return String(input ?? '')
    .normalize('NFKC')
    .trim()
    .toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function toLang(input: unknown): EmailLang {
  return ['en', 'hi', 'bn', 'or'].includes(String(input)) ? (input as EmailLang) : 'en';
}

// AI-drafted hi/bn/or copy: needs native review (see docs/decisions.md).
const COPY: Record<
  EmailLang,
  {
    verifySubject: string;
    resetSubject: string;
    verifyIntro: string;
    resetIntro: string;
    expiry: string;
    ignore: string;
    alertSubject: string;
    alertBody: string;
    alertAction: string;
  }
> = {
  en: {
    verifySubject: '{code} is your {brand} verification code',
    resetSubject: '{code} is your {brand} password reset code',
    verifyIntro: 'Use this code to verify your email address:',
    resetIntro: 'Use this code to reset your password:',
    expiry: 'The code expires in 10 minutes. Never share it with anyone.',
    ignore: "If you didn't ask for this, you can safely ignore this email.",
    alertSubject: 'New sign-in to your {brand} account',
    alertBody: 'Your account was just used to sign in on {device} at {time}.',
    alertAction:
      "If this wasn't you, change your password now and sign out the device from Account → Devices.",
  },
  hi: {
    verifySubject: '{code} आपका {brand} सत्यापन कोड है',
    resetSubject: '{code} आपका {brand} पासवर्ड रीसेट कोड है',
    verifyIntro: 'अपना ईमेल सत्यापित करने के लिए यह कोड डालें:',
    resetIntro: 'अपना पासवर्ड बदलने के लिए यह कोड डालें:',
    expiry: 'यह कोड 10 मिनट में समाप्त हो जाएगा। इसे किसी के साथ साझा न करें।',
    ignore: 'अगर आपने यह नहीं माँगा, तो इस ईमेल को अनदेखा करें।',
    alertSubject: 'आपके {brand} खाते में नया लॉगिन',
    alertBody: 'आपके खाते से अभी {device} पर {time} को लॉगिन हुआ।',
    alertAction: 'अगर यह आप नहीं थे, तो तुरंत पासवर्ड बदलें और खाता → डिवाइस से उस डिवाइस को साइन आउट करें।',
  },
  bn: {
    verifySubject: '{code} আপনার {brand} যাচাইকরণ কোড',
    resetSubject: '{code} আপনার {brand} পাসওয়ার্ড রিসেট কোড',
    verifyIntro: 'আপনার ইমেল যাচাই করতে এই কোডটি দিন:',
    resetIntro: 'পাসওয়ার্ড রিসেট করতে এই কোডটি দিন:',
    expiry: 'কোডটি ১০ মিনিটে মেয়াদ শেষ হবে। কারও সঙ্গে শেয়ার করবেন না।',
    ignore: 'আপনি এটি না চাইলে এই ইমেলটি উপেক্ষা করুন।',
    alertSubject: 'আপনার {brand} অ্যাকাউন্টে নতুন লগইন',
    alertBody: 'আপনার অ্যাকাউন্টে এইমাত্র {device}-এ {time}-এ লগইন হয়েছে।',
    alertAction:
      'এটি আপনি না হলে এখনই পাসওয়ার্ড বদলান এবং অ্যাকাউন্ট → ডিভাইস থেকে ডিভাইসটি সাইন আউট করুন।',
  },
  or: {
    verifySubject: '{code} ଆପଣଙ୍କ {brand} ଯାଞ୍ଚ କୋଡ୍',
    resetSubject: '{code} ଆପଣଙ୍କ {brand} ପାସୱାର୍ଡ ରିସେଟ୍ କୋଡ୍',
    verifyIntro: 'ଆପଣଙ୍କ ଇମେଲ୍ ଯାଞ୍ଚ କରିବାକୁ ଏହି କୋଡ୍ ଦିଅନ୍ତୁ:',
    resetIntro: 'ପାସୱାର୍ଡ ରିସେଟ୍ କରିବାକୁ ଏହି କୋଡ୍ ଦିଅନ୍ତୁ:',
    expiry: 'କୋଡ୍ 10 ମିନିଟରେ ସମାପ୍ତ ହେବ। କାହା ସହିତ ସେୟାର କରନ୍ତୁ ନାହିଁ।',
    ignore: 'ଯଦି ଆପଣ ଏହା ମାଗି ନାହାଁନ୍ତି, ଏହି ଇମେଲ୍ ଅଣଦେଖା କରନ୍ତୁ।',
    alertSubject: 'ଆପଣଙ୍କ {brand} ଆକାଉଣ୍ଟରେ ନୂଆ ଲଗଇନ୍',
    alertBody: 'ଆପଣଙ୍କ ଆକାଉଣ୍ଟରେ ବର୍ତ୍ତମାନ {device} ରେ {time} ସମୟରେ ଲଗଇନ୍ ହେଲା।',
    alertAction: 'ଯଦି ଏହା ଆପଣ ନୁହଁନ୍ତି, ଏବେ ପାସୱାର୍ଡ ବଦଳାନ୍ତୁ ଏବଂ ଆକାଉଣ୍ଟ → ଡିଭାଇସ୍ ରୁ ଡିଭାଇସ୍ ସାଇନ୍ ଆଉଟ୍ କରନ୍ତୁ।',
  },
};

function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function layout(bodyHtml: string): string {
  return `<!doctype html><html><body style="margin:0;background:#f7f7f9;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#111318">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:480px;background:#ffffff;border:1px solid #e4e6ec;border-radius:10px">
<tr><td style="padding:24px 24px 0"><span style="display:inline-block;background:#702bc5;color:#fff;font-weight:700;border-radius:8px;padding:6px 10px">${BRAND}</span></td></tr>
<tr><td style="padding:16px 24px 24px;font-size:15px;line-height:23px">${bodyHtml}</td></tr>
</table></td></tr></table></body></html>`;
}

export function renderCodeEmail(lang: EmailLang, purpose: CodePurpose, code: string) {
  const c = COPY[lang];
  const vars = { brand: BRAND, code };
  const subject = fill(purpose === 'verify_email' ? c.verifySubject : c.resetSubject, vars);
  const intro = purpose === 'verify_email' ? c.verifyIntro : c.resetIntro;
  const html = layout(`<p style="margin:0 0 12px">${escapeHtml(intro)}</p>
<p style="margin:0 0 16px;font-size:32px;line-height:40px;font-weight:700;letter-spacing:8px;font-family:ui-monospace,Menlo,monospace">${code}</p>
<p style="margin:0 0 8px;color:#525866">${escapeHtml(c.expiry)}</p>
<p style="margin:0;color:#6e7585;font-size:13px">${escapeHtml(c.ignore)}</p>`);
  const text = `${intro}\n\n${code}\n\n${c.expiry}\n${c.ignore}`;
  return { subject, html, text };
}

export function renderNewDeviceEmail(lang: EmailLang, device: string, time: string) {
  const c = COPY[lang];
  const vars = { brand: BRAND, device, time };
  const subject = fill(c.alertSubject, vars);
  const body = fill(c.alertBody, vars);
  const html = layout(`<p style="margin:0 0 12px">${escapeHtml(body)}</p>
<p style="margin:0;color:#525866">${escapeHtml(c.alertAction)}</p>`);
  return { subject, html, text: `${body}\n\n${c.alertAction}` };
}

export async function sendEmail(msg: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<void> {
  const apiKey = Deno.env.get('EMAIL_API_KEY');
  const from = Deno.env.get('EMAIL_FROM');
  if (!apiKey || !from) throw new EmailNotConfiguredError('email_not_configured');
  const fromName = Deno.env.get('EMAIL_FROM_NAME') || BRAND;
  const provider = (Deno.env.get('EMAIL_PROVIDER') || 'brevo').toLowerCase();

  const res =
    provider === 'resend'
      ? await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: `${fromName} <${from}>`,
            to: [msg.to],
            subject: msg.subject,
            html: msg.html,
            text: msg.text,
          }),
        })
      : await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: { 'api-key': apiKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sender: { name: fromName, email: from },
            to: [{ email: msg.to }],
            subject: msg.subject,
            htmlContent: msg.html,
            textContent: msg.text,
          }),
        });

  if (!res.ok) {
    // Never log the recipient or body; status is enough to debug provider issues.
    throw new Error(`email_send_failed:${res.status}`);
  }
}
