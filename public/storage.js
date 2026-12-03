/**
 * Cliente de persistencia autónoma dual:
 *  - Modo 'server': guarda directamente en disco (data/brain.json) vía el servidor local.
 *  - Modo 'browser': respaldo automático en localStorage si abres la app sin el servidor local.
 */

const BROWSER_STORAGE_KEY = 'second-brain-local.v1';

function createBrowserSeed() {
  const nowIso = new Date().toISOString();
  return {
    nodes: [
      {
        id: 'node-segundo-cerebro',
        title: 'Segundo Cerebro Local',
        type: 'Síntesis',
        maturity: 'Consolidado',
        tags: ['Segundo Cerebro', 'Sistema'],
        content:
          '# Tu espacio de conocimiento local\n\nFunciona completamente offline en tu ordenador.\n\n- Pulsa **+ Nuevo nodo** (o `N`) para añadir ideas.\n- Haz clic para foco a **1 salto** y doble clic para editar la nota.\n- Relaciona conceptos desde el panel **Conexiones** o con `[[Notas Atómicas (Zettelkasten)]]`.',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'node-notas-atomicas',
        title: 'Notas Atómicas (Zettelkasten)',
        type: 'Concepto',
        maturity: 'Consolidado',
        tags: ['Zettelkasten', 'Método'],
        content:
          'Cada nota captura una única idea autocontenida para facilitar su recombinación con otras notas.',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'node-smart-notes',
        title: 'How to Take Smart Notes (Sönke Ahrens)',
        type: 'Fuente',
        maturity: 'Contrastado',
        tags: ['Zettelkasten', 'Lectura'],
        content:
          'Referencia clásica sobre notas permanentes y redes de conocimiento interconectadas.',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'node-hipotesis-enlaces',
        title: 'Las conexiones explícitas aceleran la síntesis',
        type: 'Hipótesis',
        maturity: 'Borrador',
        tags: ['Método', 'Conocimiento'],
        content:
          'Conectar cada nota nueva con al menos dos notas previas revela patrones y contradicciones antes.',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'node-barnes-hut',
        title: 'Simulación Barnes-Hut sobre Canvas 2D',
        type: 'Concepto',
        maturity: 'Contrastado',
        tags: ['Sistema', 'Grafos'],
        content:
          'Motor físico offline con árbol cuaternario (`theta = 0.9`) a 60 FPS sin dependencias externas.',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    edges: [
      { source: 'node-notas-atomicas', target: 'node-segundo-cerebro' },
      { source: 'node-hipotesis-enlaces', target: 'node-segundo-cerebro' },
      { source: 'node-barnes-hut', target: 'node-segundo-cerebro' },
      { source: 'node-notas-atomicas', target: 'node-smart-notes' },
      { source: 'node-hipotesis-enlaces', target: 'node-notas-atomicas' },
      { source: 'node-hipotesis-enlaces', target: 'node-smart-notes' },
      { source: 'node-barnes-hut', target: 'node-hipotesis-enlaces' },
    ],
  };
}

function browserSanitizeGraph(raw) {
  const nowIso = new Date().toISOString();
  const seen = new Set();
  const nodes = [];

  for (const item of Array.isArray(raw?.nodes) ? raw.nodes : []) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : crypto.randomUUID();
    if (seen.has(id)) continue;
    seen.add(id);

    const title =
      typeof item.title === 'string' && item.title.replace(/\s+/g, ' ').trim()
        ? item.title.replace(/\s+/g, ' ').trim()
        : 'Sin título';

    const tags = Array.isArray(item.tags)
      ? Array.from(
          new Set(
            item.tags
              .map((t) => String(t || '').replace(/^#+/, '').trim())
              .filter(Boolean)
          )
        )
      : [];

    nodes.push({
      id,
      title,
      type: typeof item.type === 'string' && item.type.trim() ? item.type.trim() : null,
      maturity:
        typeof item.maturity === 'string' && item.maturity.trim() ? item.maturity.trim() : null,
      tags,
      content: typeof item.content === 'string' ? item.content : '',
      createdAt: item.createdAt || nowIso,
      updatedAt: item.updatedAt || nowIso,
    });
  }

  const edgeKeys = new Set();
  const edges = [];
  for (const edge of Array.isArray(raw?.edges) ? raw.edges : []) {
    const aRaw = typeof edge?.source === 'string' ? edge.source.trim() : '';
    const bRaw = typeof edge?.target === 'string' ? edge.target.trim() : '';
    if (!aRaw || !bRaw || aRaw === bRaw || !seen.has(aRaw) || !seen.has(bRaw)) continue;
    const [source, target] = aRaw < bRaw ? [aRaw, bRaw] : [bRaw, aRaw];
    const key = `${source}\0${target}`;
    if (edgeKeys.has(key)) continue;
    edgeKeys.add(key);
    edges.push({ source, target });
  }

  return { nodes, edges };
}

function loadFromBrowserStorage() {
  try {
    const raw = localStorage.getItem(BROWSER_STORAGE_KEY);
    if (raw) {
      return browserSanitizeGraph(JSON.parse(raw));
    }
  } catch {
    // Continuar con datos semilla
  }
  const seed = browserSanitizeGraph(createBrowserSeed());
  saveToBrowserStorage(seed);
  return seed;
}

function saveToBrowserStorage(graph) {
  try {
    localStorage.setItem(
      BROWSER_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        updatedAt: new Date().toISOString(),
        nodes: graph.nodes,
        edges: graph.edges,
      })
    );
  } catch {
    // Cuota de almacenamiento o navegación privada
  }
}

async function apiJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.message || `Error HTTP ${response.status}`);
  }
  return payload;
}

