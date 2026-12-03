import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  canonicalEdgePair,
  sanitizeContent,
  sanitizeGraph,
  sanitizeNode,
  sanitizeOptionalLabel,
  sanitizeTags,
  sanitizeTitle,
} from './graph-model.mjs';
import { createSeedGraph } from './seed-data.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const DEFAULT_DATA_PATH = path.resolve(__dirname, '..', 'data', 'brain.json');

const STORAGE_SCHEMA_VERSION = 1;

/**
 * Almacén local persistente en disco (`data/brain.json`) con escrituras atómicas
 * y cola secuencial para evitar condiciones de carrera o corrupción de datos.
 */
export class LocalBrainStore {
  constructor({ dataFilePath = DEFAULT_DATA_PATH, seedOnEmpty = true } = {}) {
    this.dataFilePath = path.resolve(dataFilePath);
    this.seedOnEmpty = seedOnEmpty;
    this.graph = { nodes: [], edges: [] };
    this.updatedAt = new Date().toISOString();
    this.initialized = false;
    this._writeCounter = 0;
    this._writeChain = Promise.resolve();
  }

  async init() {
    if (this.initialized) {
      return this.getGraph();
    }

    await fs.mkdir(path.dirname(this.dataFilePath), { recursive: true });

    try {
      const rawText = await fs.readFile(this.dataFilePath, 'utf8');
      const parsed = JSON.parse(rawText);
      this.graph = sanitizeGraph(parsed);
      this.updatedAt =
        typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString();
      this.initialized = true;
      return this.getGraph();
    } catch (err) {
      if (err?.code !== 'ENOENT') {
        // Si el JSON estaba dañado, hacemos respaldo antes de regenerar
        const backupPath = `${this.dataFilePath}.corrupt.${Date.now()}`;
        await fs.copyFile(this.dataFilePath, backupPath).catch(() => {});
      }

      const nowIso = new Date().toISOString();
      this.graph = this.seedOnEmpty ? sanitizeGraph(createSeedGraph(nowIso), { nowIso }) : { nodes: [], edges: [] };
      this.updatedAt = nowIso;
      this.initialized = true;
      await this._persist();
      return this.getGraph();
    }
  }

  async _ensureInit() {
    if (!this.initialized) {
      await this.init();
    }
  }

  _persist() {
    const snapshot = {
      version: STORAGE_SCHEMA_VERSION,
      updatedAt: this.updatedAt,
      nodes: this.graph.nodes,
      edges: this.graph.edges,
    };
    const serialized = `${JSON.stringify(snapshot, null, 2)}\n`;
    const tmpFile = `${this.dataFilePath}.tmp.${process.pid}.${++this._writeCounter}`;

    this._writeChain = this._writeChain.then(async () => {
      await fs.mkdir(path.dirname(this.dataFilePath), { recursive: true });
      await fs.writeFile(tmpFile, serialized, 'utf8');
      await fs.rename(tmpFile, this.dataFilePath);
    });

    return this._writeChain;
  }

  getGraph() {
    return {
      nodes: this.graph.nodes.map((node) => ({ ...node, tags: [...node.tags] })),
      edges: this.graph.edges.map((edge) => ({ ...edge })),
      meta: {
        version: STORAGE_SCHEMA_VERSION,
        updatedAt: this.updatedAt,
        nodeCount: this.graph.nodes.length,
        edgeCount: this.graph.edges.length,
        storageMode: 'local-disk',
      },
    };
  }

