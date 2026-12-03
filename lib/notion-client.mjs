export const NOTION_API_BASE = 'https://api.notion.com/v1';
export const NOTION_VERSION = '2022-06-28';

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_RETRIES = 4;
const DEFAULT_BASE_DELAY_MS = 400;
const DEFAULT_MAX_DELAY_MS = 15_000;
const MAX_RETRY_AFTER_MS = 60_000;

export class NotionApiError extends Error {
  constructor(
    message,
    { status = 0, code = 'notion_error', retryable = false, retryAfterMs = null, cause = null } = {}
  ) {
    super(message);
    this.name = 'NotionApiError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.retryAfterMs = retryAfterMs;
    if (cause) {
      this.cause = cause;
    }
  }
}

export function isRetryableStatus(status) {
  return status === 429 || status === 408 || (status >= 500 && status <= 599);
}

/**
 * Interpreta la cabecera HTTP Retry-After en segundos o fecha HTTP.
 */
export function parseRetryAfterMs(headerValue, nowMs = Date.now()) {
  if (headerValue === null || headerValue === undefined) {
    return null;
  }

  const raw = String(headerValue).trim();
  if (!raw) {
    return null;
  }

  const numericSeconds = Number(raw);
  if (Number.isFinite(numericSeconds) && numericSeconds >= 0) {
    return Math.min(MAX_RETRY_AFTER_MS, Math.ceil(numericSeconds * 1000));
  }

  const dateMs = Date.parse(raw);
  if (Number.isFinite(dateMs)) {
    return Math.min(MAX_RETRY_AFTER_MS, Math.max(0, dateMs - nowMs));
  }

  return null;
}

/**
 * Calcula el retraso antes del siguiente reintento respetando Retry-After y añadiendo jitter.
 */
