import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import graphApiHandler, { createGraphHandler, DEFAULT_CACHE_TTL_MS } from '../api/graph.mjs';
import { loadEnv } from '../lib/env.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
});

function buildCspHeader(embedOrigins) {
  const ancestors = ["'self'", ...embedOrigins].join(' ');
  return [
    "default-src 'self'",
    "script-src 'self' https://esm.sh https://cdn.jsdelivr.net",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "font-src 'self'",
    `frame-ancestors ${ancestors}`,
  ].join('; ');
}

function sendPlainError(res, statusCode, message) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
  });
  res.end(message);
}

/**
 * Crea el servidor HTTP local (Node nativo) que sirve `/public` en `/`
 * y expone el proxy `/api/graph` con cabeceras de seguridad aptas para incrustación.
 */
export function createAppServer({
  publicDir = DEFAULT_PUBLIC_DIR,
  graphHandler = graphApiHandler,
  embedOrigins = ['https://www.notion.so', 'https://notion.so'],
} = {}) {
  const resolvedPublicDir = path.resolve(publicDir);
  const cspHeader = buildCspHeader(embedOrigins);

  return http.createServer(async (req, res) => {
    const rawUrl = req.url || '/';
    let parsedUrl;
    try {
      parsedUrl = new URL(rawUrl, `http://${req.headers.host || '127.0.0.1'}`);
    } catch {
      sendPlainError(res, 400, 'URL inválida.');
      return;
    }

    const pathname = parsedUrl.pathname;

    // 1. Proxy seguro hacia Notion
    if (pathname === '/api/graph' || pathname === '/api/graph/') {
      try {
        await graphHandler(req, res);
      } catch {
        if (!res.headersSent) {
          res.writeHead(500, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          });
          res.end(JSON.stringify({ error: 'internal_error', message: 'Error interno en el proxy.' }));
        }
      }
      return;
    }

    // 2. Comprobación local de salud
    if (pathname === '/health') {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(JSON.stringify({ status: 'ok' }));
      return;
    }

    // 3. Archivos estáticos de /public mapeados a /
    const method = (req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      sendPlainError(res, 405, 'Método no permitido.');
      return;
    }

    let decodedPath;
    try {
      decodedPath = decodeURIComponent(pathname);
    } catch {
      sendPlainError(res, 400, 'Ruta malformada.');
      return;
    }

    if (decodedPath.includes('\0') || decodedPath.includes('\\')) {
      sendPlainError(res, 403, 'Acceso denegado.');
      return;
    }

    const relativeTarget = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
    const candidatePath = path.resolve(resolvedPublicDir, relativeTarget);
    const relativeCheck = path.relative(resolvedPublicDir, candidatePath);

    if (relativeCheck.startsWith('..') || path.isAbsolute(relativeCheck)) {
      sendPlainError(res, 403, 'Acceso denegado.');
      return;
    }

    try {
      const stat = await fs.stat(candidatePath);
      if (!stat.isFile()) {
        sendPlainError(res, 404, 'Archivo no encontrado.');
        return;
      }

      const ext = path.extname(candidatePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const content = method === 'HEAD' ? null : await fs.readFile(candidatePath);

      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': cspHeader,
      });
      res.end(content);
    } catch (err) {
      if (err?.code === 'ENOENT' || err?.code === 'ENOTDIR') {
        sendPlainError(res, 404, 'Recurso no encontrado.');
        return;
      }
      sendPlainError(res, 500, 'Error al servir el archivo.');
    }
  });
}

function isMainModule() {
  if (!process.argv[1]) {
    return false;
  }
  return path.resolve(process.argv[1]) === path.resolve(__filename);
}

if (isMainModule()) {
  const envInfo = loadEnv();
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || 3000);

  const handler = createGraphHandler({
    accessKey: process.env.GRAPH_ACCESS_KEY,
    databaseId: process.env.NOTION_DATABASE_ID,
    notionApiKey: process.env.NOTION_API_KEY,
    cacheTtlMs: process.env.GRAPH_CACHE_TTL_MS
      ? Number(process.env.GRAPH_CACHE_TTL_MS)
      : DEFAULT_CACHE_TTL_MS,
  });

  const server = createAppServer({ graphHandler: handler });

  server.listen(port, host, () => {
    const missing = ['NOTION_API_KEY', 'NOTION_DATABASE_ID', 'GRAPH_ACCESS_KEY'].filter(
      (k) => !process.env[k] || !process.env[k].trim()
    );

    console.log('\nSegundo Cerebro — Servidor local activo (sin despliegue externo)');
    console.log(`  Visor: http://${host}:${port}/`);
    console.log(`  Proxy: http://${host}:${port}/api/graph`);
    console.log(`  .env : ${envInfo.loaded ? 'cargado' : 'no encontrado (copia .env.example a .env)'}`);

    if (missing.length > 0) {
      console.warn(`\n  [Aviso] Faltan variables en .env: ${missing.join(', ')}`);
      console.warn('          Configúralas antes de consultar el grafo desde Notion.\n');
    } else {
      console.log('  Estado: configuración lista.\n');
    }
  });

  const shutdown = () => {
    console.log('\nCerrando servidor local...');
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
