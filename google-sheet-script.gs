// Lipește tot acest cod în Google Sheets → Extensii → Apps Script.
// Schimbă doar parola de mai jos, apoi pune ACEEAȘI parolă în Vercel, la SHEET_TOKEN.
const TOKEN = 'SCHIMBA-AICI-CU-O-PAROLA-LUNGA';
const SHEET_NAME = 'Înscrieri';
const HEADERS = ['Data', 'Prenume', 'Email', 'WhatsApp', 'Instagram', 'Acord noutăți pe email',
                 'Sursa (utm_source)', 'Mediu (utm_medium)', 'Campanie (utm_campaign)', 'Reclamă (utm_content)',
                 'Venit de pe', 'Email cu ghidul'];

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.token !== TOKEN) return reply({ ok: false, error: 'token' });
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
    if (sh.getLastRow() === 0) { sh.appendRow(HEADERS); sh.setFrozenRows(1); sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold'); }
    // apostroful păstrează textul exact (ex. +40…) și oprește formulele introduse în formular
    const t = (v) => "'" + String(v == null ? '' : v).slice(0, 300);
    sh.appendRow([
      new Date(), t(d.firstName), t(d.email), t(d.phone), t(d.instagram ? '@' + d.instagram : ''),
      d.marketingConsent ? 'DA' : 'nu', t(d.utm_source), t(d.utm_medium), t(d.utm_campaign), t(d.utm_content),
      t(d.referrer), t(d.emailStatus),
    ]);
    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

// Deschide linkul /exec în browser: dacă vezi „ok”, scriptul e publicat corect.
function doGet() {
  return reply({ ok: true, mesaj: 'Scriptul funcționează. Înscrierile vin prin formular.' });
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
