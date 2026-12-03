import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { constantTimeEqual, createGraphHandler } from '../api/graph.mjs';
import { isValidNotionApiKey, normalizeNotionId, parseEnv } from '../lib/env.mjs';
import {
  buildGraph,
  extractPlainTitle,
  fetchGraphFromNotion,
  UNTITLED_FALLBACK,
} from '../lib/graph-transform.mjs';
import {
  computeBackoffMs,
  NOTION_VERSION,
  NotionApiError,
  NotionClient,
  parseRetryAfterMs,
} from '../lib/notion-client.mjs';
import { provisionSecondBrain, SEED_NODES } from '../scripts/provision_notion.mjs';
import { createAppServer } from '../server/dev-server.mjs';

function makeUuid(index) {
  const hex = String(index).padStart(12, '0');
  return `00000000-0000-4000-8000-${hex}`;
}

function makeNotionPage({
  id,
  title = 'Nodo',
  titleFragments = null,
  type = 'Concepto',
  maturity = 'Contrastado',
  tags = [],
  relations = [],
  relationHasMore = false,
  relationPropId = 'rel_prop_id',
  archived = false,
  in_trash = false,
  url = null,
  titlePropName = 'Nombre',
} = {}) {
  const pageId = id || makeUuid(1);
  const titleArray =
    titleFragments !== null
      ? titleFragments
      : title === null
        ? []
        : [{ type: 'text', plain_text: title }];

  return {
    object: 'page',
    id: pageId,
    archived,
    in_trash,
    url: url !== null ? url : `https://www.notion.so/${pageId.replace(/-/g, '')}`,
    properties: {
      [titlePropName]: {
        id: 'title',
        type: 'title',
        title: titleArray,
      },
      Tipo: {
        id: 'tipo_id',
        type: 'select',
        select: type ? { name: type } : null,
      },
      Madurez: {
        id: 'madurez_id',
        type: 'select',
        select: maturity ? { name: maturity } : null,
      },
      Etiquetas: {
        id: 'tags_id',
        type: 'multi_select',
        multi_select: tags.map((name) => ({ name })),
      },
      Conexiones: {
        id: relationPropId,
        type: 'relation',
        relation: relations.map((relId) => ({ id: relId })),
        has_more: relationHasMore,
      },
    },
  };
}

function createMockRes() {
  let statusCode = 200;
  const headers = {};
  let rawBody = '';

  return {
    writeHead(code, hdrs = {}) {
      statusCode = code;
      for (const [k, v] of Object.entries(hdrs)) {
        headers[k.toLowerCase()] = String(v);
      }
    },
    setHeader(k, v) {
      headers[k.toLowerCase()] = String(v);
    },
    end(chunk = '') {
      if (chunk !== undefined && chunk !== null) {
        rawBody += String(chunk);
      }
    },
    get statusCode() {
      return statusCode;
    },
    get headers() {
      return headers;
    },
    get body() {
      return rawBody;
    },
    json() {
      return rawBody ? JSON.parse(rawBody) : null;
    },
  };
}

function createMockResponse(status, body, headersObj = {}) {
  const normalized = new Map();
  for (const [k, v] of Object.entries(headersObj)) {
    normalized.set(k.toLowerCase(), String(v));
  }
  const hasJson = body !== null && body !== undefined && typeof body === 'object';
  if (hasJson && !normalized.has('content-type')) {
    normalized.set('content-type', 'application/json');
  }

  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return normalized.get(name.toLowerCase()) ?? null;
      },
    },
    async json() {
      return body;
    },
    async text() {
      return typeof body === 'string' ? body : JSON.stringify(body);
    },
  };
}

