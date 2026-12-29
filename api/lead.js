// Formularul de pe pagină trimite aici datele. Funcția:
// 1) verifică datele,
// 2) trimite clientei emailul cu ghidul atașat (prin Resend),
// 3) salvează înscrierea într-un Google Sheet (prin Google Apps Script).
// Cheile secrete se pun DOAR în Vercel → Settings → Environment Variables, niciodată în cod.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PDF_FILE = 'Ghid-slabire-2027.pdf';
let PDF_B64 = null;     // citit o singură dată, apoi refolosit
let TEMPLATE = null;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const IG_RE = /^(?!.*\.\.)(?!\.)[A-Za-z0-9._]{1,30}$/;
const PHONE_RE = /^\+\d{8,15}$/;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (s, n) => String(s ?? '').trim().slice(0, n);

// Acceptă și valori lipite cu ghilimele sau ca link în Vercel: păstrează doar adresa.
function senderFrom(v) {
  const m = String(v ?? '').match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/);
  if (!m) throw new Error('EMAIL_FROM nu conține o adresă de email validă');
  const name = (process.env.EMAIL_FROM_NAME || 'Olivia Niță').replace(/[<>"\u0000-\u001F]/g, '').trim();
  return `${name} <${m[0]}>`;
}

async function resend(body) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`);
  return r.json();
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b || {};

  // capcană pentru roboți: câmpul ascuns „website” trebuie să fie gol
  if (b.website) return res.status(200).json({ ok: true });

  const lead = {
    firstName: clean(b.firstName, 40),
    email: clean(b.email, 120).toLowerCase(),
    phone: clean(b.phone, 20),
    instagram: clean(b.instagram, 30).replace(/^@/, ''),
    marketingConsent: b.marketingConsent === true,
    utm_source: clean(b.utm_source, 80), utm_medium: clean(b.utm_medium, 80),
    utm_campaign: clean(b.utm_campaign, 120), utm_content: clean(b.utm_content, 120),
    referrer: clean(b.referrer, 300),
  };
  if (!EMAIL_RE.test(lead.email) || !PHONE_RE.test(lead.phone) || !IG_RE.test(lead.instagram)) {
    return res.status(400).json({ error: 'invalid' });
  }

  const site = (process.env.SITE_URL || `https://${req.headers.host}`).replace(/\/$/, '');
  const pdfUrl = `${site}/${PDF_FILE}`;

  // 1) emailul cu ghidul, cu PDF-ul atașat
  let emailStatus = 'trimis';
  try {
    if (!PDF_B64) PDF_B64 = fs.readFileSync(path.join(ROOT, PDF_FILE)).toString('base64');
    if (!TEMPLATE) TEMPLATE = fs.readFileSync(path.join(__dirname, 'email-ghid.html'), 'utf8');
    const html = TEMPLATE.replaceAll('{{PRENUME}}', esc(lead.firstName || 'dragă')).replaceAll('{{PDF_URL}}', esc(pdfUrl));
    await resend({
      from: senderFrom(process.env.EMAIL_FROM), to: [lead.email],
      reply_to: process.env.EMAIL_REPLY_TO || undefined,
      subject: 'Ghidul tău gratuit de slăbire pentru 2027 este aici!',
      html,
      attachments: [{ filename: PDF_FILE, content: PDF_B64 }],
    });
  } catch (e) {
    emailStatus = 'EROARE la trimitere';
    console.error('email error', e.message);
  }

  // 2) înscrierea, salvată în Google Sheet
  let saved = false;
  if (!process.env.SHEET_WEBHOOK_URL || !process.env.SHEET_TOKEN) {
    console.error('sheet error: lipsește SHEET_WEBHOOK_URL sau SHEET_TOKEN în Vercel');
  } else {
    try {
      const r = await fetch(process.env.SHEET_WEBHOOK_URL.trim(), {
        method: 'POST', redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ token: process.env.SHEET_TOKEN.trim(), ...lead, emailStatus }),
      });
      const txt = await r.text();
      let j = {}; try { j = JSON.parse(txt); } catch {}
      saved = r.ok && j.ok === true;
      if (!saved) console.error('sheet error', r.status, j.error === 'token' ? 'parola SHEET_TOKEN nu e aceeași ca în script' : txt.slice(0, 300));
    } catch (e) {
      console.error('sheet error', e.message);
    }
  }

  if (emailStatus !== 'trimis') return res.status(500).json({ error: 'send' });
  return res.status(200).json({ ok: true, saved });
};