export class BrainStorageClient {
  constructor() {
    this.mode = 'server'; // 'server' | 'browser'
    this.browserGraph = { nodes: [], edges: [] };
  }

  getMode() {
    return this.mode;
  }

  async init() {
    if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2500);
        const data = await apiJson('/api/graph', { signal: controller.signal });
        clearTimeout(timer);
        this.mode = 'server';
        return data;
      } catch {
        // Si el servidor local no está activo, pasa a modo navegador autónomo
      }
    }

    this.mode = 'browser';
    this.browserGraph = loadFromBrowserStorage();
    return {
      nodes: this.browserGraph.nodes,
      edges: this.browserGraph.edges,
      meta: { storageMode: 'browser-local' },
    };
  }

  async loadGraph() {
    if (this.mode === 'server') {
      return apiJson('/api/graph');
    }
    this.browserGraph = loadFromBrowserStorage();
    return {
      nodes: this.browserGraph.nodes,
      edges: this.browserGraph.edges,
      meta: { storageMode: 'browser-local' },
    };
  }

  async createNode(data) {
    if (this.mode === 'server') {
      return apiJson('/api/nodes', { method: 'POST', body: JSON.stringify(data) });
    }

    const nowIso = new Date().toISOString();
    const id = crypto.randomUUID();
    const node = {
      id,
      title: (data.title || '').trim() || 'Sin título',
      type: data.type || null,
      maturity: data.maturity || null,
      tags: Array.isArray(data.tags) ? data.tags : [],
      content: data.content || '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const nextNodes = [...this.browserGraph.nodes, node];
    const nextEdges = [...this.browserGraph.edges];
    if (Array.isArray(data.connections)) {
      for (const targetId of data.connections) {
        if (targetId && targetId !== id) {
          nextEdges.push({ source: id, target: targetId });
        }
      }
    }

    this.browserGraph = browserSanitizeGraph({ nodes: nextNodes, edges: nextEdges });
    saveToBrowserStorage(this.browserGraph);
    return { node, graph: this.browserGraph };
  }

  async updateNode(id, patch) {
    if (this.mode === 'server') {
      return apiJson(`/api/nodes/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
    }

    const nowIso = new Date().toISOString();
    let updatedNode = null;
    const nextNodes = this.browserGraph.nodes.map((node) => {
      if (node.id !== id) return node;
      updatedNode = {
        ...node,
        title: Object.hasOwn(patch, 'title')
          ? (patch.title || '').trim() || 'Sin título'
          : node.title,
        type: Object.hasOwn(patch, 'type') ? patch.type || null : node.type,
        maturity: Object.hasOwn(patch, 'maturity') ? patch.maturity || null : node.maturity,
        tags: Object.hasOwn(patch, 'tags') ? patch.tags : node.tags,
        content: Object.hasOwn(patch, 'content') ? patch.content || '' : node.content,
        updatedAt: nowIso,
      };
      return updatedNode;
    });

    let nextEdges = this.browserGraph.edges;
    if (Array.isArray(patch.connections)) {
      nextEdges = nextEdges.filter((e) => e.source !== id && e.target !== id);
      for (const neighborId of patch.connections) {
        if (neighborId && neighborId !== id) {
          nextEdges.push({ source: id, target: neighborId });
        }
      }
    }

    this.browserGraph = browserSanitizeGraph({ nodes: nextNodes, edges: nextEdges });
    saveToBrowserStorage(this.browserGraph);
    return { node: updatedNode, graph: this.browserGraph };
  }

  async deleteNode(id) {
    if (this.mode === 'server') {
      return apiJson(`/api/nodes/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }

    this.browserGraph = browserSanitizeGraph({
      nodes: this.browserGraph.nodes.filter((n) => n.id !== id),
      edges: this.browserGraph.edges.filter((e) => e.source !== id && e.target !== id),
    });
    saveToBrowserStorage(this.browserGraph);
    return { deletedId: id, graph: this.browserGraph };
  }

  async addEdge(source, target) {
    if (this.mode === 'server') {
      return apiJson('/api/edges', {
        method: 'POST',
        body: JSON.stringify({ source, target }),
      });
    }

    this.browserGraph = browserSanitizeGraph({
      nodes: this.browserGraph.nodes,
      edges: [...this.browserGraph.edges, { source, target }],
    });
    saveToBrowserStorage(this.browserGraph);
    return { edge: { source, target }, created: true, graph: this.browserGraph };
  }

  async removeEdge(source, target) {
    if (this.mode === 'server') {
      return apiJson(
        `/api/edges?source=${encodeURIComponent(source)}&target=${encodeURIComponent(target)}`,
        { method: 'DELETE' }
      );
    }

    const [a, b] = source < target ? [source, target] : [target, source];
    this.browserGraph = browserSanitizeGraph({
      nodes: this.browserGraph.nodes,
      edges: this.browserGraph.edges.filter((e) => !(e.source === a && e.target === b)),
    });
    saveToBrowserStorage(this.browserGraph);
    return { removed: true, graph: this.browserGraph };
  }

  async importGraph(payload, { mode = 'replace' } = {}) {
    if (this.mode === 'server') {
      return apiJson('/api/import', {
        method: 'POST',
        body: JSON.stringify({ ...payload, mode }),
      });
    }

    const incoming = browserSanitizeGraph(payload);
    this.browserGraph =
      mode === 'merge'
        ? browserSanitizeGraph({
            nodes: [...this.browserGraph.nodes, ...incoming.nodes],
            edges: [...this.browserGraph.edges, ...incoming.edges],
          })
        : incoming;
    saveToBrowserStorage(this.browserGraph);
    return { graph: this.browserGraph };
  }

  async resetToSeed() {
    if (this.mode === 'server') {
      return apiJson('/api/reset', { method: 'POST' });
    }

    this.browserGraph = browserSanitizeGraph(createBrowserSeed());
    saveToBrowserStorage(this.browserGraph);
    return { graph: this.browserGraph };
  }

  downloadBackup(nodes, edges) {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      nodes,
      edges,
    };
    const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.download = `segundo-cerebro-${dateStamp}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