describe('Utilidades de entorno e IDs (lib/env.mjs)', () => {
  test('parseEnv soporta comillas, export, comentarios y CRLF', () => {
    const parsed = parseEnv(
      '\uFEFF# Comentario\r\n' +
        'NOTION_API_KEY="ntn_demo_key_1234567890"\r\n' +
        "export GRAPH_ACCESS_KEY='mi-clave-secreta'\n" +
        'PORT=3005 # comentario en linea\n' +
        'EMPTY=\n'
    );
    assert.equal(parsed.NOTION_API_KEY, 'ntn_demo_key_1234567890');
    assert.equal(parsed.GRAPH_ACCESS_KEY, 'mi-clave-secreta');
    assert.equal(parsed.PORT, '3005');
    assert.equal(parsed.EMPTY, '');
  });

  test('normalizeNotionId acepta UUID, 32 hex compactos y URLs completas de Notion', () => {
    const canonical = '01234567-89ab-cdef-0123-456789abcdef';
    assert.equal(normalizeNotionId(canonical.toUpperCase()), canonical);
    assert.equal(normalizeNotionId('0123456789abcdef0123456789abcdef'), canonical);
    assert.equal(
      normalizeNotionId(
        'https://www.notion.so/Mi-Pagina-0123456789abcdef0123456789abcdef?pvs=4'
      ),
      canonical
    );
    assert.equal(normalizeNotionId('no-es-un-id'), null);
  });

  test('isValidNotionApiKey valida prefijo y longitud sin espacios', () => {
    assert.equal(isValidNotionApiKey('ntn_12345678901234567890'), true);
    assert.equal(isValidNotionApiKey('secret_12345678901234567890'), true);
    assert.equal(isValidNotionApiKey('invalid_12345678901234567890'), false);
    assert.equal(isValidNotionApiKey('ntn_short'), false);
  });
});

