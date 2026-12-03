import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import {
  canonicalEdgePair,
  extractWikiLinks,
  sanitizeGraph,
  sanitizeTags,
  sanitizeTitle,
  UNTITLED_FALLBACK,
} from '../lib/graph-model.mjs';
import { LocalBrainStore } from '../lib/store.mjs';
import { createForceSimulation } from '../public/force-engine.js';
import { createLocalServer } from '../server/local-server.mjs';

async function withTempDir(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'second-brain-test-'));
  try {
    return await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

describe('Modelo de grafo y casos límite (lib/graph-model.mjs)', () => {
  test('Base de datos vacía o malformada devuelve { nodes: [], edges: [] }', () => {
    assert.deepEqual(sanitizeGraph(null), { nodes: [], edges: [] });
    assert.deepEqual(sanitizeGraph({}), { nodes: [], edges: [] });
    assert.deepEqual(sanitizeGraph({ nodes: [], edges: [] }), { nodes: [], edges: [] });
  });

  test('Nodos sin título usan respaldo "Sin título" y limpian espacios y etiquetas', () => {
    assert.equal(sanitizeTitle(''), UNTITLED_FALLBACK);
    assert.equal(sanitizeTitle('   \t\n  '), UNTITLED_FALLBACK);
    assert.equal(sanitizeTitle(null), UNTITLED_FALLBACK);
    assert.equal(sanitizeTitle('  Idea   clave  '), 'Idea clave');

    assert.deepEqual(sanitizeTags(['#Grafos', 'grafos', '  Sistema  ', '']), [
      'Grafos',
      'Sistema',
    ]);
  });

  test('Descarta autoenlaces, aristas a nodos inexistentes y deduplica grafo no dirigido', () => {
    assert.equal(canonicalEdgePair('a', 'a'), null);
    assert.deepEqual(canonicalEdgePair('b', 'a'), ['a', 'b']);

    const graph = sanitizeGraph({
      nodes: [
        { id: 'n1', title: '' },
        { id: 'n2', title: 'Concepto B', type: 'Concepto' },
        { id: 'n2', title: 'Duplicado ignorado' },
      ],
      edges: [
        { source: 'n1', target: 'n1' }, // autoenlace
        { source: 'n1', target: 'n2' },
        { source: 'n2', target: 'n1' }, // duplicado inverso
        { source: 'n1', target: 'fantasma' }, // destino inexistente
      ],
    });

    assert.equal(graph.nodes.length, 2);
    assert.equal(graph.nodes[0].title, UNTITLED_FALLBACK);
    assert.equal(graph.nodes[1].title, 'Concepto B');
    assert.deepEqual(graph.edges, [{ source: 'n1', target: 'n2' }]);
  });

  test('extractWikiLinks extrae referencias [[...]] únicas', () => {
    const links = extractWikiLinks(
      'Ver [[Notas Atómicas]] y también [[notas atómicas]] junto con [[Síntesis Final]].'
    );
    assert.deepEqual(links, ['Notas Atómicas', 'Síntesis Final']);
  });
});

describe('Persistencia local en disco (lib/store.mjs)', () => {
  test('Siembra 5 nodos al iniciar, persiste en disco y recarga de forma consistente', async () => {
    await withTempDir(async (dir) => {
      const filePath = path.join(dir, 'brain.json');
      const store1 = new LocalBrainStore({ dataFilePath: filePath });
      const initial = await store1.init();

      assert.equal(initial.nodes.length, 5);
      assert.equal(initial.edges.length, 7);

      const created = await store1.createNode({
        title: 'Nota creada localmente',
        type: 'Hipótesis',
        maturity: 'Borrador',
        tags: ['Local', '#Prueba'],
        content: 'Contenido en Markdown',
        connections: ['node-segundo-cerebro'],
      });

      assert.equal(created.node.title, 'Nota creada localmente');
      assert.deepEqual(created.node.tags, ['Local', 'Prueba']);
      assert.equal(created.graph.nodes.length, 6);
      assert.equal(created.graph.edges.length, 8);

      // Reabrir desde disco en una instancia nueva
      const store2 = new LocalBrainStore({ dataFilePath: filePath });
      const reloaded = await store2.init();
      assert.equal(reloaded.nodes.length, 6);
      assert.equal(reloaded.edges.length, 8);
      assert.ok(reloaded.nodes.some((n) => n.id === created.node.id));
    });
  });

  test('CRUD completo, limpieza de aristas al borrar y recuperación ante JSON corrupto', async () => {
    await withTempDir(async (dir) => {
      const filePath = path.join(dir, 'brain.json');
      await fs.writeFile(filePath, '{ json corrupto !!!', 'utf8');

      const store = new LocalBrainStore({ dataFilePath: filePath, seedOnEmpty: false });
      const recovered = await store.init();
      assert.deepEqual(recovered.nodes, []);
      assert.deepEqual(recovered.edges, []);

      // Comprobar que respaldó el archivo corrupto
      const files = await fs.readdir(dir);
      assert.ok(files.some((f) => f.startsWith('brain.json.corrupt.')));

      const a = await store.createNode({ title: 'A' });
      const b = await store.createNode({ title: 'B', connections: [a.node.id] });
      assert.equal(b.graph.edges.length, 1);

      // Escrituras concurrentes secuencializadas sin corrupción
      await Promise.all([
        store.updateNode(a.node.id, { content: 'v1' }),
        store.updateNode(a.node.id, { content: 'v2' }),
        store.updateNode(a.node.id, { title: 'A Editado', content: 'v3' }),
      ]);

      const afterUpdates = store.getGraph();
      const updatedA = afterUpdates.nodes.find((n) => n.id === a.node.id);
      assert.equal(updatedA.title, 'A Editado');
      assert.equal(updatedA.content, 'v3');

      // Borrar B elimina automáticamente la arista A-B
      const del = await store.deleteNode(b.node.id);
      assert.equal(del.graph.nodes.length, 1);
      assert.equal(del.graph.edges.length, 0);
    });
  });
});

describe('Motor de fuerzas Barnes-Hut offline (public/force-engine.js)', () => {
  test('Maneja grafo vacío y nodos exactamente coincidentes sin NaN ni recursión infinita', () => {
    const emptySim = createForceSimulation([], []);
    emptySim.tick(10);

    const coincident = [
      { id: 'a', x: 0, y: 0, radius: 8, degree: 1 },
      { id: 'b', x: 0, y: 0, radius: 8, degree: 1 },
      { id: 'c', x: 0, y: 0, radius: 8, degree: 0 },
    ];
    const edges = [{ source: 'a', target: 'b' }];
    const sim = createForceSimulation(coincident, edges, { theta: 0.9 });
    sim.tick(40);

    for (const node of coincident) {
      assert.ok(Number.isFinite(node.x));
      assert.ok(Number.isFinite(node.y));
    }

    const distAB = Math.hypot(coincident[0].x - coincident[1].x, coincident[0].y - coincident[1].y);
    assert.ok(distAB > 15, `Los nodos deben separarse al simular (dist=${distAB})`);
  });

  test('Escala con 120 nodos usando árbol cuaternario Barnes-Hut (theta = 0.9)', () => {
    const nodes = Array.from({ length: 120 }, (_, i) => ({
      id: `n-${i}`,
      x: Math.cos(i) * 40,
      y: Math.sin(i) * 40,
      radius: 8,
      degree: i === 0 ? 30 : 1,
    }));
    const edges = Array.from({ length: 119 }, (_, i) => ({
      source: i < 30 ? 'n-0' : `n-${i}`,
      target: `n-${i + 1}`,
    }));

    const sim = createForceSimulation(nodes, edges, { theta: 0.9 });
    sim.tick(25);

    for (const n of nodes) {
      assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y));
    }
  });
});

