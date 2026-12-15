const ALLOWED_MODELS = new Set(['gemma-4-31b-it', 'gemma-4-26b-a4b-it']);
const DEFAULT_MODEL = 'gemma-4-31b-it';
const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB (covers exam context + optional compressed photo)
const MAX_CONTENT_TURNS = 50;
const MAX_OUTPUT_TOKENS = 2048;

function parseAllowedOrigins(env) {
  const raw =
    typeof env.ALLOWED_ORIGINS === 'string' && env.ALLOWED_ORIGINS.trim()
      ? env.ALLOWED_ORIGINS
      : 'https://tvdbleek.github.io,http://localhost:3000,http://127.0.0.1:3000';
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

function buildCorsHeaders(origin, allowedOrigins) {
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (origin && allowedOrigins.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function jsonResponse(body, status, corsHeaders) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders,
    },
  });
}

function redactSecret(text, secret) {
  if (!secret || typeof text !== 'string') return text;
  let out = text.split(secret).join('[REDACTED]');
  const encoded = encodeURIComponent(secret);
  if (encoded && encoded !== secret) {
    out = out.split(encoded).join('[REDACTED]');
  }
  return out;
}

async function checkRateLimit(request, env, ctx) {
  const limitPerMin = Math.max(
    1,
    Number.parseInt(String(env.RATE_LIMIT_PER_MINUTE ?? '20'), 10) || 20
  );
  const ip =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown';
  const minuteBucket = Math.floor(Date.now() / 60000);
  const cacheKeyUrl = `https://rate-limit.internal/gemma4/${encodeURIComponent(ip)}/${minuteBucket}`;
  const cacheKey = new Request(cacheKeyUrl);
  const cache = caches.default;

  let count = 0;
  try {
    const cached = await cache.match(cacheKey);
    if (cached) {
      count = Number.parseInt(await cached.text(), 10) || 0;
    }
  } catch {
    // Ignore cache read failures
  }

  if (count >= limitPerMin) {
    return { allowed: false, limit: limitPerMin, remaining: 0 };
  }

  const nextCount = count + 1;
  ctx.waitUntil(
    cache.put(
      cacheKey,
      new Response(String(nextCount), {
        headers: { 'Cache-Control': 'public, max-age=65' },
      })
    )
  );

  return {
    allowed: true,
    limit: limitPerMin,
    remaining: Math.max(0, limitPerMin - nextCount),
  };
}

