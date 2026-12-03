import crypto from 'node:crypto';
import { loadEnv, normalizeNotionId } from '../lib/env.mjs';
import { fetchGraphFromNotion } from '../lib/graph-transform.mjs';
import { NotionApiError, NotionClient } from '../lib/notion-client.mjs';

export const DEFAULT_CACHE_TTL_MS = 60_000;

/**
 * Comparación en tiempo constante usando digest SHA-256 para evitar filtrar longitud o prefijos.
 */
export function constantTimeEqual(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') {
    return false;
  }
  if (!provided || !expected) {
    return false;
  }
  const digestA = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

/**
 * Extrae la clave del cliente desde la cabecera `X-Graph-Key` o el parámetro `?key=`.
 */
export function extractAccessKey(req, parsedUrl) {
  const headerVal = req?.headers?.['x-graph-key'];
  if (Array.isArray(headerVal) && headerVal.length > 0 && typeof headerVal[0] === 'string') {
    const trimmed = headerVal[0].trim();
    if (trimmed) {
      return trimmed;
    }
  } else if (typeof headerVal === 'string' && headerVal.trim()) {
    return headerVal.trim();
  }

  const queryKey = parsedUrl?.searchParams?.get('key');
  if (typeof queryKey === 'string' && queryKey.trim()) {
    return queryKey.trim();
  }

  return '';
}

function parseRequestUrl(req) {
  const rawUrl = req?.url || '/api/graph';
  const host = req?.headers?.host || '127.0.0.1';
  try {
    return new URL(rawUrl, `http://${host}`);
  } catch {
    return new URL('/api/graph', 'http://127.0.0.1');
  }
}

function sendJson(res, statusCode, payload, extraHeaders = {}, headOnly = false) {
  const body = JSON.stringify(payload);
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...extraHeaders,
  };

  if (typeof res.writeHead === 'function') {
    res.writeHead(statusCode, headers);
  } else {
    res.statusCode = statusCode;
    for (const [k, v] of Object.entries(headers)) {
      res.setHeader?.(k, v);
    }
  }

  res.end(headOnly ? undefined : body);
}

/**
 * Crea un handler HTTP `(req, res)` para `/api/graph` con autenticación en tiempo constante,
 * caché en memoria de 60 s, coalescing de peticiones simultáneas y respaldo en caché vencida.
 */
