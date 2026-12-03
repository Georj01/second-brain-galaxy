import crypto from 'node:crypto';

export const UNTITLED_FALLBACK = 'Sin título';
export const DEFAULT_TYPES = Object.freeze(['Concepto', 'Fuente', 'Hipótesis', 'Síntesis']);
export const DEFAULT_MATURITIES = Object.freeze(['Borrador', 'Contrastado', 'Consolidado']);

const MAX_TITLE_LENGTH = 240;
const MAX_CONTENT_LENGTH = 200_000;
const MAX_LABEL_LENGTH = 64;
const MAX_TAGS = 40;

export function sanitizeTitle(raw) {
  if (typeof raw !== 'string') {
    return UNTITLED_FALLBACK;
  }
  const normalized = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_LENGTH);
  return normalized.length > 0 ? normalized : UNTITLED_FALLBACK;
}

export function sanitizeOptionalLabel(raw) {
  if (typeof raw !== 'string') {
    return null;
  }
  const normalized = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL_LENGTH);
  return normalized.length > 0 ? normalized : null;
}

export function sanitizeContent(raw) {
  if (typeof raw !== 'string') {
    return '';
  }
  return raw.replace(/\r\n/g, '\n').slice(0, MAX_CONTENT_LENGTH);
}

export function sanitizeTags(raw) {
  let items = [];
  if (Array.isArray(raw)) {
    items = raw;
  } else if (typeof raw === 'string') {
    items = raw.split(',');
  }

  const seenLower = new Set();
  const result = [];

  for (const item of items) {
    if (typeof item !== 'string') {
      continue;
    }
    const clean = item
      .replace(/^#+/, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_LABEL_LENGTH);
    if (!clean) {
      continue;
    }
    const key = clean.toLowerCase();
    if (seenLower.has(key)) {
      continue;
    }
    seenLower.add(key);
    result.push(clean);
    if (result.length >= MAX_TAGS) {
      break;
    }
  }

  return result;
}

export function sanitizeIsoDate(raw, fallbackIso) {
  if (typeof raw === 'string' && raw.trim()) {
    const ts = Date.parse(raw);
    if (Number.isFinite(ts)) {
      return new Date(ts).toISOString();
    }
  }
  return fallbackIso;
}

/**
 * Normaliza y sanea un nodo garantizando su contrato estricto.
 */
export function sanitizeNode(raw, { nowIso = new Date().toISOString() } = {}) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const rawId = typeof input.id === 'string' ? input.id.trim() : '';
  const id = rawId || crypto.randomUUID();
  const createdAt = sanitizeIsoDate(input.createdAt, nowIso);
  const updatedAt = sanitizeIsoDate(input.updatedAt, createdAt);

  return {
    id,
    title: sanitizeTitle(input.title),
    type: sanitizeOptionalLabel(input.type),
    maturity: sanitizeOptionalLabel(input.maturity),
    tags: sanitizeTags(input.tags),
    content: sanitizeContent(input.content),
    createdAt,
    updatedAt,
  };
}

/**
 * Devuelve un par canónico ordenado `[a, b]` para aristas no dirigidas,
 * o `null` si falta algún extremo o es un autoenlace.
 */
export function canonicalEdgePair(rawSource, rawTarget) {
  const source = typeof rawSource === 'string' ? rawSource.trim() : '';
  const target = typeof rawTarget === 'string' ? rawTarget.trim() : '';
  if (!source || !target || source === target) {
    return null;
  }
  return source < target ? [source, target] : [target, source];
}

/**
 * Sanea una estructura de grafo completa `{ nodes, edges }`:
 * - Elimina nodos duplicados por ID y asegura título de respaldo "Sin título".
 * - Descarta autoenlaces y aristas cuyos extremos no existan en `nodes`.
 * - Deduplica aristas como grafo no dirigido.
 */
export function sanitizeGraph(rawGraph, { nowIso = new Date().toISOString() } = {}) {
  const input = rawGraph && typeof rawGraph === 'object' ? rawGraph : {};
  const rawNodes = Array.isArray(input.nodes) ? input.nodes : [];
  const rawEdges = Array.isArray(input.edges) ? input.edges : [];

  const seenNodeIds = new Set();
  const nodes = [];

  for (const rawNode of rawNodes) {
    if (!rawNode || typeof rawNode !== 'object') {
      continue;
    }
    const node = sanitizeNode(rawNode, { nowIso });
    if (seenNodeIds.has(node.id)) {
      continue;
    }
    seenNodeIds.add(node.id);
    nodes.push(node);
  }

  const seenEdgeKeys = new Set();
  const edges = [];

  for (const rawEdge of rawEdges) {
    if (!rawEdge || typeof rawEdge !== 'object') {
      continue;
    }
    const pair = canonicalEdgePair(rawEdge.source, rawEdge.target);
    if (!pair) {
      continue;
    }
    const [source, target] = pair;
    if (!seenNodeIds.has(source) || !seenNodeIds.has(target)) {
      continue;
    }
    const key = `${source}\0${target}`;
    if (seenEdgeKeys.has(key)) {
      continue;
    }
    seenEdgeKeys.add(key);
    edges.push({ source, target });
  }

  return { nodes, edges };
}

/**
 * Extrae nombres únicos referenciados con sintaxis `[[Nombre del nodo]]` desde Markdown.
 */
export function extractWikiLinks(markdown) {
  if (typeof markdown !== 'string' || !markdown.includes('[[')) {
    return [];
  }
  const seen = new Set();
  const links = [];
  const pattern = /\[\[([^[\]\n]{1,120})\]\]/g;
  let match;
  while ((match = pattern.exec(markdown)) !== null) {
    const clean = match[1].replace(/\s+/g, ' ').trim();
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      links.push(clean);
    }
  }
  return links;
}
