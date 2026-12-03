import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_DATA_PATH, LocalBrainStore } from '../lib/store.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

const MAX_JSON_BODY_BYTES = 5 * 1024 * 1024; // 5 MB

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

// CSP 100 % autónoma: cero scripts, fuentes ni conexiones externas
const STRICT_LOCAL_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "font-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

function sendJson(res, statusCode, payload, extraHeaders = {}, headOnly = false) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...extraHeaders,
  });
  res.end(headOnly ? undefined : body);
}

function sendPlainError(res, statusCode, message) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(message);
}

async function readJsonBody(req) {
  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > MAX_JSON_BODY_BYTES) {
      const err = new Error('El cuerpo JSON supera el límite permitido (5 MB).');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }

  if (totalBytes === 0) {
    return {};
  }

  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) {
    return {};
  }

  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object') {
      const err = new Error('Se esperaba un objeto JSON válido.');
      err.statusCode = 400;
      throw err;
    }
    return parsed;
  } catch (err) {
    if (err.statusCode) {
      throw err;
    }
    const syntaxErr = new Error('JSON malformado en el cuerpo de la petición.');
    syntaxErr.statusCode = 400;
    throw syntaxErr;
  }
}

/**
 * Crea el servidor HTTP local autónomo que sirve `/public` en `/`
 * y expone la API REST `/api/*` respaldada por `LocalBrainStore`.
 */
export function createLocalServer({
  store = new LocalBrainStore({ dataFilePath: DEFAULT_DATA_PATH }),
  publicDir = DEFAULT_PUBLIC_DIR,
} = {}) {
  const resolvedPublicDir = path.resolve(publicDir);

  return http.createServer(async (req, res) => {
    const method = (req.method || 'GET').toUpperCase();
    let parsedUrl;
    try {
      parsedUrl = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    } catch {
      sendPlainError(res, 400, 'URL inválida.');
      return;
    }

    const pathname = parsedUrl.pathname;

    try {
      // --- Comprobación de salud ---
      if (pathname === '/health' && (method === 'GET' || method === 'HEAD')) {
        await store.init();
        sendJson(
          res,
          200,
          { status: 'ok', mode: 'local-disk', dataFile: path.basename(store.dataFilePath) },
          {},
          method === 'HEAD'
        );
        return;
      }

      // --- API REST local (/api/*) ---
      if (pathname.startsWith('/api/')) {
        await store.init();

        // GET /api/graph
        if (pathname === '/api/graph' && (method === 'GET' || method === 'HEAD')) {
          sendJson(res, 200, store.getGraph(), {}, method === 'HEAD');
          return;
        }

        // GET /api/export
        if (pathname === '/api/export' && method === 'GET') {
          const snapshot = store.getGraph();
          const pretty = `${JSON.stringify(
            {
              version: 1,
              exportedAt: new Date().toISOString(),
              nodes: snapshot.nodes,
              edges: snapshot.edges,
            },
            null,
            2
          )}\n`;
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': 'attachment; filename="segundo-cerebro-backup.json"',
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          });
          res.end(pretty);
          return;
        }

        // POST /api/nodes
        if (pathname === '/api/nodes' && method === 'POST') {
          const body = await readJsonBody(req);
          const result = await store.createNode(body);
          sendJson(res, 201, result);
          return;
        }

        // PATCH / DELETE /api/nodes/:id
        const nodeMatch = pathname.match(/^\/api\/nodes\/([^/]+)$/);
        if (nodeMatch) {
          const nodeId = decodeURIComponent(nodeMatch[1]);
          if (method === 'PATCH' || method === 'PUT') {
            const body = await readJsonBody(req);
            const result = await store.updateNode(nodeId, body);
            if (!result) {
              sendJson(res, 404, { error: 'not_found', message: 'Nodo no encontrado.' });
              return;
            }
            sendJson(res, 200, result);
            return;
          }

          if (method === 'DELETE') {
            const result = await store.deleteNode(nodeId);
            if (!result) {
              sendJson(res, 404, { error: 'not_found', message: 'Nodo no encontrado.' });
              return;
            }
            sendJson(res, 200, result);
            return;
          }
        }

        // POST / DELETE /api/edges
        if (pathname === '/api/edges') {
          if (method === 'POST') {
            const body = await readJsonBody(req);
            const result = await store.addEdge(body.source, body.target);
            sendJson(res, result.created ? 201 : 200, result);
            return;
          }

          if (method === 'DELETE') {
            let source = parsedUrl.searchParams.get('source');
            let target = parsedUrl.searchParams.get('target');
            if (!source || !target) {
              const body = await readJsonBody(req);
              source = source || body.source;
              target = target || body.target;
            }
            const result = await store.removeEdge(source, target);
            sendJson(res, 200, result);
            return;
          }
        }

        // POST /api/import
        if (pathname === '/api/import' && method === 'POST') {
          const body = await readJsonBody(req);
          const mode = body.mode === 'merge' ? 'merge' : 'replace';
          const result = await store.importGraph(body, { mode });
          sendJson(res, 200, result);
          return;
        }

        // POST /api/reset
        if (pathname === '/api/reset' && method === 'POST') {
          const result = await store.resetToSeed();
          sendJson(res, 200, result);
          return;
        }

        sendJson(res, 404, { error: 'not_found', message: 'Ruta de API no encontrada.' });
        return;
      }

      // --- Archivos estáticos (/public -> /) ---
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

      const relTarget = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
      const candidatePath = path.resolve(resolvedPublicDir, relTarget);
      const relCheck = path.relative(resolvedPublicDir, candidatePath);

      if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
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
          'Content-Security-Policy': STRICT_LOCAL_CSP,
        });
        res.end(content);
      } catch (err) {
        if (err?.code === 'ENOENT' || err?.code === 'ENOTDIR') {
          sendPlainError(res, 404, 'Recurso no encontrado.');
          return;
        }
        throw err;
      }
    } catch (err) {
      const status = Number.isInteger(err?.statusCode) ? err.statusCode : 500;
      const message =
        status >= 500
          ? 'Error interno en el servidor local.'
          : err?.message || 'Error en la petición.';
      if (!res.headersSent) {
        sendJson(res, status, { error: status >= 500 ? 'internal_error' : 'request_error', message });
      }
    }
  });
}

