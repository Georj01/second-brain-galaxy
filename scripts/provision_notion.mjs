import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isValidNotionApiKey, loadEnv, normalizeNotionId, requireEnv } from '../lib/env.mjs';
import { NotionClient } from '../lib/notion-client.mjs';

export const DATABASE_TITLE = 'Nodos (Segundo Cerebro)';

// Ritmo controlado (~2.7 req/s) por debajo del promedio de 3 req/s recomendado por Notion
export const DEFAULT_PACING_MS = 360;

export const SEED_NODES = Object.freeze([
  {
    key: 'second-brain',
    title: 'Segundo Cerebro en Notion',
    type: 'Síntesis',
    maturity: 'Consolidado',
    tags: ['Segundo Cerebro', 'Sistema'],
    summary:
      'Nodo central que integra la captura, maduración y conexión visual de ideas en una única base de datos.',
    links: ['atomic-notes', 'bidirectional-hypothesis', 'force-graph'],
  },
  {
    key: 'atomic-notes',
    title: 'Notas Atómicas (Zettelkasten)',
    type: 'Concepto',
    maturity: 'Consolidado',
    tags: ['Zettelkasten', 'Método'],
    summary:
      'Cada nota captura una única idea autocontenida para facilitar su recombinación en múltiples contextos.',
    links: ['second-brain', 'smart-notes-book', 'bidirectional-hypothesis'],
  },
  {
    key: 'smart-notes-book',
    title: 'How to Take Smart Notes (Sönke Ahrens)',
    type: 'Fuente',
    maturity: 'Contrastado',
    tags: ['Zettelkasten', 'Conocimiento'],
    summary:
      'Referencia clave sobre flujo de escritura, notas permanentes y construcción orgánica de conocimiento.',
    links: ['atomic-notes', 'bidirectional-hypothesis'],
  },
  {
    key: 'bidirectional-hypothesis',
    title: 'Las conexiones explícitas aceleran la síntesis',
    type: 'Hipótesis',
    maturity: 'Borrador',
    tags: ['Método', 'Conocimiento'],
    summary:
      'Enlazar conceptos desde fases tempranas permite descubrir patrones y contradicciones antes de consolidarlos.',
    links: ['second-brain', 'atomic-notes', 'smart-notes-book', 'force-graph'],
  },
  {
    key: 'force-graph',
    title: 'Grafo de fuerzas Barnes-Hut en Canvas 2D',
    type: 'Concepto',
    maturity: 'Contrastado',
    tags: ['Sistema', 'Segundo Cerebro'],
    summary:
      'Aproximación cuadtree (theta = 0.9) que mantiene la simulación fluida a 60 FPS sin sobrecargar el DOM.',
    links: ['second-brain', 'bidirectional-hypothesis'],
  },
]);

export function buildDatabasePayload(parentPageId) {
  return {
    parent: {
      type: 'page_id',
      page_id: parentPageId,
    },
    title: [
      {
        type: 'text',
        text: { content: DATABASE_TITLE },
      },
    ],
    properties: {
      Nombre: {
        title: {},
      },
      Tipo: {
        select: {
          options: [
            { name: 'Concepto', color: 'blue' },
            { name: 'Fuente', color: 'purple' },
            { name: 'Hipótesis', color: 'orange' },
            { name: 'Síntesis', color: 'green' },
          ],
        },
      },
      Madurez: {
        select: {
          options: [
            { name: 'Borrador', color: 'gray' },
            { name: 'Contrastado', color: 'yellow' },
            { name: 'Consolidado', color: 'green' },
          ],
        },
      },
      Etiquetas: {
        multi_select: {
          options: [
            { name: 'Segundo Cerebro', color: 'blue' },
            { name: 'Zettelkasten', color: 'purple' },
            { name: 'Método', color: 'orange' },
            { name: 'Sistema', color: 'green' },
            { name: 'Conocimiento', color: 'gray' },
          ],
        },
      },
    },
  };
}