export function createGraphHandler({
  accessKey,
  databaseId,
  notionApiKey,
  notionClient = null,
  fetchGraphImpl = fetchGraphFromNotion,
  cacheTtlMs = DEFAULT_CACHE_TTL_MS,
  relationPacingMs = 120,
  nowImpl = Date.now,
} = {}) {
  const ttlMs = Number.isFinite(Number(cacheTtlMs)) && Number(cacheTtlMs) >= 0
    ? Number(cacheTtlMs)
    : DEFAULT_CACHE_TTL_MS;
  const maxAgeSeconds = Math.max(1, Math.floor(ttlMs / 1000));

  let cachedEntry = null; // { data: { nodes, edges }, cachedAt: number }
  let inFlightPromise = null;
  let clientInstance = notionClient;

  function getNormalizedDatabaseId() {
    if (!databaseId || typeof databaseId !== 'string') {
      return null;
    }
    return normalizeNotionId(databaseId) || databaseId.trim() || null;
  }

  function getClient() {
    if (clientInstance) {
      return clientInstance;
    }
    if (notionApiKey && typeof notionApiKey === 'string' && notionApiKey.trim()) {
      clientInstance = new NotionClient({ apiKey: notionApiKey.trim() });
      return clientInstance;
    }
    return null;
  }

  async function refreshFromNotion(dbId, client) {
    if (!inFlightPromise) {
      inFlightPromise = Promise.resolve()
        .then(() => fetchGraphImpl(client, dbId, { relationPacingMs }))
        .then((graph) => {
          const sanitized = {
            nodes: Array.isArray(graph?.nodes) ? graph.nodes : [],
            edges: Array.isArray(graph?.edges) ? graph.edges : [],
          };
          cachedEntry = {
            data: sanitized,
            cachedAt: nowImpl(),
          };
          return cachedEntry;
        })
        .finally(() => {
          inFlightPromise = null;
        });
    }
    return inFlightPromise;
  }

  async function handler(req, res) {
    const method = (req?.method || 'GET').toUpperCase();

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        Allow: 'GET, HEAD, OPTIONS',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      });
      res.end();
      return;
    }

    if (method !== 'GET' && method !== 'HEAD') {
      sendJson(
        res,
        405,
        { error: 'method_not_allowed', message: 'Método HTTP no permitido. Usa GET.' },
        { Allow: 'GET, HEAD, OPTIONS', 'Cache-Control': 'no-store' }
      );
      return;
    }

    const headOnly = method === 'HEAD';
    const expectedKey = typeof accessKey === 'string' ? accessKey.trim() : '';

    if (!expectedKey) {
      sendJson(
        res,
        500,
        {
          error: 'server_not_configured',
          message: 'El servidor no tiene configurada GRAPH_ACCESS_KEY.',
        },
        { 'Cache-Control': 'no-store' },
        headOnly
      );
      return;
    }

    const parsedUrl = parseRequestUrl(req);
    const providedKey = extractAccessKey(req, parsedUrl);

    if (!constantTimeEqual(providedKey, expectedKey)) {
      sendJson(
        res,
        401,
        {
          error: 'unauthorized',
          message: 'Clave de acceso inválida o ausente.',
        },
        {
          'Cache-Control': 'no-store',
          'WWW-Authenticate': 'Bearer realm="notion-second-brain"',
        },
        headOnly
      );
      return;
    }

    const dbId = getNormalizedDatabaseId();
    const client = getClient();

    if (!dbId || (!client && fetchGraphImpl === fetchGraphFromNotion)) {
      sendJson(
        res,
        500,
        {
          error: 'notion_not_configured',
          message: 'Faltan NOTION_API_KEY o NOTION_DATABASE_ID en la configuración del servidor.',
        },
        { 'Cache-Control': 'no-store' },
        headOnly
      );
      return;
    }

    const refreshParam = parsedUrl.searchParams.get('refresh');
    const forceRefresh = refreshParam === '1' || refreshParam === 'true';
    const now = nowImpl();

    if (!forceRefresh && cachedEntry && now - cachedEntry.cachedAt < ttlMs) {
      sendJson(
        res,
        200,
        cachedEntry.data,
        {
          'Cache-Control': `private, max-age=${maxAgeSeconds}`,
          Vary: 'X-Graph-Key',
          'X-Graph-Cache': 'HIT',
          'X-Graph-Updated-At': new Date(cachedEntry.cachedAt).toISOString(),
        },
        headOnly
      );
      return;
    }

    try {
      const fresh = await refreshFromNotion(dbId, client);
      sendJson(
        res,
        200,
        fresh.data,
        {
          'Cache-Control': `private, max-age=${maxAgeSeconds}`,
          Vary: 'X-Graph-Key',
          'X-Graph-Cache': forceRefresh ? 'REFRESH' : 'MISS',
          'X-Graph-Updated-At': new Date(fresh.cachedAt).toISOString(),
        },
        headOnly
      );
    } catch (err) {
      // Si existe copia en caché (aunque vencida), devolvemos respaldo con cabeceras indicativas
      if (cachedEntry) {
        sendJson(
          res,
          200,
          cachedEntry.data,
          {
            'Cache-Control': 'private, no-cache',
            Vary: 'X-Graph-Key',
            'X-Graph-Cache': 'STALE',
            'X-Graph-Stale': '1',
            'X-Graph-Updated-At': new Date(cachedEntry.cachedAt).toISOString(),
            Warning: '110 - "Response is Stale"',
          },
          headOnly
        );
        return;
      }

      const headers = { 'Cache-Control': 'no-store' };
      if (err instanceof NotionApiError && err.retryAfterMs) {
        headers['Retry-After'] = String(Math.max(1, Math.ceil(err.retryAfterMs / 1000)));
      }

      const isAuthOrConfigFailure =
        err instanceof NotionApiError && (err.status === 401 || err.status === 403 || err.status === 404);

      sendJson(
        res,
        503,
        {
          error: isAuthOrConfigFailure ? 'notion_access_error' : 'upstream_unavailable',
          message: isAuthOrConfigFailure
            ? 'No se pudo leer la base de datos de Notion. Revisa NOTION_DATABASE_ID y los permisos de la integración.'
            : 'No se pudo conectar con Notion temporalmente. Vuelve a intentarlo en unos segundos.',
        },
        headers,
        headOnly
      );
    }
  }

  handler.clearCache = () => {
    cachedEntry = null;
  };

  return handler;
}

let defaultHandler = null;

export default function graphApiHandler(req, res) {
  if (!defaultHandler) {
    loadEnv();
    defaultHandler = createGraphHandler({
      accessKey: process.env.GRAPH_ACCESS_KEY,
      databaseId: process.env.NOTION_DATABASE_ID,
      notionApiKey: process.env.NOTION_API_KEY,
      cacheTtlMs: process.env.GRAPH_CACHE_TTL_MS
        ? Number(process.env.GRAPH_CACHE_TTL_MS)
        : DEFAULT_CACHE_TTL_MS,
    });
  }
  return defaultHandler(req, res);
}