function listenWithFallback(server, host, startPort, maxAttempts = 10) {
  return new Promise((resolve, reject) => {
    let currentPort = startPort;
    let attempts = 0;

    const tryListen = () => {
      server.once('error', (err) => {
        if (err?.code === 'EADDRINUSE' && attempts < maxAttempts) {
          attempts += 1;
          currentPort += 1;
          tryListen();
          return;
        }
        reject(err);
      });

      server.listen(currentPort, host, () => {
        server.removeAllListeners('error');
        resolve(currentPort);
      });
    };

    tryListen();
  });
}

function isMainModule() {
  if (!process.argv[1]) {
    return false;
  }
  return path.resolve(process.argv[1]) === path.resolve(__filename);
}

if (isMainModule()) {
  const host = '127.0.0.1';
  const requestedPort = Number(process.env.PORT || 3000);
  const store = new LocalBrainStore({ dataFilePath: DEFAULT_DATA_PATH });

  store
    .init()
    .then(async (initial) => {
      const server = createLocalServer({ store });
      const activePort = await listenWithFallback(server, host, requestedPort);

      console.log('\n============================================================');
      console.log('  Segundo Cerebro Local — Aplicación autónoma en marcha');
      console.log(`  Abre en tu navegador : http://${host}:${activePort}/`);
      console.log(`  Datos guardados en   : ${store.dataFilePath}`);
      console.log(
        `  Estado inicial       : ${initial.nodes.length} nodos · ${initial.edges.length} conexiones`
      );
      console.log('  Pulsa Ctrl+C para detener el servidor.');
      console.log('============================================================\n');

      const shutdown = () => {
        console.log('\nDeteniendo servidor local...');
        server.close(() => process.exit(0));
      };

      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((err) => {
      console.error(`[ERROR] No se pudo iniciar el servidor local: ${err?.message || err}`);
      process.exitCode = 1;
    });
}
