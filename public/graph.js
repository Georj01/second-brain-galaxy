// Visor de grafos 2D sobre <canvas> con d3-force@3 (Barnes-Hut) en ES Modules puros

const STORAGE_KEY_THEME = 'nsb.theme';
const STORAGE_KEY_OPEN_MODE = 'nsb.openMode';
const STORAGE_KEY_COLLAPSED = 'nsb.topbarCollapsed';
const SESSION_KEY_ACCESS = 'nsb.graphAccessKey';

const D3_FORCE_CDNS = [
  'https://esm.sh/d3-force@3',
  'https://cdn.jsdelivr.net/npm/d3-force@3/+esm',
];

const THEME_PALETTES = Object.freeze({
  dark: {
    canvasBg: '#191919',
    edgeDefault: 'rgba(255, 255, 255, 0.16)',
    edgeFocused: 'rgba(255, 255, 255, 0.62)',
    edgeDimmed: 'rgba(255, 255, 255, 0.04)',
    labelText: 'rgba(255, 255, 255, 0.88)',
    labelMuted: 'rgba(255, 255, 255, 0.22)',
    labelBackdrop: 'rgba(25, 25, 25, 0.82)',
    ringFocus: '#FFFFFF',
    ringConsolidado: 'rgba(255, 255, 255, 0.52)',
    ringContrastado: 'rgba(255, 255, 255, 0.24)',
    ringBorrador: 'rgba(255, 255, 255, 0.30)',
    typeColors: {
      Concepto: '#529CCA',
      Fuente: '#9A6DD7',
      Hipótesis: '#FFA344',
      Síntesis: '#4DAB9A',
    },
    fallbackColors: ['#E255A1', '#FF7369', '#FFDC49', '#937264', '#9B9A97'],
    untypedColor: '#8C8B88',
  },
  light: {
    canvasBg: '#FFFFFF',
    edgeDefault: 'rgba(55, 53, 47, 0.17)',
    edgeFocused: 'rgba(55, 53, 47, 0.62)',
    edgeDimmed: 'rgba(55, 53, 47, 0.045)',
    labelText: '#37352F',
    labelMuted: 'rgba(55, 53, 47, 0.20)',
    labelBackdrop: 'rgba(255, 255, 255, 0.86)',
    ringFocus: '#37352F',
    ringConsolidado: 'rgba(55, 53, 47, 0.48)',
    ringContrastado: 'rgba(55, 53, 47, 0.22)',
    ringBorrador: 'rgba(55, 53, 47, 0.28)',
    typeColors: {
      Concepto: '#2383E2',
      Fuente: '#9065B0',
      Hipótesis: '#D9730D',
      Síntesis: '#0F7B6C',
    },
    fallbackColors: ['#AD1A72', '#D44C47', '#CB912F', '#64473A', '#787774'],
    untypedColor: '#9B9A97',
  },
});

// Referencias DOM
const dom = {
  canvas: document.getElementById('graph-canvas'),
  topbar: document.getElementById('topbar'),
  collapsedPill: document.getElementById('collapsed-pill'),
  collapsedCount: document.getElementById('collapsed-count'),
  searchInput: document.getElementById('search-input'),
  searchClear: document.getElementById('search-clear'),
  filterType: document.getElementById('filter-type'),
  filterMaturity: document.getElementById('filter-maturity'),
  filterTag: document.getElementById('filter-tag'),
  toggleOrphans: document.getElementById('toggle-orphans'),
  openModeBtn: document.getElementById('open-mode-btn'),
  btnFit: document.getElementById('btn-fit'),
  btnReload: document.getElementById('btn-reload'),
  btnReloadMini: document.getElementById('btn-reload-mini'),
  btnTheme: document.getElementById('btn-theme'),
  btnThemeMini: document.getElementById('btn-theme-mini'),
  btnCollapse: document.getElementById('btn-collapse'),
  btnExpand: document.getElementById('btn-expand'),
  statusBanner: document.getElementById('status-banner'),
  bannerText: document.getElementById('banner-text'),
  bannerRetry: document.getElementById('banner-retry'),
  bannerClose: document.getElementById('banner-close'),
  loadingIndicator: document.getElementById('loading-indicator'),
  emptyState: document.getElementById('empty-state'),
  emptyTitle: document.getElementById('empty-title'),
  emptySubtitle: document.getElementById('empty-subtitle'),
  emptyActionBtn: document.getElementById('empty-action-btn'),
  unlockOverlay: document.getElementById('unlock-overlay'),
  unlockForm: document.getElementById('unlock-form'),
  unlockKeyInput: document.getElementById('unlock-key-input'),
  unlockError: document.getElementById('unlock-error'),
  hudStats: document.getElementById('hud-stats'),
  statsText: document.getElementById('stats-text'),
  legendDots: document.getElementById('legend-dots'),
  nodeCard: document.getElementById('node-card'),
  nodeCardDot: document.getElementById('node-card-dot'),
  nodeCardTitle: document.getElementById('node-card-title'),
  nodeCardClose: document.getElementById('node-card-close'),
  nodeCardMeta: document.getElementById('node-card-meta'),
  nodeCardTags: document.getElementById('node-card-tags'),
  nodeCardHint: document.getElementById('node-card-hint'),
  nodeCardOpen: document.getElementById('node-card-open'),
};

const ctx = dom.canvas.getContext('2d', { alpha: false });

