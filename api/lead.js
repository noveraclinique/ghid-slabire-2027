// Formularul de pe pagină trimite aici datele. Funcția:
// 1) verifică datele,
// 2) trimite clientei emailul cu ghidul atașat (prin Resend),
// 3) îți trimite ție un email cu înscrierea.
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
  try {
    if (!PDF_B64) PDF_B64 = fs.readFileSync(path.join(ROOT, PDF_FILE)).toString('base64');
    if (!TEMPLATE) TEMPLATE = fs.readFileSync(path.join(__dirname, 'email-ghid.html'), 'utf8');
    const html = TEMPLATE.replaceAll('{{PRENUME}}', esc(lead.firstName || 'dragă')).replaceAll('{{PDF_URL}}', esc(pdfUrl));
    const from = senderFrom(process.env.EMAIL_FROM);

    // 1) emailul cu ghidul, cu PDF-ul atașat
    await resend({
      from, to: [lead.email],
      reply_to: process.env.EMAIL_REPLY_TO || undefined,
      subject: 'Ghidul tău gratuit de slăbire pentru 2027 este aici!',
      html,
      attachments: [{ filename: PDF_FILE, content: PDF_B64 }],
    });

    // 2) înscrierea, trimisă către tine
    if (process.env.LEAD_NOTIFY_EMAIL) {
      const when = new Date().toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest' });
      const rows = [
        ['Prenume', lead.firstName], ['Email', lead.email], ['WhatsApp', lead.phone],
        ['Instagram', '@' + lead.instagram], ['Acord noutăți pe email', lead.marketingConsent ? 'DA' : 'nu'],
        ['Sursa', [lead.utm_source, lead.utm_medium, lead.utm_campaign, lead.utm_content].filter(Boolean).join(' / ') || 'directă'],
        ['Data', when],
      ];
      await resend({
        from, to: process.env.LEAD_NOTIFY_EMAIL.split(',').map((s) => s.trim()).filter(Boolean),
        reply_to: lead.email,
        subject: `Înscriere nouă la ghid: ${lead.firstName || lead.email}`,
        html: `<table style="font-family:Arial,sans-serif;font-size:15px;border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="padding:6px 14px 6px 0;color:#666">${k}</td><td style="padding:6px 0"><b>${esc(v)}</b></td></tr>`).join('')}</table>`,
        text: rows.map(([k, v]) => `${k}: ${v}`).join('\n'),
      });
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('lead error', e.message);
    return res.status(500).json({ error: 'send' });
  }
};
