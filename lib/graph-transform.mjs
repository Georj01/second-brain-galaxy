import { normalizeNotionId } from './env.mjs';

export const DEFAULT_SCHEMA = Object.freeze({
  title: 'Nombre',
  type: 'Tipo',
  maturity: 'Madurez',
  tags: 'Etiquetas',
  connections: 'Conexiones',
});

export const UNTITLED_FALLBACK = 'Sin título';

/**
 * Normaliza un ID de página para comparaciones estables (UUID canónico si aplica,
 * o cadena recortada en caso de IDs sintéticos en pruebas).
 */
export function canonicalPageId(rawId) {
  if (typeof rawId !== 'string') {
    return null;
  }
  const trimmed = rawId.trim();
  if (!trimmed) {
    return null;
  }
  return normalizeNotionId(trimmed) || trimmed;
}

/**
 * Determina si una página de Notion está activa (ni archivada ni en papelera).
 */
export function isActivePage(page) {
  if (!page || typeof page !== 'object') {
    return false;
  }
  if (page.object && page.object !== 'page') {
    return false;
  }
  if (page.archived === true || page.in_trash === true) {
    return false;
  }
  return Boolean(canonicalPageId(page.id));
}

/**
 * Busca la propiedad de título preferida o la primera de tipo `title`.
 */
function findTitleProperty(page, preferredName = DEFAULT_SCHEMA.title) {
  const props = page?.properties;
  if (!props || typeof props !== 'object') {
    return null;
  }

  const direct = props[preferredName];
  if (direct && (direct.type === 'title' || Array.isArray(direct.title))) {
    return direct;
  }

  for (const prop of Object.values(props)) {
    if (prop && (prop.type === 'title' || Array.isArray(prop.title))) {
      return prop;
    }
  }

  return null;
}

/**
 * Extrae el título en texto plano concatenando fragmentos `plain_text` de forma defensiva.
 * Si falta o queda vacío, devuelve "Sin título".
 */
export function extractPlainTitle(page, preferredName = DEFAULT_SCHEMA.title) {
  const titleProp = findTitleProperty(page, preferredName);
  const segments = Array.isArray(titleProp?.title) ? titleProp.title : [];

  let combined = '';
  for (const segment of segments) {
    if (!segment || typeof segment !== 'object') {
      continue;
    }
    if (typeof segment.plain_text === 'string') {
      combined += segment.plain_text;
    } else if (typeof segment.text?.content === 'string') {
      combined += segment.text.content;
    }
  }

  const normalized = combined.replace(/\s+/g, ' ').trim();
  return normalized.length > 0 ? normalized : UNTITLED_FALLBACK;
}