// Estado centralizado
const state = {
  d3Force: null,
  theme: 'dark',
  accessKey: '',
  isLoading: false,
  hasLoadedOnce: false,
  openMode: 'dblclick', // 'dblclick' | 'click'
  rawNodes: [],
  rawEdges: [],
  nodes: [],
  edges: [],
  nodeById: new Map(),
  adjacency: new Map(),
  positionMemory: new Map(),
  filters: {
    query: '',
    type: '',
    maturity: '',
    tag: '',
    hideOrphans: false,
  },
  hoveredId: null,
  selectedId: null,
  simulation: null,
  camera: {
    x: 0,
    y: 0,
    scale: 1,
    width: 0,
    height: 0,
    dpr: 1,
  },
  pointer: {
    activePointers: new Map(),
    draggedNode: null,
    isPanning: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    movedDist: 0,
    pinchStartDist: 0,
    pinchStartScale: 1,
  },
  needsRender: true,
  rafId: null,
  fitPending: false,
};

// --- Utilidades ---

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function hashString(str) {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

function getPalette() {
  return THEME_PALETTES[state.theme] || THEME_PALETTES.dark;
}

function getNodeColor(node) {
  const palette = getPalette();
  if (!node?.type) {
    return palette.untypedColor;
  }
  if (palette.typeColors[node.type]) {
    return palette.typeColors[node.type];
  }
  const idx = hashString(node.type) % palette.fallbackColors.length;
  return palette.fallbackColors[idx];
}

function safeOpenNotionUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      window.open(parsed.toString(), '_blank', 'noopener,noreferrer');
    }
  } catch {
    // URL inválida ignorada
  }
}