describe('Casos límite de transformación y paginación (lib/graph-transform.mjs)', () => {
  test('Caso límite 1: Base de datos vacía devuelve { nodes: [], edges: [] }', async () => {
    const mockClient = {
      async queryDatabase() {
        return { object: 'list', results: [], has_more: false, next_cursor: null };
      },
    };

    const graph = await fetchGraphFromNotion(mockClient, makeUuid(999));
    assert.deepEqual(graph, { nodes: [], edges: [] });
  });

  test('Caso límite 2: Nodos sin título usan "Sin título" y concatenan fragmentos plain_text', () => {
    const untitledEmpty = makeNotionPage({ id: makeUuid(1), title: null });
    const untitledSpaces = makeNotionPage({
      id: makeUuid(2),
      titleFragments: [{ plain_text: '   ' }, { plain_text: '\t' }],
    });
    const multiFragment = makeNotionPage({
      id: makeUuid(3),
      titleFragments: [
        { plain_text: 'Teoría ' },
        { text: { content: 'de ' } },
        { plain_text: 'Grafos' },
      ],
    });
    const renamedTitleProp = makeNotionPage({
      id: makeUuid(4),
      title: 'Título en propiedad alternativa',
      titlePropName: 'Name',
    });

    assert.equal(extractPlainTitle(untitledEmpty), UNTITLED_FALLBACK);
    assert.equal(extractPlainTitle(untitledSpaces), UNTITLED_FALLBACK);
    assert.equal(extractPlainTitle(multiFragment), 'Teoría de Grafos');
    assert.equal(extractPlainTitle(renamedTitleProp), 'Título en propiedad alternativa');

    const graph = buildGraph([untitledEmpty, untitledSpaces, multiFragment, renamedTitleProp]);
    assert.equal(graph.nodes[0].title, 'Sin título');
    assert.equal(graph.nodes[1].title, 'Sin título');
    assert.equal(graph.nodes[2].title, 'Teoría de Grafos');
    assert.equal(graph.nodes[3].title, 'Título en propiedad alternativa');
  });

  test('Caso límite 3: Descarta archivados, papelera, destinos sin permiso, autoenlaces y duplica aristas', () => {
    const idA = makeUuid(1);
    const idB = makeUuid(2);
    const idArchived = makeUuid(3);
    const idTrashed = makeUuid(4);
    const idNoPermission = makeUuid(5);

    const pages = [
      makeNotionPage({
        id: idA,
        title: 'Nodo A',
        relations: [idA, idB, idB, idArchived, idTrashed, idNoPermission],
        url: 'javascript:alert(1)', // URL maliciosa debe sanearse
      }),
      makeNotionPage({
        id: idB,
        title: 'Nodo B',
        relations: [idA, idArchived],
      }),
      makeNotionPage({
        id: idArchived,
        title: 'Archivado',
        archived: true,
        relations: [idA],
      }),
      makeNotionPage({
        id: idTrashed,
        title: 'En papelera',
        in_trash: true,
        relations: [idB],
      }),
    ];

    const graph = buildGraph(pages);
    assert.equal(graph.nodes.length, 2);
    assert.deepEqual(
      graph.nodes.map((n) => n.id),
      [idA, idB]
    );
    // Solo debe quedar una única arista no dirigida A <-> B
    assert.deepEqual(graph.edges, [{ source: idA, target: idB }]);
    // URL saneada a https://www.notion.so/...
    assert.ok(graph.nodes[0].url.startsWith('https://www.notion.so/'));
    // Contrato exacto de propiedades por nodo
    assert.deepEqual(Object.keys(graph.nodes[0]).sort(), [
      'id',
      'maturity',
      'tags',
      'title',
      'type',
      'url',
    ]);
  });

  test('Paginación completa: >100 nodos en queryDatabase y >25 relaciones en nodos hub', async () => {
    const totalNodes = 125;
    const hubId = makeUuid(1);
    const allRelationTargets = Array.from({ length: 35 }, (_, i) => makeUuid(i + 2));

    const firstPage = [];
    for (let i = 1; i <= 100; i++) {
      firstPage.push(
        makeNotionPage({
          id: makeUuid(i),
          title: `Nodo ${i}`,
          relations: i === 1 ? allRelationTargets.slice(0, 25) : [],
          relationHasMore: i === 1,
          relationPropId: 'prop_conexiones',
        })
      );
    }

    const secondPage = [];
    for (let i = 101; i <= totalNodes; i++) {
      secondPage.push(makeNotionPage({ id: makeUuid(i), title: `Nodo ${i}` }));
    }

    let queryCalls = 0;
    let propCalls = 0;

    const mockClient = {
      async queryDatabase(_dbId, payload) {
        queryCalls += 1;
        if (!payload.start_cursor) {
          return { results: firstPage, has_more: true, next_cursor: 'page-2' };
        }
        assert.equal(payload.start_cursor, 'page-2');
        return { results: secondPage, has_more: false, next_cursor: null };
      },
      async retrievePageProperty(pageId, propertyId, query) {
        propCalls += 1;
        assert.equal(pageId, hubId);
        assert.equal(propertyId, 'prop_conexiones');
        if (!query.start_cursor) {
          return {
            object: 'list',
            results: allRelationTargets.slice(0, 25).map((id) => ({
              object: 'property_item',
              type: 'relation',
              relation: { id },
            })),
            has_more: true,
            next_cursor: 'rel-2',
          };
        }
        assert.equal(query.start_cursor, 'rel-2');
        return {
          object: 'list',
          results: allRelationTargets.slice(25).map((id) => ({
            object: 'property_item',
            type: 'relation',
            relation: { id },
          })),
          has_more: false,
          next_cursor: null,
        };
      },
    };

    const graph = await fetchGraphFromNotion(mockClient, makeUuid(999), { relationPacingMs: 0 });
    assert.equal(queryCalls, 2);
    assert.equal(propCalls, 2);
    assert.equal(graph.nodes.length, 125);
    assert.equal(graph.edges.length, 35);
  });
});