  async createNode(input = {}) {
    await this._ensureInit();
    const nowIso = new Date().toISOString();
    const node = sanitizeNode(
      {
        id: input.id,
        title: input.title,
        type: input.type,
        maturity: input.maturity,
        tags: input.tags,
        content: input.content,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      { nowIso }
    );

    if (this.graph.nodes.some((existing) => existing.id === node.id)) {
      const err = new Error('Ya existe un nodo con ese identificador.');
      err.statusCode = 409;
      throw err;
    }

    this.graph.nodes.push(node);

    // Enlaces iniciales opcionales
    if (Array.isArray(input.connections)) {
      const validIds = new Set(this.graph.nodes.map((n) => n.id));
      for (const targetId of input.connections) {
        const pair = canonicalEdgePair(node.id, targetId);
        if (!pair) continue;
        const [source, target] = pair;
        if (!validIds.has(source) || !validIds.has(target)) continue;
        if (!this.graph.edges.some((e) => e.source === source && e.target === target)) {
          this.graph.edges.push({ source, target });
        }
      }
    }

    this.updatedAt = nowIso;
    await this._persist();

    return { node: { ...node, tags: [...node.tags] }, graph: this.getGraph() };
  }

  async updateNode(id, patch = {}) {
    await this._ensureInit();
    const targetId = typeof id === 'string' ? id.trim() : '';
    const idx = this.graph.nodes.findIndex((n) => n.id === targetId);
    if (idx === -1) {
      return null;
    }

    const current = this.graph.nodes[idx];
    const nowIso = new Date().toISOString();

    const updated = {
      ...current,
      title: Object.hasOwn(patch, 'title') ? sanitizeTitle(patch.title) : current.title,
      type: Object.hasOwn(patch, 'type') ? sanitizeOptionalLabel(patch.type) : current.type,
      maturity: Object.hasOwn(patch, 'maturity')
        ? sanitizeOptionalLabel(patch.maturity)
        : current.maturity,
      tags: Object.hasOwn(patch, 'tags') ? sanitizeTags(patch.tags) : current.tags,
      content: Object.hasOwn(patch, 'content') ? sanitizeContent(patch.content) : current.content,
      updatedAt: nowIso,
    };

    this.graph.nodes[idx] = updated;

    // Si `connections` se proporciona explícitamente, reemplaza el conjunto de vecinos del nodo
    if (Array.isArray(patch.connections)) {
      const validIds = new Set(this.graph.nodes.map((n) => n.id));
      const keptEdges = this.graph.edges.filter(
        (e) => e.source !== targetId && e.target !== targetId
      );
      const addedKeys = new Set(keptEdges.map((e) => `${e.source}\0${e.target}`));

      for (const neighborId of patch.connections) {
        const pair = canonicalEdgePair(targetId, neighborId);
        if (!pair) continue;
        const [source, target] = pair;
        if (!validIds.has(source) || !validIds.has(target)) continue;
        const key = `${source}\0${target}`;
        if (!addedKeys.has(key)) {
          addedKeys.add(key);
          keptEdges.push({ source, target });
        }
      }

      this.graph.edges = keptEdges;
    }

    this.updatedAt = nowIso;
    await this._persist();

    return { node: { ...updated, tags: [...updated.tags] }, graph: this.getGraph() };
  }

  async deleteNode(id) {
    await this._ensureInit();
    const targetId = typeof id === 'string' ? id.trim() : '';
    const idx = this.graph.nodes.findIndex((n) => n.id === targetId);
    if (idx === -1) {
      return null;
    }

    this.graph.nodes.splice(idx, 1);
    this.graph.edges = this.graph.edges.filter(
      (e) => e.source !== targetId && e.target !== targetId
    );
    this.updatedAt = new Date().toISOString();
    await this._persist();

    return { deletedId: targetId, graph: this.getGraph() };
  }

  async addEdge(rawSource, rawTarget) {
    await this._ensureInit();
    const pair = canonicalEdgePair(rawSource, rawTarget);
    if (!pair) {
      const err = new Error('Una conexión requiere dos nodos distintos y válidos.');
      err.statusCode = 400;
      throw err;
    }

    const [source, target] = pair;
    const validIds = new Set(this.graph.nodes.map((n) => n.id));
    if (!validIds.has(source) || !validIds.has(target)) {
      const err = new Error('Alguno de los nodos indicados no existe.');
      err.statusCode = 404;
      throw err;
    }

    const exists = this.graph.edges.some((e) => e.source === source && e.target === target);
    if (!exists) {
      this.graph.edges.push({ source, target });
      this.updatedAt = new Date().toISOString();
      await this._persist();
    }

    return { edge: { source, target }, created: !exists, graph: this.getGraph() };
  }

  async removeEdge(rawSource, rawTarget) {
    await this._ensureInit();
    const pair = canonicalEdgePair(rawSource, rawTarget);
    if (!pair) {
      return { removed: false, graph: this.getGraph() };
    }

    const [source, target] = pair;
    const before = this.graph.edges.length;
    this.graph.edges = this.graph.edges.filter(
      (e) => !(e.source === source && e.target === target)
    );
    const removed = this.graph.edges.length !== before;

    if (removed) {
      this.updatedAt = new Date().toISOString();
      await this._persist();
    }

    return { removed, graph: this.getGraph() };
  }

  async importGraph(rawPayload, { mode = 'replace' } = {}) {
    await this._ensureInit();
    const nowIso = new Date().toISOString();
    const incoming = sanitizeGraph(rawPayload, { nowIso });

    if (mode === 'merge') {
      const combined = sanitizeGraph(
        {
          nodes: [...this.graph.nodes, ...incoming.nodes],
          edges: [...this.graph.edges, ...incoming.edges],
        },
        { nowIso }
      );
      this.graph = combined;
    } else {
      this.graph = incoming;
    }

    this.updatedAt = nowIso;
    await this._persist();
    return { graph: this.getGraph() };
  }

  async resetToSeed() {
    await this._ensureInit();
    const nowIso = new Date().toISOString();
    this.graph = sanitizeGraph(createSeedGraph(nowIso), { nowIso });
    this.updatedAt = nowIso;
    await this._persist();
    return { graph: this.getGraph() };
  }
}
