// خادم وسيط بسيط لقراءة الجواز (Node 18+). التشغيل:
//   ANTHROPIC_API_KEY=sk-... node passport_proxy.mjs
// ثم ضع عنوانه في kPassportScanUrl داخل lib/core/constants.dart.
// قبل النشر أضف: HTTPS، وتحقق من هوية المستخدم، وحدّاً لعدد الطلبات. ولا تسجّل الصور.
import http from 'node:http';

const KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
const PORT = process.env.PORT || 8787;
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const PROMPT =
  'This is a photo of a passport data page. Return ONLY a JSON object: ' +
  '{"firstName": string|null (given names), "lastName": string|null (surname), "number": string|null, "birthDate": "YYYY-MM-DD"|null, "expiryDate": "YYYY-MM-DD"|null}. ' +
  'Use null for anything not clearly readable. Do not guess. If it is not a passport, return all null.';

const send = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
};

http.createServer(async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });
  try {
    let body = '';
    for await (const c of req) {
      body += c;
      if (body.length > 10_000_000) return send(res, 413, { error: 'too large' });
    }
    const { image, mediaType } = JSON.parse(body);
    if (!image || !TYPES.has(mediaType)) return send(res, 400, { error: 'bad input' });

    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 300,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data: image } },
            { type: 'text', text: PROMPT },
          ],
        }],
      }),
    });
    if (!r.ok) return send(res, 502, { error: 'upstream' });
    const text = (await r.json()).content?.[0]?.text ?? '';
    const m = text.match(/\{[\s\S]*\}/);
    const j = m ? JSON.parse(m[0]) : {};
    send(res, 200, {
      firstName: j.firstName ?? null,
      lastName: j.lastName ?? null,
      number: j.number ?? null,
      birthDate: j.birthDate ?? null,
      expiryDate: j.expiryDate ?? null,
    });
  } catch {
    send(res, 500, { error: 'failed' });
  }
}).listen(PORT, () => console.log('passport proxy on', PORT));