export function computeBackoffMs(
  attempt,
  {
    baseDelayMs = DEFAULT_BASE_DELAY_MS,
    maxDelayMs = DEFAULT_MAX_DELAY_MS,
    retryAfterMs = null,
    random = Math.random,
  } = {}
) {
  const rand = Math.min(1, Math.max(0, Number(random()) || 0));

  if (typeof retryAfterMs === 'number' && Number.isFinite(retryAfterMs) && retryAfterMs > 0) {
    const jitter = Math.round(rand * 250);
    return Math.min(MAX_RETRY_AFTER_MS, retryAfterMs + jitter);
  }

  const exp = Math.min(maxDelayMs, baseDelayMs * 2 ** Math.max(0, attempt));
  // Equal jitter: entre 50 % y 100 % del backoff exponencial
  return Math.round(exp * (0.5 + 0.5 * rand));
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function redactSecret(text, secret) {
  if (!text || !secret) {
    return text;
  }
  return String(text).split(secret).join('[REDACTED]');
}

/**
 * Cliente REST oficial para la API de Notion (Notion-Version: 2022-06-28).
 * Incluye timeouts con AbortController y backoff exponencial con jitter ante HTTP 429/5xx.
 */
export class NotionClient {
  #apiKey;

  constructor({
    apiKey,
    baseUrl = NOTION_API_BASE,
    notionVersion = NOTION_VERSION,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxRetries = DEFAULT_MAX_RETRIES,
    baseDelayMs = DEFAULT_BASE_DELAY_MS,
    maxDelayMs = DEFAULT_MAX_DELAY_MS,
    fetchImpl = globalThis.fetch,
    sleepImpl = defaultSleep,
    randomImpl = Math.random,
  } = {}) {
    if (typeof apiKey !== 'string' || !apiKey.trim()) {
      throw new Error('NotionClient requiere NOTION_API_KEY.');
    }
    if (typeof fetchImpl !== 'function') {
      throw new Error('Fetch API nativa no disponible (requiere Node.js 18+).');
    }

    this.#apiKey = apiKey.trim();
    this.baseUrl = String(baseUrl).replace(/\/+$/, '');
    this.notionVersion = notionVersion;
    this.timeoutMs = timeoutMs;
    this.maxRetries = Math.max(0, maxRetries);
    this.baseDelayMs = baseDelayMs;
    this.maxDelayMs = maxDelayMs;
    this.fetchImpl = fetchImpl;
    this.sleepImpl = sleepImpl;
    this.randomImpl = randomImpl;
  }

  buildUrl(endpoint, query) {
    const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    const url = new URL(`${this.baseUrl}${cleanEndpoint}`);
    if (query && typeof query === 'object') {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== null && value !== '') {
          url.searchParams.set(key, String(value));
        }
      }
    }
    return url.toString();
  }

  async request(method, endpoint, { body, query } = {}) {
    const url = this.buildUrl(endpoint, query);
    const hasBody = body !== undefined;
    const serializedBody = hasBody ? JSON.stringify(body) : undefined;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const headers = {
          Authorization: `Bearer ${this.#apiKey}`,
          'Notion-Version': this.notionVersion,
          Accept: 'application/json',
        };
        if (hasBody) {
          headers['Content-Type'] = 'application/json';
        }

        const response = await this.fetchImpl(url, {
          method,
          headers,
          body: serializedBody,
          signal: controller.signal,
        });

        clearTimeout(timer);

        const contentType = response.headers?.get?.('content-type') || '';
        let payload = null;
        if (response.status !== 204) {
          if (contentType.includes('application/json')) {
            payload = await response.json().catch(() => null);
          } else {
            const text = await response.text().catch(() => '');
            if (text) {
              try {
                payload = JSON.parse(text);
              } catch {
                payload = { message: text };
              }
            }
          }
        }

        if (response.ok) {
          return payload;
        }

        const retryAfterMs = parseRetryAfterMs(response.headers?.get?.('retry-after'));
        const retryable = isRetryableStatus(response.status);
        const rawMessage =
          payload && typeof payload.message === 'string'
            ? payload.message
            : `Notion API devolvió HTTP ${response.status}`;

        const error = new NotionApiError(redactSecret(rawMessage, this.#apiKey), {
          status: response.status,
          code: payload && typeof payload.code === 'string' ? payload.code : `http_${response.status}`,
          retryable,
          retryAfterMs,
        });

        if (retryable && attempt < this.maxRetries) {
          const delayMs = computeBackoffMs(attempt, {
            baseDelayMs: this.baseDelayMs,
            maxDelayMs: this.maxDelayMs,
            retryAfterMs,
            random: this.randomImpl,
          });
          await this.sleepImpl(delayMs);
          continue;
        }

        throw error;
      } catch (err) {
        clearTimeout(timer);

        if (err instanceof NotionApiError) {
          throw err;
        }

        const isAbort = err?.name === 'AbortError' || controller.signal.aborted;
        const wrapped = new NotionApiError(
          isAbort
            ? `Tiempo de espera agotado (${this.timeoutMs} ms) al contactar con Notion.`
            : redactSecret(`Error de red al contactar con Notion: ${err?.message || 'desconocido'}`, this.#apiKey),
          {
            status: 0,
            code: isAbort ? 'timeout' : 'network_error',
            retryable: true,
            cause: err,
          }
        );

        if (attempt < this.maxRetries) {
          const delayMs = computeBackoffMs(attempt, {
            baseDelayMs: this.baseDelayMs,
            maxDelayMs: this.maxDelayMs,
            random: this.randomImpl,
          });
          await this.sleepImpl(delayMs);
          continue;
        }

        throw wrapped;
      }
    }

    throw new NotionApiError('Error inesperado al reintentar la petición contra Notion.', {
      status: 0,
      code: 'retry_exhausted',
      retryable: true,
    });
  }

  // --- Endpoints oficiales de Notion API (Notion-Version: 2022-06-28) ---

  createDatabase(payload) {
    return this.request('POST', '/databases', { body: payload });
  }

  updateDatabase(databaseId, payload) {
    return this.request('PATCH', `/databases/${encodeURIComponent(databaseId)}`, { body: payload });
  }

  retrieveDatabase(databaseId) {
    return this.request('GET', `/databases/${encodeURIComponent(databaseId)}`);
  }

  createPage(payload) {
    return this.request('POST', '/pages', { body: payload });
  }

  updatePage(pageId, payload) {
    return this.request('PATCH', `/pages/${encodeURIComponent(pageId)}`, { body: payload });
  }

  queryDatabase(databaseId, payload = {}) {
    return this.request('POST', `/databases/${encodeURIComponent(databaseId)}/query`, { body: payload });
  }

  retrievePageProperty(pageId, propertyId, query = {}) {
    return this.request(
      'GET',
      `/pages/${encodeURIComponent(pageId)}/properties/${encodeURIComponent(propertyId)}`,
      { query }
    );
  }
}
