// خادم رمز التحقق عبر واتساب (Node 18+) بدون أي مكتبات.
// التشغيل:
//   WHATSAPP_TOKEN=... WHATSAPP_PHONE_ID=... OTP_SECRET=سلسلة-عشوائية-طويلة node otp_server.mjs
// متغيرات اختيارية: WHATSAPP_TEMPLATE (rahhal_otp) ، WHATSAPP_TEMPLATE_LANG (ar) ، ALLOW_ORIGIN ، PORT.
// ملاحظات إنتاج: شغّله خلف HTTPS، وخزّن الرموز بـ Redis إذا شغّلت أكثر من نسخة،
// وخلف بروكسي استخدم X-Forwarded-For لعنوان العميل. لا تسجّل الرموز ولا الأرقام كاملة.
import http from 'node:http';
import crypto from 'node:crypto';

const PORT = process.env.PORT || 8788;
const TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_ID = process.env.WHATSAPP_PHONE_ID;
const TEMPLATE = process.env.WHATSAPP_TEMPLATE || 'rahhal_otp';
const LANG = process.env.WHATSAPP_TEMPLATE_LANG || 'ar';
const SECRET = process.env.OTP_SECRET || crypto.randomBytes(32).toString('hex');
const ORIGIN = process.env.ALLOW_ORIGIN || '';

const TTL = 5 * 60_000; // صلاحية الرمز
const RESEND_AFTER = 60_000; // أقل مدة بين رمزين لنفس الرقم
const MAX_ATTEMPTS = 5; // محاولات التحقق لكل رمز
const MAX_SENDS_PER_HOUR = 5; // لكل رقم
const MAX_REQS_PER_HOUR_IP = 40; // لكل عنوان

const store = new Map(); // phone -> { hash, exp, attempts, lastSent, sends: [] }
const ips = new Map(); // ip -> [timestamps]

const hourAgo = () => Date.now() - 3_600_000;
const mask = (p) => p.slice(0, 5) + '***' + p.slice(-2);

// أرقام الموبايل العراقية فقط: 07XXXXXXXXX → 9647XXXXXXXXX
function toE164(raw) {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.startsWith('00964')) d = d.slice(5);
  else if (d.startsWith('964')) d = d.slice(3);
  if (d.startsWith('0')) d = d.slice(1);
  return /^7\d{9}$/.test(d) ? '964' + d : null;
}

const hashOf = (phone, code) =>
  crypto.createHmac('sha256', SECRET).update(`${phone}:${code}`).digest();

function send(res, code, obj) {
  const h = { 'Content-Type': 'application/json' };
  if (ORIGIN) h['Access-Control-Allow-Origin'] = ORIGIN;
  res.writeHead(code, h);
  res.end(JSON.stringify(obj));
}

async function readJson(req) {
  let body = '';
  for await (const c of req) {
    body += c;
    if (body.length > 10_000) throw new Error('too large');
  }
  return JSON.parse(body || '{}');
}

async function sendWhatsApp(to, code) {
  const r = await fetch(`https://graph.facebook.com/v21.0/${PHONE_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name: TEMPLATE,
        language: { code: LANG },
        components: [
          { type: 'body', parameters: [{ type: 'text', text: code }] },
          // زر «نسخ الرمز» في قالب المصادقة
          { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
        ],
      },
    }),
  });
  return r.ok;
}

async function handleSend(req, res, ip) {
  const to = toE164((await readJson(req)).phone);
  if (!to) return send(res, 400, { error: 'phone' });

  const now = Date.now();
  const recent = (ips.get(ip) ?? []).filter((t) => t > hourAgo());
  if (recent.length >= MAX_REQS_PER_HOUR_IP) return send(res, 429, { error: 'limit' });
  recent.push(now);
  ips.set(ip, recent);

  const rec = store.get(to);
  if (rec) {
    rec.sends = rec.sends.filter((t) => t > hourAgo());
    if (rec.sends.length >= MAX_SENDS_PER_HOUR) return send(res, 429, { error: 'limit' });
    const wait = rec.lastSent + RESEND_AFTER - now;
    if (wait > 0 && now < rec.exp) {
      return send(res, 429, { error: 'rate', retryAfter: Math.ceil(wait / 1000) });
    }
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const next = {
    hash: hashOf(to, code),
    exp: now + TTL,
    attempts: 0,
    lastSent: now,
    sends: [...(rec?.sends ?? []), now],
  };
  const ok = await sendWhatsApp(to, code).catch(() => false);
  if (!ok) return send(res, 502, { error: 'whatsapp' });
  store.set(to, next);
  console.log('otp sent', mask(to));
  send(res, 200, { ok: true, retryAfter: RESEND_AFTER / 1000 });
}

async function handleVerify(req, res) {
  const { phone, code } = await readJson(req);
  const to = toE164(phone);
  if (!to || !/^\d{6}$/.test(String(code ?? ''))) return send(res, 400, { error: 'input' });

  const rec = store.get(to);
  if (!rec || Date.now() > rec.exp) {
    store.delete(to);
    return send(res, 410, { error: 'expired' });
  }
  if (rec.attempts >= MAX_ATTEMPTS) return send(res, 429, { error: 'locked' });
  rec.attempts++;

  const good = crypto.timingSafeEqual(rec.hash, hashOf(to, String(code)));
  if (!good) {
    return send(res, 400, { error: 'wrong', attemptsLeft: Math.max(0, MAX_ATTEMPTS - rec.attempts) });
  }
  store.delete(to); // الرمز يُستعمل مرة واحدة
  send(res, 200, { ok: true });
}

http
  .createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': ORIGIN,
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      return res.end();
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'method' });
    const ip = req.socket.remoteAddress ?? 'x';
    try {
      if (req.url === '/otp/send') return await handleSend(req, res, ip);
      if (req.url === '/otp/verify') return await handleVerify(req, res);
      send(res, 404, { error: 'not found' });
    } catch {
      send(res, 500, { error: 'failed' });
    }
  })
  .listen(PORT, () => console.log('otp server on', PORT));

// تنظيف دوري للذاكرة
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of store) if (now > v.exp + 3_600_000) store.delete(k);
  for (const [k, v] of ips) if (!v.some((t) => t > hourAgo())) ips.delete(k);
}, 600_000).unref();