export function buildSelfRelationPayload(databaseId) {
  return {
    properties: {
      Conexiones: {
        relation: {
          database_id: databaseId,
          type: 'single_property',
          single_property: {},
        },
      },
    },
  };
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Módulo A: Crea la base de datos maestra, añade la relación autorreferencial `Conexiones`
 * y siembra 5 nodos de ejemplo conectados respetando el ritmo de ~3 req/s.
 */
export async function provisionSecondBrain({
  notionClient,
  apiKey,
  parentPageId,
  pacingMs = DEFAULT_PACING_MS,
  sleepImpl = defaultSleep,
  logger = console,
} = {}) {
  const normalizedParentId = normalizeNotionId(parentPageId);
  if (!normalizedParentId) {
    throw new Error(
      'NOTION_PARENT_PAGE_ID no tiene un formato válido. Indica un UUID de Notion (32 hex) o la URL completa de la página padre.'
    );
  }

  let client = notionClient;
  if (!client) {
    if (!isValidNotionApiKey(apiKey)) {
      throw new Error(
        'NOTION_API_KEY no tiene un formato válido. Debe ser un token de integración interna de Notion (empieza por ntn_ o secret_).'
      );
    }
    client = new NotionClient({ apiKey });
  }

  const pace = async () => {
    if (pacingMs > 0) {
      await sleepImpl(pacingMs);
    }
  };

  logger?.log?.(`1/4 Creando base de datos «${DATABASE_TITLE}»...`);
  const database = await client.createDatabase(buildDatabasePayload(normalizedParentId));
  const databaseId = normalizeNotionId(database?.id) || database?.id;
  if (!databaseId) {
    throw new Error('La API de Notion no devolvió un ID de base de datos válido.');
  }

  await pace();

  logger?.log?.('2/4 Añadiendo relación autorreferencial «Conexiones» (single_property)...');
  await client.updateDatabase(databaseId, buildSelfRelationPayload(databaseId));

  logger?.log?.(`3/4 Creando ${SEED_NODES.length} nodos de verificación...`);
  const createdByKey = new Map();
  const createdPages = [];

  for (const seed of SEED_NODES) {
    await pace();
    const page = await client.createPage({
      parent: { database_id: databaseId },
      properties: {
        Nombre: {
          title: [{ type: 'text', text: { content: seed.title } }],
        },
        Tipo: {
          select: { name: seed.type },
        },
        Madurez: {
          select: { name: seed.maturity },
        },
        Etiquetas: {
          multi_select: seed.tags.map((name) => ({ name })),
        },
      },
      children: [
        {
          object: 'block',
          type: 'paragraph',
          paragraph: {
            rich_text: [{ type: 'text', text: { content: seed.summary } }],
          },
        },
      ],
    });

    const pageId = normalizeNotionId(page?.id) || page?.id;
    if (!pageId) {
      throw new Error(`No se recibió ID al crear el nodo «${seed.title}».`);
    }

    createdByKey.set(seed.key, pageId);
    createdPages.push({ key: seed.key, id: pageId, title: seed.title, url: page?.url || null });
  }

  logger?.log?.('4/4 Enlazando nodos mediante la propiedad «Conexiones»...');
  for (const seed of SEED_NODES) {
    const pageId = createdByKey.get(seed.key);
    const targetIds = seed.links
      .map((targetKey) => createdByKey.get(targetKey))
      .filter((targetId) => Boolean(targetId) && targetId !== pageId);

    if (targetIds.length === 0) {
      continue;
    }

    await pace();
    await client.updatePage(pageId, {
      properties: {
        Conexiones: {
          relation: targetIds.map((id) => ({ id })),
        },
      },
    });
  }

  return {
    databaseId,
    databaseUrl: database?.url || null,
    pages: createdPages,
  };
}

function isMainModule() {
  if (!process.argv[1]) {
    return false;
  }
  return path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
}

async function runCli() {
  loadEnv();

  const { NOTION_API_KEY, NOTION_PARENT_PAGE_ID } = requireEnv([
    'NOTION_API_KEY',
    'NOTION_PARENT_PAGE_ID',
  ]);

  const result = await provisionSecondBrain({
    apiKey: NOTION_API_KEY,
    parentPageId: NOTION_PARENT_PAGE_ID,
  });

  console.log('\n============================================================');
  console.log('Base de datos aprovisionada correctamente.');
  console.log(`NOTION_DATABASE_ID=${result.databaseId}`);
  if (result.databaseUrl) {
    console.log(`URL en Notion: ${result.databaseUrl}`);
  }
  console.log(`Nodos sembrados: ${result.pages.length}`);
  console.log('============================================================');
  console.log('Siguiente paso:');
  console.log('1. Copia la línea NOTION_DATABASE_ID=... dentro de tu archivo .env.');
  console.log('2. Define GRAPH_ACCESS_KEY en .env y arranca localmente con: npm start');
  console.log('3. Aplica los 2 ajustes manuales en Notion descritos en README.md.');
}

if (isMainModule()) {
  runCli().catch((err) => {
    console.error(`\n[ERROR] ${err?.message || 'Error inesperado durante el aprovisionamiento.'}`);
    process.exitCode = 1;
  });
}
