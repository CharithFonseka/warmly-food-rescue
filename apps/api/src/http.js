export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }
  });
}

export async function readJson(request, maxBytes = 32_000) {
  if (!(request.headers.get('content-type') ?? '').includes('application/json')) {
    throw new ApiError(415, 'JSON_REQUIRED', 'Content-Type must be application/json.');
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    throw new ApiError(413, 'BODY_TOO_LARGE', 'Request body is too large.');
  }
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw new ApiError(400, 'INVALID_JSON', 'A JSON object is required.');
  }
}

export function requiredString(value, name, max = 250) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new ApiError(400, 'INVALID_FIELD', `${name} is required and must be at most ${max} characters.`);
  }
  return value.trim();
}

export function positiveNumber(value, name, max = 100_000) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0 || number > max) {
    throw new ApiError(400, 'INVALID_FIELD', `${name} must be a positive number.`);
  }
  return number;
}

export function stringArray(value, name, maxItems = 20) {
  if (!Array.isArray(value) || value.length > maxItems ||
      value.some((item) => typeof item !== 'string' || item.length > 80)) {
    throw new ApiError(400, 'INVALID_FIELD', `${name} must be a list of short strings.`);
  }
  return [...new Set(value.map((item) => item.trim().toLowerCase()).filter(Boolean))];
}

export function isoDate(value, name) {
  if (typeof value !== 'string' || !Number.isFinite(new Date(value).getTime())) {
    throw new ApiError(400, 'INVALID_FIELD', `${name} must be an ISO date-time.`);
  }
  return new Date(value).toISOString();
}

export function assertOrigin(request, env) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return;
  const origin = request.headers.get('origin');
  const own = new URL(request.url).origin;
  if (origin && origin !== own && origin !== env.ALLOWED_ORIGIN) {
    throw new ApiError(403, 'ORIGIN_DENIED', 'Request origin is not allowed.');
  }
}

export function withCors(response, request, env) {
  const origin = request.headers.get('origin');
  if (origin && origin === env.ALLOWED_ORIGIN) {
    response.headers.set('access-control-allow-origin', origin);
    response.headers.set('access-control-allow-credentials', 'true');
    response.headers.set('vary', 'Origin');
  }
  response.headers.set('x-content-type-options', 'nosniff');
  return response;
}

export function allowPreflight(request, env) {
  const response = new Response(null, { status: 204 });
  response.headers.set('access-control-allow-methods', 'GET,POST,PATCH,PUT,OPTIONS');
  response.headers.set('access-control-allow-headers', 'Content-Type,X-Warmly-Bootstrap');
  return withCors(response, request, env);
}

export function errorResponse(error) {
  const status = Number(error?.status) || 500;
  const code = error?.code || 'INTERNAL_ERROR';
  const message = status >= 500 ? 'An unexpected server error occurred.' : error.message;
  return json({ error: { code, message, ...(error?.details ? { details: error.details } : {}) } }, status);
}