function readStorage(storage, key) {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(storage, key, value) {
  try {
    if (value === null || value === undefined || value === '') {
      storage.removeItem(key);
    } else {
      storage.setItem(key, value);
    }
  } catch {
    // Entornos embed sin acceso a storage
  }
}

// --- Tema (sistema + ?theme=dark|light + botón manual) ---

function applyTheme(nextTheme, { persist = false } = {}) {
  state.theme = nextTheme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', state.theme);
  if (persist) {
    writeStorage(localStorage, STORAGE_KEY_THEME, state.theme);
  }
  renderLegend();
  updateNodeCard();
  requestRender();
}

function initTheme() {
  const params = new URLSearchParams(window.location.search);
  const urlTheme = params.get('theme');
  const media = window.matchMedia('(prefers-color-scheme: dark)');

  if (urlTheme === 'dark' || urlTheme === 'light') {
    applyTheme(urlTheme, { persist: false });
  } else {
    const saved = readStorage(localStorage, STORAGE_KEY_THEME);
    if (saved === 'dark' || saved === 'light') {
      applyTheme(saved, { persist: false });
    } else {
      applyTheme(media.matches ? 'dark' : 'light', { persist: false });
    }
  }

  media.addEventListener?.('change', (ev) => {
    const paramsNow = new URLSearchParams(window.location.search);
    if (paramsNow.get('theme') || readStorage(localStorage, STORAGE_KEY_THEME)) {
      return;
    }
    applyTheme(ev.matches ? 'dark' : 'light', { persist: false });
  });
}

// --- Barra plegable y modo de apertura ---

function setTopbarCollapsed(collapsed, { persist = true } = {}) {
  dom.topbar.classList.toggle('hidden', collapsed);
  dom.collapsedPill.classList.toggle('hidden', !collapsed);
  if (persist) {
    writeStorage(localStorage, STORAGE_KEY_COLLAPSED, collapsed ? '1' : '0');
  }
}

function setOpenMode(mode, { persist = true } = {}) {
  state.openMode = mode === 'click' ? 'click' : 'dblclick';
  dom.openModeBtn.textContent =
    state.openMode === 'click' ? 'Abrir: Clic' : 'Abrir: Doble clic';
  dom.openModeBtn.classList.toggle('is-active', state.openMode === 'click');
  if (persist) {
    writeStorage(localStorage, STORAGE_KEY_OPEN_MODE, state.openMode);
  }
  updateNodeCard();
}

// --- Avisos y estados de interfaz ---

function showBanner(message, { isError = false, showRetry = true } = {}) {
  dom.bannerText.textContent = message;
  dom.statusBanner.classList.toggle('is-error', isError);
  dom.bannerRetry.classList.toggle('hidden', !showRetry);
  dom.statusBanner.classList.remove('hidden');
}

function hideBanner() {
  dom.statusBanner.classList.add('hidden');
}

function setLoading(loading) {
  state.isLoading = loading;
  dom.btnReload.classList.toggle('is-loading', loading);
  dom.btnReloadMini.classList.toggle('is-loading', loading);
  dom.btnReload.disabled = loading;
  dom.btnReloadMini.disabled = loading;
  dom.loadingIndicator.classList.toggle('hidden', !loading || state.hasLoadedOnce);
}

function showUnlockScreen(errorMessage = '') {
  dom.unlockOverlay.classList.remove('hidden');
  dom.emptyState.classList.add('hidden');
  if (errorMessage) {
    dom.unlockError.textContent = errorMessage;
    dom.unlockError.classList.remove('hidden');
  } else {
    dom.unlockError.classList.add('hidden');
  }
  setTimeout(() => dom.unlockKeyInput.focus(), 20);
}

function hideUnlockScreen() {
  dom.unlockOverlay.classList.add('hidden');
  dom.unlockError.classList.add('hidden');
}

function updateEmptyState() {
  if (!state.hasLoadedOnce) {
    dom.emptyState.classList.add('hidden');
    return;
  }

  if (state.rawNodes.length === 0) {
    dom.emptyTitle.textContent = 'Sin nodos todavía';
    dom.emptySubtitle.textContent =
      'Tu base de datos de Notion no tiene páginas activas. Añade nodos o pulsa recargar.';
    dom.emptyActionBtn.textContent = 'Recargar desde Notion';
    dom.emptyActionBtn.dataset.action = 'reload';
    dom.emptyState.classList.remove('hidden');
    return;
  }

  if (state.nodes.length === 0) {
    dom.emptyTitle.textContent = 'Sin coincidencias';
    dom.emptySubtitle.textContent =
      'Ningún nodo cumple con los filtros o la búsqueda actual.';
    dom.emptyActionBtn.textContent = 'Limpiar filtros';
    dom.emptyActionBtn.dataset.action = 'clear-filters';
    dom.emptyState.classList.remove('hidden');
    return;
  }

  dom.emptyState.classList.add('hidden');
}

function renderLegend() {
  const palette = getPalette();
  const types = Object.keys(palette.typeColors);
  dom.legendDots.textContent = '';

  for (const typeName of types) {
    const item = document.createElement('span');
    item.className = 'legend-item';
    const swatch = document.createElement('span');
    swatch.className = 'legend-swatch';
    swatch.style.backgroundColor = palette.typeColors[typeName];
    const label = document.createElement('span');
    label.textContent = typeName;
    item.append(swatch, label);
    dom.legendDots.append(item);
  }
}

function updateStatsHud() {
  const nVis = state.nodes.length;
  const eVis = state.edges.length;
  const nTot = state.rawNodes.length;

  dom.collapsedCount.textContent = `${nVis} · ${eVis}`;

  if (!state.hasLoadedOnce) {
    dom.hudStats.classList.add('hidden');
    return;
  }

  dom.hudStats.classList.remove('hidden');
  const nodeLabel = nVis === 1 ? 'nodo' : 'nodos';
  const edgeLabel = eVis === 1 ? 'enlace' : 'enlaces';
  const suffix = nVis !== nTot ? ` (de ${nTot})` : '';
  dom.statsText.textContent = `${nVis} ${nodeLabel}${suffix} · ${eVis} ${edgeLabel}`;
}

function updateNodeCard() {
  const focusId = state.hoveredId || state.selectedId;
  const node = focusId ? state.nodeById.get(focusId) : null;

  if (!node) {
    dom.nodeCard.classList.add('hidden');
    return;
  }

  dom.nodeCard.classList.remove('hidden');
  dom.nodeCardDot.style.backgroundColor = getNodeColor(node);
  dom.nodeCardTitle.textContent = node.title;
  dom.nodeCardClose.classList.toggle('hidden', state.selectedId !== node.id);

  dom.nodeCardMeta.textContent = '';
  const metaItems = [
    node.type || 'Sin tipo',
    node.maturity || null,
    `${node.degree} ${node.degree === 1 ? 'conexión' : 'conexiones'}`,
  ].filter(Boolean);

  for (const text of metaItems) {
    const pill = document.createElement('span');
    pill.className = 'meta-pill';
    pill.textContent = text;
    dom.nodeCardMeta.append(pill);
  }

  dom.nodeCardTags.textContent = '';
  for (const tag of node.tags || []) {
    const chip = document.createElement('span');
    chip.className = 'meta-pill';
    chip.textContent = `#${tag}`;
    dom.nodeCardTags.append(chip);
  }

  dom.nodeCardHint.textContent =
    state.openMode === 'click'
      ? 'Clic para abrir en Notion'
      : 'Clic: foco · Doble clic: abrir';
  dom.nodeCardOpen.dataset.url = node.url || '';
}

// --- Poblado dinámico de selects de filtro ---

function populateSelect(selectEl, defaultLabel, values, currentValue) {
  selectEl.textContent = '';
  const allOpt = document.createElement('option');
  allOpt.value = '';
  allOpt.textContent = defaultLabel;
  selectEl.append(allOpt);

  for (const val of values) {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = val;
    selectEl.append(opt);
  }

  if (values.includes(currentValue)) {
    selectEl.value = currentValue;
  } else {
    selectEl.value = '';
  }
}

function refreshFilterOptions() {
  const types = new Set();
  const maturities = new Set();
  const tags = new Set();

  for (const node of state.rawNodes) {
    if (node.type) types.add(node.type);
    if (node.maturity) maturities.add(node.maturity);
    for (const tag of node.tags || []) {
      tags.add(tag);
    }
  }

  const sortAlpha = (a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' });

  populateSelect(dom.filterType, 'Tipo: Todos', Array.from(types).sort(sortAlpha), state.filters.type);
  populateSelect(
    dom.filterMaturity,
    'Madurez: Todas',
    Array.from(maturities).sort(sortAlpha),
    state.filters.maturity
  );
  populateSelect(dom.filterTag, 'Etiqueta: Todas', Array.from(tags).sort(sortAlpha), state.filters.tag);

  state.filters.type = dom.filterType.value;
  state.filters.maturity = dom.filterMaturity.value;
  state.filters.tag = dom.filterTag.value;
}

// --- Carga de d3-force@3 (ESM directo) ---

async function loadD3Force() {
  if (state.d3Force) {
    return state.d3Force;
  }

  let lastErr = null;
  for (const url of D3_FORCE_CDNS) {
    try {
      const mod = await import(url);
      if (mod && typeof mod.forceSimulation === 'function') {
        state.d3Force = mod;
        return mod;
      }
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr || new Error('No se pudo cargar d3-force@3 desde el CDN.');
}

// --- Simulación de fuerzas (Barnes-Hut) y filtrado ---

function saveCurrentNodePositions() {
  for (const node of state.nodes) {
    if (Number.isFinite(node.x) && Number.isFinite(node.y)) {
      state.positionMemory.set(node.id, { x: node.x, y: node.y });
    }
  }
}

function rebuildSimulation({ refit = false } = {}) {
  saveCurrentNodePositions();

  if (state.simulation) {
    state.simulation.stop();
    state.simulation = null;
  }

  const queryNorm = normalizeText(state.filters.query.trim());

  // 1. Filtrado por búsqueda, tipo, madurez y etiqueta
  let filteredNodes = state.rawNodes.filter((node) => {
    if (state.filters.type && node.type !== state.filters.type) {
      return false;
    }
    if (state.filters.maturity && node.maturity !== state.filters.maturity) {
      return false;
    }
    if (state.filters.tag && !(node.tags || []).includes(state.filters.tag)) {
      return false;
    }
    if (queryNorm) {
      const haystack = normalizeText(
        [node.title, node.type, node.maturity, ...(node.tags || [])].filter(Boolean).join(' ')
      );
      if (!haystack.includes(queryNorm)) {
        return false;
      }
    }
    return true;
  });

  let keptIds = new Set(filteredNodes.map((n) => n.id));
  let filteredEdges = state.rawEdges.filter((e) => keptIds.has(e.source) && keptIds.has(e.target));

  // 2. Conteo de grado sobre el grafo filtrado y filtro opcional de huérfanos
  const degreeMap = new Map();
  for (const node of filteredNodes) {
    degreeMap.set(node.id, 0);
  }
  for (const edge of filteredEdges) {
    degreeMap.set(edge.source, (degreeMap.get(edge.source) || 0) + 1);
    degreeMap.set(edge.target, (degreeMap.get(edge.target) || 0) + 1);
  }

  if (state.filters.hideOrphans) {
    filteredNodes = filteredNodes.filter((n) => (degreeMap.get(n.id) || 0) > 0);
    keptIds = new Set(filteredNodes.map((n) => n.id));
    filteredEdges = filteredEdges.filter((e) => keptIds.has(e.source) && keptIds.has(e.target));
  }

  // 3. Construcción de objetos de simulación preservando posiciones previas
  const total = filteredNodes.length;
  const simNodes = filteredNodes.map((raw, idx) => {
    const degree = degreeMap.get(raw.id) || 0;
    const radius = Math.min(18, 6 + Math.sqrt(degree) * 2.5);
    const prev = state.positionMemory.get(raw.id);
    const angle = (idx / Math.max(1, total)) * Math.PI * 2;
    const spread = 24 + Math.sqrt(total) * 14;

    return {
      ...raw,
      degree,
      radius,
      x: prev ? prev.x : Math.cos(angle) * spread,
      y: prev ? prev.y : Math.sin(angle) * spread,
    };
  });

  const simEdges = filteredEdges.map((e) => ({
    source: e.source,
    target: e.target,
  }));

  // 4. Índices de adyacencia (foco local 1 salto)
  const nodeById = new Map();
  const adjacency = new Map();
  for (const node of simNodes) {
    nodeById.set(node.id, node);
    adjacency.set(node.id, new Set());
  }
  for (const edge of filteredEdges) {
    adjacency.get(edge.source)?.add(edge.target);
    adjacency.get(edge.target)?.add(edge.source);
  }

  state.nodes = simNodes;
  state.edges = simEdges;
  state.nodeById = nodeById;
  state.adjacency = adjacency;

  if (state.hoveredId && !nodeById.has(state.hoveredId)) {
    state.hoveredId = null;
  }
  if (state.selectedId && !nodeById.has(state.selectedId)) {
    state.selectedId = null;
  }

  updateStatsHud();
  updateNodeCard();
  updateEmptyState();

  // Caso límite: base de datos o filtro vacío -> no iniciar simulación
  if (simNodes.length === 0 || !state.d3Force) {
    requestRender();
    return;
  }

  const { forceSimulation, forceLink, forceManyBody, forceCenter, forceCollide, forceX, forceY } =
    state.d3Force;

  const simulation = forceSimulation(simNodes)
    .force(
      'link',
      forceLink(simEdges)
        .id((d) => d.id)
        .distance((link) => {
          const rA = typeof link.source === 'object' ? link.source.radius : 8;
          const rB = typeof link.target === 'object' ? link.target.radius : 8;
          return 58 + (rA + rB) * 1.35;
        })
        .strength(0.55)
    )
    .force(
      'charge',
      forceManyBody()
        .strength((d) => -185 - d.degree * 14)
        .theta(0.9) // Barnes-Hut
    )
    .force('center', forceCenter(0, 0))
    .force(
      'collide',
      forceCollide()
        .radius((d) => d.radius + 10)
        .iterations(2)
    );

  // Gravedad suave para evitar que nodos huérfanos se alejen indefinidamente
  if (typeof forceX === 'function' && typeof forceY === 'function') {
    simulation.force('x', forceX(0).strength(0.045)).force('y', forceY(0).strength(0.045));
  }

  // Precalentamiento rápido en la primera carga para presentar el grafo equilibrado al instante
  if (refit) {
    const warmupTicks = simNodes.length <= 150 ? 75 : 35;
    simulation.stop();
    for (let i = 0; i < warmupTicks; i++) {
      simulation.tick();
    }
    fitView();
    simulation.alpha(0.28).restart();
  }

  simulation.on('tick', () => {
    requestRender();
  });

  state.simulation = simulation;
  requestRender();
}

// --- Cámara y transformaciones de coordenadas ---

function resizeCanvas() {
  const rect = dom.canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));

  if (
    state.camera.width === width &&
    state.camera.height === height &&
    state.camera.dpr === dpr
  ) {
    return;
  }

  const hadSize = state.camera.width > 0 && state.camera.height > 0;
  if (!hadSize) {
    state.camera.x = width / 2;
    state.camera.y = height / 2;
  } else {
    state.camera.x += (width - state.camera.width) / 2;
    state.camera.y += (height - state.camera.height) / 2;
  }

  state.camera.width = width;
  state.camera.height = height;
  state.camera.dpr = dpr;

  dom.canvas.width = Math.round(width * dpr);
  dom.canvas.height = Math.round(height * dpr);

  if (state.fitPending && state.nodes.length > 0) {
    state.fitPending = false;
    fitView();
  }

  requestRender();
}

function screenToWorld(sx, sy) {
  return {
    x: (sx - state.camera.x) / state.camera.scale,
    y: (sy - state.camera.y) / state.camera.scale,
  };
}

function fitView() {
  const { width, height } = state.camera;
  if (state.nodes.length === 0) {
    state.camera.x = width / 2;
    state.camera.y = height / 2;
    state.camera.scale = 1;
    requestRender();
    return;
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const node of state.nodes) {
    const r = node.radius + 14;
    if (node.x - r < minX) minX = node.x - r;
    if (node.x + r > maxX) maxX = node.x + r;
    if (node.y - r < minY) minY = node.y - r;
    if (node.y + r > maxY) maxY = node.y + r;
  }

  const graphW = Math.max(80, maxX - minX);
  const graphH = Math.max(80, maxY - minY);
  const topPadding = dom.topbar.classList.contains('hidden') ? 48 : 88;
  const padX = Math.min(80, width * 0.12);
  const padY = Math.min(80, height * 0.14);
  const availW = Math.max(120, width - padX * 2);
  const availH = Math.max(120, height - topPadding - padY);

  const scale = Math.min(1.65, Math.max(0.22, Math.min(availW / graphW, availH / graphH)));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  state.camera.scale = scale;
  state.camera.x = width / 2 - centerX * scale;
  state.camera.y = (height + topPadding * 0.35) / 2 - centerY * scale;
  requestRender();
}

function hitTestNode(sx, sy) {
  if (state.nodes.length === 0) {
    return null;
  }
  const { x: wx, y: wy } = screenToWorld(sx, sy);
  const extraWorldPad = 6 / state.camera.scale;

  for (let i = state.nodes.length - 1; i >= 0; i--) {
    const node = state.nodes[i];
    const hitRadius = Math.max(node.radius + extraWorldPad, 10 / state.camera.scale);
    const dx = wx - node.x;
    const dy = wy - node.y;
    if (dx * dx + dy * dy <= hitRadius * hitRadius) {
      return node;
    }
  }
  return null;
}

// --- Renderizado 2D a 60 FPS en Canvas HiDPI ---

function truncateLabel(text, maxChars = 32) {
  if (!text || text.length <= maxChars) {
    return text || '';
  }
  return `${text.slice(0, maxChars - 1)}…`;
}

function draw() {
  state.needsRender = false;
  const { width, height, dpr, x: tx, y: ty, scale } = state.camera;
  const palette = getPalette();

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = palette.canvasBg;
  ctx.fillRect(0, 0, width, height);

  if (state.nodes.length === 0) {
    ctx.restore();
    return;
  }

  const focusId = state.hoveredId || state.selectedId;
  const focusNeighbors = focusId ? state.adjacency.get(focusId) || new Set() : null;
  const isFocusMode = Boolean(focusId);

  ctx.translate(tx, ty);
  ctx.scale(scale, scale);

  // 1. Aristas
  const baseEdgeWidth = Math.max(0.75, 1.15 / Math.sqrt(scale));
  const focusedEdgeWidth = Math.max(1.2, 1.85 / Math.sqrt(scale));

  if (!isFocusMode) {
    ctx.beginPath();
    ctx.strokeStyle = palette.edgeDefault;
    ctx.lineWidth = baseEdgeWidth;
    for (const edge of state.edges) {
      const s = typeof edge.source === 'object' ? edge.source : state.nodeById.get(edge.source);
      const t = typeof edge.target === 'object' ? edge.target : state.nodeById.get(edge.target);
      if (!s || !t) continue;
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(t.x, t.y);
    }
    ctx.stroke();
  } else {
    // Aristas atenuadas
    ctx.beginPath();
    ctx.strokeStyle = palette.edgeDimmed;
    ctx.lineWidth = baseEdgeWidth;
    for (const edge of state.edges) {
      const s = typeof edge.source === 'object' ? edge.source : state.nodeById.get(edge.source);
      const t = typeof edge.target === 'object' ? edge.target : state.nodeById.get(edge.target);
      if (!s || !t) continue;
      if (s.id === focusId || t.id === focusId) continue;
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(t.x, t.y);
    }
    ctx.stroke();

    // Aristas destacadas del vecindario de 1 salto
    ctx.beginPath();
    ctx.strokeStyle = palette.edgeFocused;
    ctx.lineWidth = focusedEdgeWidth;
    for (const edge of state.edges) {
      const s = typeof edge.source === 'object' ? edge.source : state.nodeById.get(edge.source);
      const t = typeof edge.target === 'object' ? edge.target : state.nodeById.get(edge.target);
      if (!s || !t) continue;
      if (s.id !== focusId && t.id !== focusId) continue;
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(t.x, t.y);
    }
    ctx.stroke();
  }

  // 2. Nodos
  for (const node of state.nodes) {
    const isFocused = node.id === focusId;
    const isNeighbor = isFocusMode && focusNeighbors.has(node.id);
    const dimmed = isFocusMode && !isFocused && !isNeighbor;

    ctx.save();
    ctx.globalAlpha = dimmed ? 0.14 : 1;

    // Anillo de madurez sutil
    if (node.maturity === 'Consolidado') {
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius + 2.4, 0, Math.PI * 2);
      ctx.strokeStyle = palette.ringConsolidado;
      ctx.lineWidth = 1.25 / Math.sqrt(scale);
      ctx.stroke();
    } else if (node.maturity === 'Contrastado') {
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius + 2.0, 0, Math.PI * 2);
      ctx.strokeStyle = palette.ringContrastado;
      ctx.lineWidth = 1 / Math.sqrt(scale);
      ctx.stroke();
    } else if (node.maturity === 'Borrador' && (scale >= 0.75 || isFocused || isNeighbor)) {
      ctx.beginPath();
      ctx.setLineDash([2.5, 2.5]);
      ctx.arc(node.x, node.y, node.radius + 2.2, 0, Math.PI * 2);
      ctx.strokeStyle = palette.ringBorrador;
      ctx.lineWidth = 1 / Math.sqrt(scale);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Cuerpo del nodo
    ctx.beginPath();
    ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
    ctx.fillStyle = getNodeColor(node);
    ctx.fill();

    // Aro de foco activo (hover o selección)
    if (isFocused) {
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius + 3.2, 0, Math.PI * 2);
      ctx.strokeStyle = palette.ringFocus;
      ctx.lineWidth = 2 / Math.sqrt(scale);
      ctx.stroke();
    }

    ctx.restore();
  }

  // 3. Etiquetas con nivel de detalle adaptativo (LOD)
  const fontSize = Math.max(9.5, Math.min(13.5, 11.5 / Math.pow(scale, 0.35)));
  ctx.font = `500 ${fontSize}px ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  const showAllLabels = state.nodes.length <= 45 ? scale >= 0.58 : scale >= 1.15;
  const showHubLabels = scale >= 0.42;

  for (const node of state.nodes) {
    const isFocused = node.id === focusId;
    const isNeighbor = isFocusMode && focusNeighbors.has(node.id);
    const shouldShow =
      isFocused ||
      isNeighbor ||
      (!isFocusMode && (showAllLabels || (showHubLabels && node.degree >= 3)));

    if (!shouldShow) {
      continue;
    }

    const label = truncateLabel(node.title, isFocused ? 46 : 28);
    const labelY = node.y + node.radius + 5;
    const metrics = ctx.measureText(label);
    const padX = 4;
    const padY = 2;
    const boxW = metrics.width + padX * 2;
    const boxH = fontSize + padY * 2;

    ctx.save();
    ctx.globalAlpha = isFocusMode && !isFocused && !isNeighbor ? 0.16 : 1;

    // Fondo sutil para máxima legibilidad sobre aristas
    ctx.fillStyle = palette.labelBackdrop;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(node.x - boxW / 2, labelY - padY, boxW, boxH, 4);
    } else {
      ctx.rect(node.x - boxW / 2, labelY - padY, boxW, boxH);
    }
    ctx.fill();

    ctx.fillStyle = palette.labelText;
    ctx.fillText(label, node.x, labelY);
    ctx.restore();
  }

  ctx.restore();
}

function renderLoop() {
  state.rafId = null;
  if (state.needsRender) {
    draw();
  }
}

function requestRender() {
  state.needsRender = true;
  if (state.rafId === null) {
    state.rafId = window.requestAnimationFrame(renderLoop);
  }
}

// --- Interacción nativa (zoom, paneo, arrastre, foco 1 salto y apertura) ---

function updateCanvasCursor() {
  dom.canvas.classList.toggle('is-panning', state.pointer.isPanning);
  dom.canvas.classList.toggle('is-dragging', Boolean(state.pointer.draggedNode));
  dom.canvas.classList.toggle(
    'is-hovering',
    Boolean(state.hoveredId) && !state.pointer.isPanning && !state.pointer.draggedNode
  );
}

function getCanvasOffset(event) {
  const rect = dom.canvas.getBoundingClientRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  };
}

function setupCanvasInteractions() {
  dom.canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      const { x: sx, y: sy } = getCanvasOffset(event);
      const zoomIntensity = event.ctrlKey ? 0.01 : 0.0016;
      const factor = Math.exp(-event.deltaY * zoomIntensity);
      const nextScale = Math.min(4.5, Math.max(0.15, state.camera.scale * factor));
      const ratio = nextScale / state.camera.scale;

      state.camera.x = sx - (sx - state.camera.x) * ratio;
      state.camera.y = sy - (sy - state.camera.y) * ratio;
      state.camera.scale = nextScale;
      requestRender();
    },
    { passive: false }
  );

  dom.canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 && event.pointerType === 'mouse') {
      return;
    }

    const pos = getCanvasOffset(event);
    state.pointer.activePointers.set(event.pointerId, pos);
    dom.canvas.setPointerCapture?.(event.pointerId);

    // Inicio de gesto pinch-zoom con 2 dedos
    if (state.pointer.activePointers.size === 2) {
      const [p1, p2] = Array.from(state.pointer.activePointers.values());
      state.pointer.draggedNode = null;
      state.pointer.isPanning = false;
      state.pointer.pinchStartDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      state.pointer.pinchStartScale = state.camera.scale;
      updateCanvasCursor();
      return;
    }

    state.pointer.startX = pos.x;
    state.pointer.startY = pos.y;
    state.pointer.lastX = pos.x;
    state.pointer.lastY = pos.y;
    state.pointer.movedDist = 0;

    const hit = hitTestNode(pos.x, pos.y);
    if (hit) {
      state.pointer.draggedNode = hit;
      state.pointer.isPanning = false;
      hit.fx = hit.x;
      hit.fy = hit.y;
      state.hoveredId = hit.id;
      updateNodeCard();
    } else {
      state.pointer.draggedNode = null;
      state.pointer.isPanning = true;
    }

    updateCanvasCursor();
    requestRender();
  });

  dom.canvas.addEventListener('pointermove', (event) => {
    const pos = getCanvasOffset(event);

    if (state.pointer.activePointers.has(event.pointerId)) {
      state.pointer.activePointers.set(event.pointerId, pos);
    }

    // Pinch-zoom táctil
    if (state.pointer.activePointers.size === 2) {
      const [p1, p2] = Array.from(state.pointer.activePointers.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      if (state.pointer.pinchStartDist > 0) {
        const midX = (p1.x + p2.x) / 2;
        const midY = (p1.y + p2.y) / 2;
        const nextScale = Math.min(
          4.5,
          Math.max(0.15, state.pointer.pinchStartScale * (dist / state.pointer.pinchStartDist))
        );
        const ratio = nextScale / state.camera.scale;
        state.camera.x = midX - (midX - state.camera.x) * ratio;
        state.camera.y = midY - (midY - state.camera.y) * ratio;
        state.camera.scale = nextScale;
        requestRender();
      }
      return;
    }

    // Arrastre de nodo
    if (state.pointer.draggedNode) {
      const dx = pos.x - state.pointer.lastX;
      const dy = pos.y - state.pointer.lastY;
      state.pointer.movedDist += Math.hypot(dx, dy);
      state.pointer.lastX = pos.x;
      state.pointer.lastY = pos.y;

      const world = screenToWorld(pos.x, pos.y);
      state.pointer.draggedNode.fx = world.x;
      state.pointer.draggedNode.fy = world.y;

      if (state.simulation && state.pointer.movedDist > 2) {
        state.simulation.alphaTarget(0.28).restart();
      }
      requestRender();
      return;
    }

    // Paneo del lienzo
    if (state.pointer.isPanning) {
      const dx = pos.x - state.pointer.lastX;
      const dy = pos.y - state.pointer.lastY;
      state.pointer.movedDist += Math.hypot(dx, dy);
      state.pointer.lastX = pos.x;
      state.pointer.lastY = pos.y;

      state.camera.x += dx;
      state.camera.y += dy;
      requestRender();
      return;
    }

    // Hit-testing en reposo (foco 1 salto al pasar cursor)
    const hit = hitTestNode(pos.x, pos.y);
    const nextHoverId = hit ? hit.id : null;
    if (nextHoverId !== state.hoveredId) {
      state.hoveredId = nextHoverId;
      updateCanvasCursor();
      updateNodeCard();
      requestRender();
    }
  });

  function handlePointerRelease(event) {
    state.pointer.activePointers.delete(event.pointerId);
    const wasClick = state.pointer.movedDist < 5;
    const dragged = state.pointer.draggedNode;
    const wasPanning = state.pointer.isPanning;

    if (dragged) {
      dragged.fx = null;
      dragged.fy = null;
      if (state.simulation) {
        state.simulation.alphaTarget(0);
      }
    }

    state.pointer.draggedNode = null;
    state.pointer.isPanning = false;
    state.pointer.pinchStartDist = 0;

    if (wasClick) {
      if (dragged) {
        if (state.openMode === 'click') {
          state.selectedId = dragged.id;
          safeOpenNotionUrl(dragged.url);
        } else {
          state.selectedId = state.selectedId === dragged.id ? null : dragged.id;
        }
        updateNodeCard();
      } else if (wasPanning && state.selectedId !== null) {
        state.selectedId = null;
        updateNodeCard();
      }
    }

    updateCanvasCursor();
    requestRender();
  }

  dom.canvas.addEventListener('pointerup', handlePointerRelease);
  dom.canvas.addEventListener('pointercancel', handlePointerRelease);

  dom.canvas.addEventListener('pointerleave', () => {
    if (!state.pointer.draggedNode && state.hoveredId !== null) {
      state.hoveredId = null;
      updateCanvasCursor();
      updateNodeCard();
      requestRender();
    }
  });

  dom.canvas.addEventListener('dblclick', (event) => {
    const pos = getCanvasOffset(event);
    const hit = hitTestNode(pos.x, pos.y);
    if (!hit) {
      fitView();
      return;
    }
    state.selectedId = hit.id;
    updateNodeCard();
    if (state.openMode === 'dblclick') {
      safeOpenNotionUrl(hit.url);
    }
  });
}

// --- Sincronización contra /api/graph (nunca contra api.notion.com) ---

async function fetchGraph({ forceRefresh = false } = {}) {
  if (!state.accessKey) {
    showUnlockScreen();
    return;
  }

  setLoading(true);

  const endpoint = forceRefresh ? '/api/graph?refresh=1' : '/api/graph';

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        'X-Graph-Key': state.accessKey,
        Accept: 'application/json',
      },
      cache: forceRefresh ? 'no-store' : 'default',
    });

    if (response.status === 401) {
      writeStorage(sessionStorage, SESSION_KEY_ACCESS, '');
      state.accessKey = '';
      setLoading(false);
      showUnlockScreen('Clave inválida o rechazada por el servidor.');
      return;
    }

    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      const msg =
        payload && typeof payload.message === 'string'
          ? payload.message
          : `Error temporal al obtener el grafo (HTTP ${response.status}).`;
      setLoading(false);
      showBanner(msg, { isError: true, showRetry: true });
      return;
    }

    hideUnlockScreen();

    const nodes = Array.isArray(payload?.nodes) ? payload.nodes : [];
    const edges = Array.isArray(payload?.edges) ? payload.edges : [];
    const isInitialLoad = !state.hasLoadedOnce;

    if (nodes.length > 0 && !state.d3Force) {
      try {
        await loadD3Force();
      } catch {
        setLoading(false);
        showBanner(
          'No se pudo cargar d3-force@3 desde el CDN (revisa tu conexión a Internet para simular el grafo).',
          { isError: true, showRetry: true }
        );
        return;
      }
    }

    const isStale = response.headers.get('x-graph-stale') === '1';
    if (isStale) {
      showBanner(
        'Notion no respondió temporalmente; mostrando la última copia en caché.',
        { isError: false, showRetry: true }
      );
    } else {
      hideBanner();
    }

    state.rawNodes = nodes;
    state.rawEdges = edges;
    state.hasLoadedOnce = true;

    refreshFilterOptions();
    rebuildSimulation({ refit: isInitialLoad });
  } catch {
    showBanner(
      'No se pudo conectar con el servidor local (/api/graph). Comprueba que esté en ejecución e inténtalo de nuevo.',
      { isError: true, showRetry: true }
    );
  } finally {
    setLoading(false);
  }
}

// --- Eventos de controles UI y atajos ---

function clearFilters() {
  state.filters.query = '';
  state.filters.type = '';
  state.filters.maturity = '';
  state.filters.tag = '';
  state.filters.hideOrphans = false;

  dom.searchInput.value = '';
  dom.searchClear.classList.add('hidden');
  dom.filterType.value = '';
  dom.filterMaturity.value = '';
  dom.filterTag.value = '';
  dom.toggleOrphans.setAttribute('aria-pressed', 'false');

  rebuildSimulation({ refit: true });
}

function bindUiEvents() {
  dom.searchInput.addEventListener('input', () => {
    state.filters.query = dom.searchInput.value;
    dom.searchClear.classList.toggle('hidden', state.filters.query.length === 0);
    rebuildSimulation({ refit: false });
  });

  dom.searchClear.addEventListener('click', () => {
    state.filters.query = '';
    dom.searchInput.value = '';
    dom.searchClear.classList.add('hidden');
    rebuildSimulation({ refit: false });
    dom.searchInput.focus();
  });

  dom.filterType.addEventListener('change', () => {
    state.filters.type = dom.filterType.value;
    rebuildSimulation({ refit: false });
  });

  dom.filterMaturity.addEventListener('change', () => {
    state.filters.maturity = dom.filterMaturity.value;
    rebuildSimulation({ refit: false });
  });

  dom.filterTag.addEventListener('change', () => {
    state.filters.tag = dom.filterTag.value;
    rebuildSimulation({ refit: false });
  });

  dom.toggleOrphans.addEventListener('click', () => {
    state.filters.hideOrphans = !state.filters.hideOrphans;
    dom.toggleOrphans.setAttribute('aria-pressed', String(state.filters.hideOrphans));
    rebuildSimulation({ refit: false });
  });

  dom.openModeBtn.addEventListener('click', () => {
    setOpenMode(state.openMode === 'click' ? 'dblclick' : 'click');
  });

  dom.btnFit.addEventListener('click', () => fitView());

  const handleManualReload = () => fetchGraph({ forceRefresh: true });
  dom.btnReload.addEventListener('click', handleManualReload);
  dom.btnReloadMini.addEventListener('click', handleManualReload);
  dom.bannerRetry.addEventListener('click', handleManualReload);

  const handleToggleTheme = () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark', { persist: true });
  };
  dom.btnTheme.addEventListener('click', handleToggleTheme);
  dom.btnThemeMini.addEventListener('click', handleToggleTheme);

  dom.btnCollapse.addEventListener('click', () => setTopbarCollapsed(true));
  dom.btnExpand.addEventListener('click', () => setTopbarCollapsed(false));

  dom.bannerClose.addEventListener('click', () => hideBanner());

  dom.emptyActionBtn.addEventListener('click', () => {
    if (dom.emptyActionBtn.dataset.action === 'clear-filters') {
      clearFilters();
    } else {
      fetchGraph({ forceRefresh: true });
    }
  });

  dom.nodeCardClose.addEventListener('click', () => {
    state.selectedId = null;
    updateNodeCard();
    requestRender();
  });

  dom.nodeCardOpen.addEventListener('click', () => {
    safeOpenNotionUrl(dom.nodeCardOpen.dataset.url);
  });

  dom.unlockForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const entered = dom.unlockKeyInput.value.trim();
    if (!entered) {
      dom.unlockError.textContent = 'Introduce una clave válida.';
      dom.unlockError.classList.remove('hidden');
      return;
    }
    state.accessKey = entered;
    writeStorage(sessionStorage, SESSION_KEY_ACCESS, entered);
    dom.unlockKeyInput.value = '';
    fetchGraph({ forceRefresh: false });
  });

  window.addEventListener('keydown', (event) => {
    const tag = document.activeElement?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (event.key === '/' && !isTyping && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      if (dom.topbar.classList.contains('hidden')) {
        setTopbarCollapsed(false, { persist: false });
      }
      dom.searchInput.focus();
      return;
    }

    if (event.key === 'Escape') {
      if (isTyping && document.activeElement === dom.searchInput) {
        dom.searchInput.blur();
      }
      if (state.selectedId) {
        state.selectedId = null;
        updateNodeCard();
        requestRender();
      }
      return;
    }

    if ((event.key === 'r' || event.key === 'R') && !isTyping && !event.metaKey && !event.ctrlKey) {
      fitView();
    }
  });
}

// --- Arranque ---

function bootstrap() {
  initTheme();
  renderLegend();

  const savedOpenMode = readStorage(localStorage, STORAGE_KEY_OPEN_MODE);
  setOpenMode(savedOpenMode === 'click' ? 'click' : 'dblclick', { persist: false });

  const savedCollapsed = readStorage(localStorage, STORAGE_KEY_COLLAPSED) === '1';
  setTopbarCollapsed(savedCollapsed, { persist: false });

  const resizeObserver = new ResizeObserver(() => resizeCanvas());
  resizeObserver.observe(dom.canvas);
  resizeCanvas();

  setupCanvasInteractions();
  bindUiEvents();

  // Resolver clave de acceso desde ?key= o sessionStorage (nunca en código ni en Notion)
  const params = new URLSearchParams(window.location.search);
  const urlKey = params.get('key')?.trim() || '';
  const sessionKey = readStorage(sessionStorage, SESSION_KEY_ACCESS)?.trim() || '';
  state.accessKey = urlKey || sessionKey;

  if (urlKey) {
    writeStorage(sessionStorage, SESSION_KEY_ACCESS, urlKey);
  }

  if (!state.accessKey) {
    showUnlockScreen();
  } else {
    fetchGraph({ forceRefresh: false });
  }
}

bootstrap();