describe('Servidor local autónomo y API REST (server/local-server.mjs)', () => {
  test('Sirve estáticos con CSP 100 % local, bloquea path traversal y ejecuta ciclo CRUD REST', async () => {
    await withTempDir(async (dir) => {
      const store = new LocalBrainStore({
        dataFilePath: path.join(dir, 'brain.json'),
        seedOnEmpty: true,
      });
      const server = createLocalServer({ store });
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address();
      const base = `http://127.0.0.1:${port}`;

      try {
        // 1. Raíz HTML con CSP estrictamente local (sin orígenes externos)
        const htmlRes = await fetch(`${base}/`);
        assert.equal(htmlRes.status, 200);
        const csp = htmlRes.headers.get('content-security-policy');
        assert.ok(csp.includes("script-src 'self'"));
        assert.equal(csp.includes('https://'), false);
        assert.ok((await htmlRes.text()).includes('note-drawer'));

        // 2. Módulos JS offline
        for (const asset of ['/app.js', '/force-engine.js', '/storage.js', '/styles.css']) {
          const r = await fetch(`${base}${asset}`);
          assert.equal(r.status, 200, `Esperado 200 en ${asset}`);
        }

        // 3. Bloqueo de path traversal
        const travRes = await fetch(`${base}/..%2fpackage.json`);
        assert.equal(travRes.status, 403);

        // 4. GET /api/graph inicial
        const initialRes = await fetch(`${base}/api/graph`);
        assert.equal(initialRes.status, 200);
        const initial = await initialRes.json();
        assert.equal(initial.nodes.length, 5);

        // 5. POST /api/nodes
        const createRes = await fetch(`${base}/api/nodes`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: 'Idea desde API REST',
            type: 'Concepto',
            maturity: 'Borrador',
            tags: ['Autonomo'],
            content: 'Texto **Markdown**',
          }),
        });
        assert.equal(createRes.status, 201);
        const created = await createRes.json();
        assert.equal(created.graph.nodes.length, 6);

        // 6. PATCH /api/nodes/:id
        const patchRes = await fetch(`${base}/api/nodes/${encodeURIComponent(created.node.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ maturity: 'Consolidado' }),
        });
        assert.equal(patchRes.status, 200);
        const patched = await patchRes.json();
        assert.equal(patched.node.maturity, 'Consolidado');

        // 7. POST y DELETE /api/edges
        const edgeRes = await fetch(`${base}/api/edges`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            source: created.node.id,
            target: 'node-segundo-cerebro',
          }),
        });
        assert.equal(edgeRes.status, 201);
        assert.equal((await edgeRes.json()).graph.edges.length, 8);

        const delEdgeRes = await fetch(
          `${base}/api/edges?source=${encodeURIComponent(created.node.id)}&target=node-segundo-cerebro`,
          { method: 'DELETE' }
        );
        assert.equal(delEdgeRes.status, 200);
        assert.equal((await delEdgeRes.json()).graph.edges.length, 7);

        // 8. Exportar copia de seguridad
        const exportRes = await fetch(`${base}/api/export`);
        assert.equal(exportRes.status, 200);
        assert.ok(exportRes.headers.get('content-disposition').includes('attachment'));
        const exported = await exportRes.json();
        assert.equal(exported.nodes.length, 6);

        // 9. DELETE /api/nodes/:id
        const delNodeRes = await fetch(`${base}/api/nodes/${encodeURIComponent(created.node.id)}`, {
          method: 'DELETE',
        });
        assert.equal(delNodeRes.status, 200);
        assert.equal((await delNodeRes.json()).graph.nodes.length, 5);

        // 10. Errores controlados: JSON inválido (400) y nodo inexistente (404)
        const badJsonRes = await fetch(`${base}/api/nodes`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{malformado',
        });
        assert.equal(badJsonRes.status, 400);

        const notFoundRes = await fetch(`${base}/api/nodes/no-existe`, { method: 'DELETE' });
        assert.equal(notFoundRes.status, 404);
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    });
  });
});