describe('Resiliencia de NotionClient (HTTP 429, 5xx, timeout y Notion-Version)', () => {
  test('Envía Notion-Version: 2022-06-28, respeta Retry-After en HTTP 429 y reintenta 5xx', async () => {
    const calls = [];
    const sleeps = [];
    const secretToken = 'ntn_super_secret_token_never_leak_12345';

    const responses = [
      createMockResponse(429, { code: 'rate_limited', message: 'Rate limited' }, { 'Retry-After': '2' }),
      createMockResponse(503, { code: 'service_unavailable', message: 'Temporarily down' }),
      createMockResponse(200, { object: 'list', results: [], has_more: false }),
    ];

    const client = new NotionClient({
      apiKey: secretToken,
      maxRetries: 3,
      baseDelayMs: 100,
      randomImpl: () => 0,
      sleepImpl: async (ms) => {
        sleeps.push(ms);
      },
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return responses.shift();
      },
    });

    const data = await client.queryDatabase(makeUuid(10));
    assert.deepEqual(data.results, []);
    assert.equal(calls.length, 3);
    assert.equal(calls[0].init.headers['Notion-Version'], NOTION_VERSION);
    assert.equal(calls[0].init.headers.Authorization, `Bearer ${secretToken}`);
    // Primer reintento respeta Retry-After: 2s (= 2000 ms con jitter 0)
    assert.equal(sleeps[0], 2000);
    // Segundo reintento usa backoff exponencial
    assert.ok(sleeps[1] >= 100);
  });

  test('Redacta credenciales en mensajes de error y gestiona timeout/red', async () => {
    const secretToken = 'ntn_leak_check_token_9876543210';
    const client = new NotionClient({
      apiKey: secretToken,
      maxRetries: 1,
      baseDelayMs: 10,
      sleepImpl: async () => {},
      fetchImpl: async () => {
        throw new Error(`Fallo de conexión usando ${secretToken}`);
      },
    });

    await assert.rejects(
      () => client.queryDatabase(makeUuid(1)),
      (err) => {
        assert.ok(err instanceof NotionApiError);
        assert.equal(err.retryable, true);
        assert.equal(err.message.includes(secretToken), false);
        assert.ok(err.message.includes('[REDACTED]'));
        return true;
      }
    );
  });

  test('parseRetryAfterMs y computeBackoffMs calculan retrasos acotados', () => {
    assert.equal(parseRetryAfterMs('3'), 3000);
    assert.equal(parseRetryAfterMs(''), null);
    const delay = computeBackoffMs(2, { baseDelayMs: 500, maxDelayMs: 10_000, random: () => 0.5 });
    assert.equal(delay, 1500);
  });
});