export default {
  async fetch(request, env, ctx) {
    const startTime = Date.now();
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const allowedOrigins = parseAllowedOrigins(env);
    const corsHeaders = buildCorsHeaders(origin, allowedOrigins);

    if (request.method === 'OPTIONS') {
      if (origin && !allowedOrigins.has(origin)) {
        return jsonResponse(
          { error: { message: 'Origin niet toegestaan.' } },
          403,
          corsHeaders
        );
      }
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      return jsonResponse(
        {
          ok: true,
          service: 'gemma4-proxy',
          configured:
            typeof env.GEMINI_API_KEY === 'string' &&
            env.GEMINI_API_KEY.trim().length > 0,
          allowedModels: Array.from(ALLOWED_MODELS),
        },
        200,
        corsHeaders
      );
    }

    if (request.method !== 'POST' || (url.pathname !== '/chat' && url.pathname !== '/')) {
      return jsonResponse(
        { error: { message: 'Route niet gevonden. Gebruik POST /chat.' } },
        404,
        corsHeaders
      );
    }

    if (!origin || !allowedOrigins.has(origin)) {
      console.log(
        JSON.stringify({ event: 'cors_rejected', origin: origin || 'missing', status: 403 })
      );
      return jsonResponse(
        { error: { message: 'Deze website heeft geen toegang tot deze AI-proxy.' } },
        403,
        corsHeaders
      );
    }

    const apiKey =
      typeof env.GEMINI_API_KEY === 'string' ? env.GEMINI_API_KEY.trim() : '';
    if (!apiKey) {
      return jsonResponse(
        {
          error: {
            message:
              'De gedeelde Gemma 4 API-sleutel (GEMINI_API_KEY) is nog niet ingesteld op de Cloudflare Worker.',
          },
        },
        503,
        corsHeaders
      );
    }

    const rate = await checkRateLimit(request, env, ctx);
    if (!rate.allowed) {
      console.log(JSON.stringify({ event: 'rate_limited', status: 429 }));
      return jsonResponse(
        {
          error: {
            message:
              'Je hebt even de limiet van de gedeelde Gemma 4-server bereikt. Wacht een minuutje of schakel over naar Browser AI (WebLLM).',
          },
        },
        429,
        corsHeaders
      );
    }

    const contentLength = Number.parseInt(
      request.headers.get('Content-Length') || '0',
      10
    );
    if (contentLength > MAX_BODY_BYTES) {
      return jsonResponse(
        { error: { message: 'Verzoek is te groot (max 2 MB).' } },
        413,
        corsHeaders
      );
    }

    let bodyText;
    try {
      bodyText = await request.text();
    } catch {
      return jsonResponse(
        { error: { message: 'Kon de aanvraag niet lezen.' } },
        400,
        corsHeaders
      );
    }

    if (bodyText.length > MAX_BODY_BYTES) {
      return jsonResponse(
        { error: { message: 'Verzoek is te groot (max 2 MB).' } },
        413,
        corsHeaders
      );
    }

    let body;
    try {
      body = JSON.parse(bodyText);
    } catch {
      return jsonResponse(
        { error: { message: 'Ongeldige JSON in aanvraag.' } },
        400,
        corsHeaders
      );
    }

    const requestedModel =
      typeof body?.model === 'string' && body.model.trim()
        ? body.model.trim()
        : DEFAULT_MODEL;
    if (!ALLOWED_MODELS.has(requestedModel)) {
      return jsonResponse(
        {
          error: {
            message: `Model '${requestedModel}' is niet toegestaan. Alleen Gemma 4 (${Array.from(ALLOWED_MODELS).join(', ')}) wordt ondersteund.`,
          },
        },
        400,
        corsHeaders
      );
    }

    const contents = Array.isArray(body?.contents) ? body.contents : null;
    if (!contents || contents.length === 0 || contents.length > MAX_CONTENT_TURNS) {
      return jsonResponse(
        { error: { message: 'Ontbrekende, lege of te lange messages/contents.' } },
        400,
        corsHeaders
      );
    }

    const temperature =
      typeof body?.generationConfig?.temperature === 'number' &&
      Number.isFinite(body.generationConfig.temperature)
        ? Math.min(1.5, Math.max(0, body.generationConfig.temperature))
        : 0.4;

    const upstreamUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      requestedModel
    )}:generateContent`;

    let upstreamRes;
    try {
      upstreamRes = await fetch(upstreamUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents,
          generationConfig: {
            temperature,
            maxOutputTokens: MAX_OUTPUT_TOKENS,
          },
        }),
      });
    } catch {
      console.log(
        JSON.stringify({
          event: 'upstream_network_error',
          model: requestedModel,
          durationMs: Date.now() - startTime,
        })
      );
      return jsonResponse(
        {
          error: {
            message: 'Kan Google Gemma 4 API tijdelijk niet bereiken.',
          },
        },
        502,
        corsHeaders
      );
    }

    const upstreamText = await upstreamRes.text();
    const safeUpstreamText = redactSecret(upstreamText, apiKey);

    console.log(
      JSON.stringify({
        event: 'proxy_complete',
        model: requestedModel,
        status: upstreamRes.status,
        durationMs: Date.now() - startTime,
      })
    );

    return new Response(safeUpstreamText, {
      status: upstreamRes.status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-RateLimit-Limit': String(rate.limit),
        'X-RateLimit-Remaining': String(rate.remaining),
        ...corsHeaders,
      },
    });
  },
};
