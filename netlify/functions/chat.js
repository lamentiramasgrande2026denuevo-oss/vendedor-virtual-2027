/**
 * Netlify Function: /.netlify/functions/chat
 * Proxy seguro hacia Google Gemini para Julio (alias JR) • JOTA ERRE.
 *
 * Variables de entorno en Netlify:
 * - GEMINI_API_KEY (obligatoria): tu clave de Google AI Studio.
 * - GEMINI_MODEL (opcional): por defecto "gemini-2.5-flash".
 */

'use strict';

const DEFAULT_MODEL = 'gemini-2.5-flash';
const MODEL_NAME_RE = /^[a-zA-Z0-9._-]+$/;
const MAX_HISTORY_ITEMS = 24;
const MAX_TEXT_LENGTH = 4000;
const MAX_SYSTEM_LENGTH = 12000;
const MAX_BODY_BYTES = 128 * 1024;

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store'
};

function respond(statusCode, payload, extraHeaders = {}) {
  return {
    statusCode,
    headers: { ...JSON_HEADERS, ...extraHeaders },
    body: JSON.stringify(payload)
  };
}

function sanitizeContents(rawContents) {
  if (!Array.isArray(rawContents)) return [];

  return rawContents
    .slice(-MAX_HISTORY_ITEMS)
    .map((item) => {
      if (!item || (item.role !== 'user' && item.role !== 'model')) return null;
      const parts = Array.isArray(item.parts)
        ? item.parts
            .filter((part) => part && typeof part.text === 'string' && part.text.trim().length > 0)
            .map((part) => ({ text: part.text.trim().slice(0, MAX_TEXT_LENGTH) }))
        : [];

      if (parts.length === 0) return null;
      return { role: item.role, parts };
    })
    .filter(Boolean);
}

exports.handler = async function handler(event) {
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: { Allow: 'POST, OPTIONS' },
      body: ''
    };
  }

  if (event.httpMethod !== 'POST') {
    return respond(405, { error: 'Método no permitido. Usá POST.' }, { Allow: 'POST, OPTIONS' });
  }

  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return respond(503, { error: 'Falta configurar GEMINI_API_KEY en Netlify.' });
  }

  const rawModel = String(process.env.GEMINI_MODEL || DEFAULT_MODEL).trim();
  const model = MODEL_NAME_RE.test(rawModel) ? rawModel : DEFAULT_MODEL;

  const rawBody = event.isBase64Encoded
    ? Buffer.from(event.body || '', 'base64').toString('utf8')
    : String(event.body || '');

  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    return respond(413, { error: 'La solicitud es demasiado grande.' });
  }

  let parsed;
  try {
    parsed = JSON.parse(rawBody || '{}');
  } catch {
    return respond(400, { error: 'Cuerpo JSON inválido.' });
  }

  const contents = sanitizeContents(parsed.contents);
  if (contents.length === 0) {
    return respond(400, { error: 'Falta el mensaje para responder.' });
  }

  const systemInstruction = typeof parsed.systemInstruction === 'string'
    ? parsed.systemInstruction.trim().slice(0, MAX_SYSTEM_LENGTH)
    : '';

  const payload = {
    contents,
    generationConfig: {
      temperature: 0.65,
      maxOutputTokens: 1024
    }
  };

  if (systemInstruction) {
    payload.system_instruction = {
      parts: [{ text: systemInstruction }]
    };
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  let upstream;
  try {
    upstream = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(payload)
    });
  } catch {
    return respond(502, { error: 'No se pudo conectar con Google Gemini.' });
  }

  if (!upstream.ok) {
    console.error(`Gemini API returned HTTP ${upstream.status}`);
    if (upstream.status === 429) {
      return respond(429, { error: 'Se alcanzó temporalmente el límite de consultas.' });
    }
    if (upstream.status === 400 || upstream.status === 401 || upstream.status === 403) {
      return respond(502, { error: 'La variable GEMINI_API_KEY en Netlify no es válida o no tiene permisos.' });
    }
    return respond(502, { error: 'Error al consultar el servicio de IA.' });
  }

  let data;
  try {
    data = await upstream.json();
  } catch {
    return respond(502, { error: 'Respuesta inválida del servicio de IA.' });
  }

  const parts = data?.candidates?.[0]?.content?.parts;
  const reply = Array.isArray(parts)
    ? parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('').trim()
    : '';

  if (!reply) {
    return respond(502, { error: 'No se recibió texto de respuesta del modelo.' });
  }

  return respond(200, { reply });
};