describe('Proxy seguro /api/graph (autenticación, caché 60s y respaldo ante fallos)', () => {
  test('Valida GRAPH_ACCESS_KEY por X-Graph-Key o ?key= y rechaza accesos sin clave', async () => {
    assert.equal(constantTimeEqual('abc', 'abc'), true);
    assert.equal(constantTimeEqual('abc', 'abcd'), false);

    let fetchCount = 0;
    const handler = createGraphHandler({
      accessKey: 'clave-super-segura',
      databaseId: makeUuid(77),
      fetchGraphImpl: async () => {
        fetchCount += 1;
        return { nodes: [], edges: [] };
      },
    });

    // Sin clave -> 401
    const resNoKey = createMockRes();
    await handler({ method: 'GET', url: '/api/graph', headers: {} }, resNoKey);
    assert.equal(resNoKey.statusCode, 401);
    assert.equal(resNoKey.headers['cache-control'], 'no-store');

    // Clave incorrecta -> 401
    const resBadKey = createMockRes();
    await handler(
      { method: 'GET', url: '/api/graph?key=equivocada', headers: {} },
      resBadKey
    );
    assert.equal(resBadKey.statusCode, 401);

    // Clave válida por cabecera -> 200 MISS
    const resHeader = createMockRes();
    await handler(
      { method: 'GET', url: '/api/graph', headers: { 'x-graph-key': 'clave-super-segura' } },
      resHeader
    );
    assert.equal(resHeader.statusCode, 200);
    assert.equal(resHeader.headers['x-graph-cache'], 'MISS');
    assert.equal(resHeader.headers['cache-control'], 'private, max-age=60');
    assert.deepEqual(resHeader.json(), { nodes: [], edges: [] });

    // Clave válida por ?key= dentro de 60s -> 200 HIT (sin volver a llamar a Notion)
    const resQuery = createMockRes();
    await handler(
      { method: 'GET', url: '/api/graph?key=clave-super-segura', headers: {} },
      resQuery
    );
    assert.equal(resQuery.statusCode, 200);
    assert.equal(resQuery.headers['x-graph-cache'], 'HIT');
    assert.equal(fetchCount, 1);

    // ?refresh=1 fuerza recarga
    const resRefresh = createMockRes();
    await handler(
      {
        method: 'GET',
        url: '/api/graph?refresh=1',
        headers: { 'x-graph-key': 'clave-super-segura' },
      },
      resRefresh
    );
    assert.equal(resRefresh.statusCode, 200);
    assert.equal(resRefresh.headers['x-graph-cache'], 'REFRESH');
    assert.equal(fetchCount, 2);
  });

  test('Caso límite 4: Devuelve 503 depurado sin caché, y respaldo STALE si Notion cae tras tener caché', async () => {
    const secretToken = 'ntn_secret_never_exposed_to_browser_99999';
    let now = 1_700_000_000_000;
    let shouldFail = true;

    const handler = createGraphHandler({
      accessKey: 'clave-test',
      databaseId: makeUuid(88),
      notionApiKey: secretToken,
      cacheTtlMs: 60_000,
      nowImpl: () => now,
      fetchGraphImpl: async () => {
        if (shouldFail) {
          throw new NotionApiError(`Fallo upstream 503`, {
            status: 503,
            code: 'service_unavailable',
            retryable: true,
            retryAfterMs: 5000,
          });
        }
        return {
          nodes: [
            {
              id: makeUuid(1),
              title: 'Nodo Persistente',
              type: 'Concepto',
              maturity: 'Consolidado',
              tags: ['Test'],
              url: 'https://www.notion.so/00000000000040008000000000000001',
            },
          ],
          edges: [],
        };
      },
    });

    // 1. Fallo sin caché previa -> 503 depurado sin filtrar credenciales
    const res503 = createMockRes();
    await handler(
      { method: 'GET', url: '/api/graph', headers: { 'x-graph-key': 'clave-test' } },
      res503
    );
    assert.equal(res503.statusCode, 503);
    assert.equal(res503.headers['retry-after'], '5');
    assert.equal(res503.body.includes(secretToken), false);
    assert.equal(res503.json().error, 'upstream_unavailable');

    // 2. Notion se recupera -> 200 y guarda caché
    shouldFail = false;
    const resOk = createMockRes();
    await handler(
      { method: 'GET', url: '/api/graph', headers: { 'x-graph-key': 'clave-test' } },
      resOk
    );
    assert.equal(resOk.statusCode, 200);
    assert.equal(resOk.json().nodes.length, 1);

    // 3. Expira caché (>60s) y Notion vuelve a caer -> respaldo en caché vencida con cabecera indicativa
    now += 120_000;
    shouldFail = true;
    const resStale = createMockRes();
    await handler(
      { method: 'GET', url: '/api/graph', headers: { 'x-graph-key': 'clave-test' } },
      resStale
    );
    assert.equal(resStale.statusCode, 200);
    assert.equal(resStale.headers['x-graph-cache'], 'STALE');
    assert.equal(resStale.headers['x-graph-stale'], '1');
    assert.equal(resStale.headers['cache-control'], 'private, no-cache');
    assert.equal(resStale.json().nodes[0].title, 'Nodo Persistente');
  });
});