function extractSelectName(prop) {
  const name = prop?.select?.name;
  if (typeof name !== 'string') {
    return null;
  }
  const trimmed = name.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function extractMultiSelectNames(prop) {
  const items = Array.isArray(prop?.multi_select) ? prop.multi_select : [];
  const seen = new Set();
  const tags = [];

  for (const item of items) {
    const name = typeof item?.name === 'string' ? item.name.trim() : '';
    if (name && !seen.has(name)) {
      seen.add(name);
      tags.push(name);
    }
  }

  return tags;
}

/**
 * Busca la propiedad de relación preferida (`Conexiones`) o la primera de tipo `relation`.
 */
export function findRelationProperty(page, preferredName = DEFAULT_SCHEMA.connections) {
  const props = page?.properties;
  if (!props || typeof props !== 'object') {
    return null;
  }

  const direct = props[preferredName];
  if (direct && (direct.type === 'relation' || Array.isArray(direct.relation))) {
    return direct;
  }

  for (const prop of Object.values(props)) {
    if (prop && (prop.type === 'relation' || Array.isArray(prop.relation))) {
      return prop;
    }
  }

  return null;
}

/**
 * Extrae IDs canónicos únicos del array en línea de una propiedad relation.
 */
export function extractInlineRelationIds(relationProp) {
  const items = Array.isArray(relationProp?.relation) ? relationProp.relation : [];
  const seen = new Set();
  const ids = [];

  for (const item of items) {
    const id = canonicalPageId(item?.id);
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }

  return ids;
}

/**
 * Garantiza una URL segura http(s) hacia la página de Notion.
 * Bloquea esquemas peligrosos como javascript: o data:.
 */
export function sanitizeNodeUrl(rawUrl, pageId) {
  if (typeof rawUrl === 'string' && rawUrl.trim()) {
    try {
      const parsed = new URL(rawUrl.trim());
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
    } catch {
      // Continuar con fallback seguro
    }
  }

  const compact = String(pageId || '').replace(/-/g, '');
  return `https://www.notion.so/${encodeURIComponent(compact)}`;
}

/**
 * Transformación pura de páginas de Notion a contrato estricto `{ nodes, edges }`.
 * - Descarta páginas archivadas o en papelera.
 * - Asigna "Sin título" defensivamente a nodos sin título.
 * - Descarta autoenlaces y cualquier arista cuyo destino no pertenezca al conjunto activo.
 * - Deduplica aristas como grafo no dirigido.
 */
export function buildGraph(pages, { schema = DEFAULT_SCHEMA, relationOverrides = new Map() } = {}) {
  const activePages = [];
  const activeIdSet = new Set();

  for (const page of Array.isArray(pages) ? pages : []) {
    if (!isActivePage(page)) {
      continue;
    }
    const id = canonicalPageId(page.id);
    if (!id || activeIdSet.has(id)) {
      continue;
    }
    activeIdSet.add(id);
    activePages.push({ id, page });
  }

  const nodes = activePages.map(({ id, page }) => {
    const props = page.properties || {};
    return {
      id,
      title: extractPlainTitle(page, schema.title),
      type: extractSelectName(props[schema.type]),
      maturity: extractSelectName(props[schema.maturity]),
      tags: extractMultiSelectNames(props[schema.tags]),
      url: sanitizeNodeUrl(page.url, id),
    };
  });

  const seenEdges = new Set();
  const edges = [];

  for (const { id: sourceId, page } of activePages) {
    let targets;
    if (relationOverrides instanceof Map && relationOverrides.has(sourceId)) {
      targets = relationOverrides.get(sourceId);
    } else {
      const relationProp = findRelationProperty(page, schema.connections);
      targets = extractInlineRelationIds(relationProp);
    }

    for (const rawTarget of Array.isArray(targets) ? targets : []) {
      const targetId = canonicalPageId(rawTarget);
      if (!targetId || targetId === sourceId || !activeIdSet.has(targetId)) {
        continue;
      }

      const [a, b] = sourceId < targetId ? [sourceId, targetId] : [targetId, sourceId];
      const edgeKey = `${a}\0${b}`;
      if (seenEdges.has(edgeKey)) {
        continue;
      }
      seenEdges.add(edgeKey);
      edges.push({ source: a, target: b });
    }
  }

  return { nodes, edges };
}

/**
 * Recorre POST /v1/databases/{database_id}/query hasta agotar `has_more` y `next_cursor`.
 */
export async function fetchAllDatabasePages(
  notionClient,
  databaseId,
  { pageSize = 100, filter, sorts, maxPages = 1000 } = {}
) {
  const allPages = [];
  const seenCursors = new Set();
  let startCursor;

  for (let pageCount = 0; pageCount < maxPages; pageCount++) {
    const payload = { page_size: Math.min(100, Math.max(1, pageSize)) };
    if (startCursor) {
      payload.start_cursor = startCursor;
    }
    if (filter) {
      payload.filter = filter;
    }
    if (sorts) {
      payload.sorts = sorts;
    }

    const response = await notionClient.queryDatabase(databaseId, payload);
    const results = Array.isArray(response?.results) ? response.results : [];
    allPages.push(...results);

    if (!response?.has_more || !response?.next_cursor) {
      break;
    }

    if (seenCursors.has(response.next_cursor)) {
      break;
    }
    seenCursors.add(response.next_cursor);
    startCursor = response.next_cursor;
  }

  return allPages;
}

/**
 * Resuelve todos los IDs de una propiedad `relation`, incluyendo nodos concentradores (hubs)
 * que superan el límite en línea de 25 elementos (`has_more: true`), consultando
 * GET /v1/pages/{page_id}/properties/{property_id}.
 */
export async function fetchAllRelationIds(
  notionClient,
  pageId,
  relationProp,
  { pageSize = 100, maxPages = 500 } = {}
) {
  const inlineIds = extractInlineRelationIds(relationProp);
  if (!relationProp?.has_more || !relationProp?.id) {
    return inlineIds;
  }

  const collected = new Set(inlineIds);
  const seenCursors = new Set();
  let startCursor;

  for (let pageCount = 0; pageCount < maxPages; pageCount++) {
    const query = { page_size: Math.min(100, Math.max(1, pageSize)) };
    if (startCursor) {
      query.start_cursor = startCursor;
    }

    const response = await notionClient.retrievePageProperty(pageId, relationProp.id, query);

    if (Array.isArray(response?.results)) {
      for (const item of response.results) {
        const relId = canonicalPageId(item?.relation?.id ?? item?.id);
        if (relId) {
          collected.add(relId);
        }
      }
    } else if (response?.relation?.id) {
      const relId = canonicalPageId(response.relation.id);
      if (relId) {
        collected.add(relId);
      }
    }

    if (!response?.has_more || !response?.next_cursor) {
      break;
    }
    if (seenCursors.has(response.next_cursor)) {
      break;
    }
    seenCursors.add(response.next_cursor);
    startCursor = response.next_cursor;
  }

  return Array.from(collected);
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Obtiene todas las páginas activas de la base de datos de Notion, completa relaciones
 * truncadas (>25 elementos) y devuelve el grafo saneado `{ nodes, edges }`.
 */
export async function fetchGraphFromNotion(
  notionClient,
  databaseId,
  { schema = DEFAULT_SCHEMA, relationPacingMs = 0, sleepImpl = defaultSleep } = {}
) {
  const allPages = await fetchAllDatabasePages(notionClient, databaseId);
  const activePages = allPages.filter(isActivePage);
  const relationOverrides = new Map();

  let expandedCount = 0;
  for (const page of activePages) {
    const pageId = canonicalPageId(page.id);
    const relationProp = findRelationProperty(page, schema.connections);

    if (relationProp?.has_more === true && relationProp?.id) {
      if (expandedCount > 0 && relationPacingMs > 0) {
        await sleepImpl(relationPacingMs);
      }
      const fullIds = await fetchAllRelationIds(notionClient, pageId, relationProp);
      relationOverrides.set(pageId, fullIds);
      expandedCount += 1;
    }
  }

  return buildGraph(activePages, { schema, relationOverrides });
}