describe('Módulo A — Aprovisionador (scripts/provision_notion.mjs)', () => {
  test('Crea BD maestra, añade Conexiones autorreferencial single_property y siembra 5 nodos', async () => {
    const dbId = makeUuid(500);
    let pageCounter = 0;
    const ops = [];

    const mockClient = {
      async createDatabase(payload) {
        ops.push({ op: 'createDatabase', payload });
        return { id: dbId, url: `https://www.notion.so/${dbId.replace(/-/g, '')}` };
      },
      async updateDatabase(id, payload) {
        ops.push({ op: 'updateDatabase', id, payload });
        return { id };
      },
      async createPage(payload) {
        pageCounter += 1;
        const pageId = makeUuid(pageCounter);
        ops.push({ op: 'createPage', id: pageId, payload });
        return { id: pageId, url: `https://www.notion.so/${pageId.replace(/-/g, '')}` };
      },
      async updatePage(id, payload) {
        ops.push({ op: 'updatePage', id, payload });
        return { id };
      },
    };

    const result = await provisionSecondBrain({
      notionClient: mockClient,
      parentPageId: makeUuid(1),
      pacingMs: 0,
      logger: { log() {} },
    });

    assert.equal(result.databaseId, dbId);
    assert.equal(result.pages.length, SEED_NODES.length);
    assert.equal(SEED_NODES.length, 5);

    // Verificar esquema exacto de la base de datos
    const createDbOp = ops.find((o) => o.op === 'createDatabase');
    assert.ok(createDbOp.payload.properties.Nombre.title);
    assert.deepEqual(
      createDbOp.payload.properties.Tipo.select.options.map((o) => o.name),
      ['Concepto', 'Fuente', 'Hipótesis', 'Síntesis']
    );
    assert.deepEqual(
      createDbOp.payload.properties.Madurez.select.options.map((o) => o.name),
      ['Borrador', 'Contrastado', 'Consolidado']
    );
    assert.ok(createDbOp.payload.properties.Etiquetas.multi_select);

    // Verificar relación autorreferencial single_property
    const updateDbOp = ops.find((o) => o.op === 'updateDatabase');
    assert.equal(updateDbOp.id, dbId);
    assert.deepEqual(updateDbOp.payload.properties.Conexiones, {
      relation: {
        database_id: dbId,
        type: 'single_property',
        single_property: {},
      },
    });

    // Verificar creación y enlazado de 5 nodos
    const createdPages = ops.filter((o) => o.op === 'createPage');
    const updatedPages = ops.filter((o) => o.op === 'updatePage');
    assert.equal(createdPages.length, 5);
    assert.equal(updatedPages.length, 5);
  });
});

describe('Servidor local HTTP (server/dev-server.mjs)', () => {
  test('Sirve archivos estáticos de /public, protege contra path traversal y enruta /api/graph', async () => {
    const graphHandler = createGraphHandler({
      accessKey: 'local-key',
      databaseId: makeUuid(1),
      fetchGraphImpl: async () => ({
        nodes: [
          {
            id: makeUuid(1),
            title: 'Nodo Local',
            type: 'Síntesis',
            maturity: 'Consolidado',
            tags: ['Local'],
            url: 'https://www.notion.so/00000000000040008000000000000001',
          },
        ],
        edges: [],
      }),
    });

    const server = createAppServer({ graphHandler });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;

    try {
      // 1. Raíz sirve index.html con cabeceras seguras y sin X-Frame-Options: DENY
      const htmlRes = await fetch(`${base}/`);
      assert.equal(htmlRes.status, 200);
      assert.ok(htmlRes.headers.get('content-type').includes('text/html'));
      assert.ok(htmlRes.headers.get('content-security-policy').includes('frame-ancestors'));
      assert.equal(htmlRes.headers.get('x-frame-options'), null);
      const htmlText = await htmlRes.text();
      assert.ok(htmlText.includes('graph-canvas'));

      // 2. Recursos JS/CSS
      const jsRes = await fetch(`${base}/graph.js`);
      assert.equal(jsRes.status, 200);
      assert.ok(jsRes.headers.get('content-type').includes('text/javascript'));

      // 3. Bloqueo de path traversal
      const travRes = await fetch(`${base}/..%2fpackage.json`);
      assert.equal(travRes.status, 403);

      // 4. Proxy /api/graph exige clave y devuelve el grafo
      const unauthRes = await fetch(`${base}/api/graph`);
      assert.equal(unauthRes.status, 401);

      const authRes = await fetch(`${base}/api/graph`, {
        headers: { 'X-Graph-Key': 'local-key' },
      });
      assert.equal(authRes.status, 200);
      const json = await authRes.json();
      assert.equal(json.nodes.length, 1);
      assert.equal(json.nodes[0].title, 'Nodo Local');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
