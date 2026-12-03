import { createForceSimulation } from './force-engine.js';
import { BrainStorageClient } from './storage.js';

const STORAGE_KEY_THEME = 'second-brain.theme';
const STORAGE_KEY_OPEN_MODE = 'second-brain.openMode';
const STORAGE_KEY_COLLAPSED = 'second-brain.topbarCollapsed';

const THEME_PALETTES = Object.freeze({
  dark: {
    canvasBg: '#191919',
    edgeDefault: 'rgba(255, 255, 255, 0.16)',
    edgeFocused: 'rgba(255, 255, 255, 0.65)',
    edgeDimmed: 'rgba(255, 255, 255, 0.04)',
    labelText: 'rgba(255, 255, 255, 0.89)',
    labelBackdrop: 'rgba(25, 25, 25, 0.84)',
    ringFocus: '#FFFFFF',
    ringConsolidado: 'rgba(255, 255, 255, 0.54)',
    ringContrastado: 'rgba(255, 255, 255, 0.25)',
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
    edgeFocused: 'rgba(55, 53, 47, 0.65)',
    edgeDimmed: 'rgba(55, 53, 47, 0.045)',
    labelText: '#37352F',
    labelBackdrop: 'rgba(255, 255, 255, 0.88)',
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

const dom = {
  viewport: document.getElementById('viewport'),
  canvas: document.getElementById('graph-canvas'),
  topbar: document.getElementById('topbar'),
  collapsedPill: document.getElementById('collapsed-pill'),
  collapsedCount: document.getElementById('collapsed-count'),
  btnNewNode: document.getElementById('btn-new-node'),
  btnNewNodeMini: document.getElementById('btn-new-node-mini'),
  searchInput: document.getElementById('search-input'),
  searchClear: document.getElementById('search-clear'),
  filterType: document.getElementById('filter-type'),
  filterMaturity: document.getElementById('filter-maturity'),
  filterTag: document.getElementById('filter-tag'),
  toggleOrphans: document.getElementById('toggle-orphans'),
  openModeBtn: document.getElementById('open-mode-btn'),
  btnDataMenu: document.getElementById('btn-data-menu'),
  dataMenu: document.getElementById('data-menu'),
  menuExport: document.getElementById('menu-export'),
  menuImport: document.getElementById('menu-import'),
  menuReset: document.getElementById('menu-reset'),
  importFileInput: document.getElementById('import-file-input'),
  btnFit: document.getElementById('btn-fit'),
  btnTheme: document.getElementById('btn-theme'),
  btnThemeMini: document.getElementById('btn-theme-mini'),
  btnCollapse: document.getElementById('btn-collapse'),
  btnExpand: document.getElementById('btn-expand'),
  statusBanner: document.getElementById('status-banner'),
  bannerText: document.getElementById('banner-text'),
  bannerClose: document.getElementById('banner-close'),
  emptyState: document.getElementById('empty-state'),
  emptyTitle: document.getElementById('empty-title'),
  emptySubtitle: document.getElementById('empty-subtitle'),
  emptyActionBtn: document.getElementById('empty-action-btn'),
  storageBadge: document.getElementById('storage-badge'),
  statsText: document.getElementById('stats-text'),
  legendDots: document.getElementById('legend-dots'),
  nodeCard: document.getElementById('node-card'),
  nodeCardDot: document.getElementById('node-card-dot'),
  nodeCardTitle: document.getElementById('node-card-title'),
  nodeCardClose: document.getElementById('node-card-close'),
  nodeCardMeta: document.getElementById('node-card-meta'),
  nodeCardTags: document.getElementById('node-card-tags'),
  nodeCardExcerpt: document.getElementById('node-card-excerpt'),
  nodeCardHint: document.getElementById('node-card-hint'),
  nodeCardOpen: document.getElementById('node-card-open'),
  noteDrawer: document.getElementById('note-drawer'),
  drawerDot: document.getElementById('drawer-dot'),
  saveStatus: document.getElementById('save-status'),
  drawerFocusBtn: document.getElementById('drawer-focus-btn'),
  drawerDeleteBtn: document.getElementById('drawer-delete-btn'),
  drawerCloseBtn: document.getElementById('drawer-close-btn'),
  editorTitle: document.getElementById('editor-title'),
  editorType: document.getElementById('editor-type'),
  editorMaturity: document.getElementById('editor-maturity'),
  editorTagsList: document.getElementById('editor-tags-list'),
  editorTagInput: document.getElementById('editor-tag-input'),
  editorTagAdd: document.getElementById('editor-tag-add'),
  allTagsDatalist: document.getElementById('all-tags-datalist'),
  tabWrite: document.getElementById('tab-write'),
  tabPreview: document.getElementById('tab-preview'),
  editorContent: document.getElementById('editor-content'),
  editorPreview: document.getElementById('editor-preview'),
  wikilinkSyncBar: document.getElementById('wikilink-sync-bar'),
  wikilinkSyncText: document.getElementById('wikilink-sync-text'),
  wikilinkSyncBtn: document.getElementById('wikilink-sync-btn'),
  connectionsCount: document.getElementById('connections-count'),
  editorConnectionsList: document.getElementById('editor-connections-list'),
  connectionSearchInput: document.getElementById('connection-search-input'),
  connectableNodesDatalist: document.getElementById('connectable-nodes-datalist'),
  connectionAddBtn: document.getElementById('connection-add-btn'),
  editorTimestamps: document.getElementById('editor-timestamps'),
};

const ctx = dom.canvas.getContext('2d', { alpha: false });
const storage = new BrainStorageClient();

const state = {
  theme: 'dark',
  openMode: 'dblclick', // 'dblclick' | 'click'
  rawNodes: [],
  rawEdges: [],
  rawNodeById: new Map(),
  rawAdjacency: new Map(),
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
  editingId: null,
  editorTab: 'write', // 'write' | 'preview'
  deleteConfirmArmed: false,
  saveTimer: null,
  toastTimer: null,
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
    lastX: 0,
    lastY: 0,
    movedDist: 0,
    pinchStartDist: 0,
    pinchStartScale: 1,
  },
  needsRender: true,
  rafId: null,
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
  if (!node?.type) return palette.untypedColor;
  if (palette.typeColors[node.type]) return palette.typeColors[node.type];
  return palette.fallbackColors[hashString(node.type) % palette.fallbackColors.length];
}

function readLocal(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocal(key, val) {
  try {
    localStorage.setItem(key, val);
  } catch {
    // Ignorar
  }
}

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function showBanner(message, { variant = 'info', autoHideMs = 3400 } = {}) {
  clearTimeout(state.toastTimer);
  dom.bannerText.textContent = message;
  dom.statusBanner.classList.remove('is-warn', 'is-error', 'hidden');
  if (variant === 'warn') dom.statusBanner.classList.add('is-warn');
  if (variant === 'error') dom.statusBanner.classList.add('is-error');
  if (autoHideMs > 0) {
    state.toastTimer = setTimeout(() => dom.statusBanner.classList.add('hidden'), autoHideMs);
  }
}

function hideBanner() {
  clearTimeout(state.toastTimer);
  dom.statusBanner.classList.add('hidden');
}

function setSaveStatus(text, mode = 'idle') {
  dom.saveStatus.textContent = text;
  dom.saveStatus.classList.toggle('is-saving', mode === 'saving');
  dom.saveStatus.classList.toggle('is-error', mode === 'error');
}

// --- Tema, barra plegable y preferencias ---

function applyTheme(nextTheme, { persist = false } = {}) {
  state.theme = nextTheme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', state.theme);
  if (persist) writeLocal(STORAGE_KEY_THEME, state.theme);
  renderLegend();
  updateNodeCard();
  if (state.editingId) {
    const node = state.rawNodeById.get(state.editingId);
    if (node) dom.drawerDot.style.backgroundColor = getNodeColor(node);
  }
  requestRender();
}

function initTheme() {
  const params = new URLSearchParams(window.location.search);
  const urlTheme = params.get('theme');
  const media = window.matchMedia('(prefers-color-scheme: dark)');

  if (urlTheme === 'dark' || urlTheme === 'light') {
    applyTheme(urlTheme);
  } else {
    const saved = readLocal(STORAGE_KEY_THEME);
    if (saved === 'dark' || saved === 'light') {
      applyTheme(saved);
    } else {
      applyTheme(media.matches ? 'dark' : 'light');
    }
  }

  media.addEventListener?.('change', (ev) => {
    const urlNow = new URLSearchParams(window.location.search).get('theme');
    if (urlNow || readLocal(STORAGE_KEY_THEME)) return;
    applyTheme(ev.matches ? 'dark' : 'light');
  });
}

function setTopbarCollapsed(collapsed, { persist = true } = {}) {
  dom.topbar.classList.toggle('hidden', collapsed);
  dom.collapsedPill.classList.toggle('hidden', !collapsed);
  if (persist) writeLocal(STORAGE_KEY_COLLAPSED, collapsed ? '1' : '0');
}

function setOpenMode(mode, { persist = true } = {}) {
  state.openMode = mode === 'click' ? 'click' : 'dblclick';
  dom.openModeBtn.textContent = state.openMode === 'click' ? 'Abrir: Clic' : 'Abrir: Doble clic';
  dom.openModeBtn.classList.toggle('is-active', state.openMode === 'click');
  if (persist) writeLocal(STORAGE_KEY_OPEN_MODE, state.openMode);
  updateNodeCard();
}

// --- Índice de datos, filtros y simulación Barnes-Hut ---

function ingestGraph(graph, { refit = false, reheat = true } = {}) {
  state.rawNodes = Array.isArray(graph?.nodes) ? graph.nodes : [];
  state.rawEdges = Array.isArray(graph?.edges) ? graph.edges : [];

  const rawMap = new Map();
  const rawAdj = new Map();
  for (const node of state.rawNodes) {
    rawMap.set(node.id, node);
    rawAdj.set(node.id, new Set());
  }
  for (const edge of state.rawEdges) {
    rawAdj.get(edge.source)?.add(edge.target);
    rawAdj.get(edge.target)?.add(edge.source);
  }
  state.rawNodeById = rawMap;
  state.rawAdjacency = rawAdj;

  refreshFilterOptions();
  rebuildSimulation({ refit, reheat });

  if (state.editingId) {
    if (rawMap.has(state.editingId)) {
      syncDrawerDynamicLists();
    } else {
      closeDrawer();
    }
  }
}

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

  selectEl.value = values.includes(currentValue) ? currentValue : '';
}

function refreshFilterOptions() {
  const types = new Set();
  const maturities = new Set();
  const tags = new Set();

  for (const node of state.rawNodes) {
    if (node.type) types.add(node.type);
    if (node.maturity) maturities.add(node.maturity);
    for (const tag of node.tags || []) tags.add(tag);
  }

  const sortEs = (a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' });
  const sortedTags = Array.from(tags).sort(sortEs);

  populateSelect(dom.filterType, 'Tipo: Todos', Array.from(types).sort(sortEs), state.filters.type);
  populateSelect(
    dom.filterMaturity,
    'Madurez: Todas',
    Array.from(maturities).sort(sortEs),
    state.filters.maturity
  );
  populateSelect(dom.filterTag, 'Etiqueta: Todas', sortedTags, state.filters.tag);

  state.filters.type = dom.filterType.value;
  state.filters.maturity = dom.filterMaturity.value;
  state.filters.tag = dom.filterTag.value;

  // Autocompletado global de etiquetas en el editor
  dom.allTagsDatalist.textContent = '';
  for (const tag of sortedTags) {
    const opt = document.createElement('option');
    opt.value = tag;
    dom.allTagsDatalist.append(opt);
  }
}

function saveCurrentNodePositions() {
  for (const node of state.nodes) {
    if (Number.isFinite(node.x) && Number.isFinite(node.y)) {
      state.positionMemory.set(node.id, { x: node.x, y: node.y });
    }
  }
}

function rebuildSimulation({ refit = false, reheat = true } = {}) {
  saveCurrentNodePositions();

  if (state.simulation) {
    state.simulation.stop();
    state.simulation = null;
  }

  const queryNorm = normalizeText(state.filters.query.trim());

  let filteredNodes = state.rawNodes.filter((node) => {
    if (state.filters.type && node.type !== state.filters.type) return false;
    if (state.filters.maturity && node.maturity !== state.filters.maturity) return false;
    if (state.filters.tag && !(node.tags || []).includes(state.filters.tag)) return false;
    if (queryNorm) {
      const haystack = normalizeText(
        [node.title, node.content, node.type, node.maturity, ...(node.tags || [])]
          .filter(Boolean)
          .join(' ')
      );
      if (!haystack.includes(queryNorm)) return false;
    }
    return true;
  });

  let keptIds = new Set(filteredNodes.map((n) => n.id));
  let filteredEdges = state.rawEdges.filter((e) => keptIds.has(e.source) && keptIds.has(e.target));

  const degreeMap = new Map();
  for (const node of filteredNodes) degreeMap.set(node.id, 0);
  for (const edge of filteredEdges) {
    degreeMap.set(edge.source, (degreeMap.get(edge.source) || 0) + 1);
    degreeMap.set(edge.target, (degreeMap.get(edge.target) || 0) + 1);
  }

  if (state.filters.hideOrphans) {
    filteredNodes = filteredNodes.filter((n) => (degreeMap.get(n.id) || 0) > 0);
    keptIds = new Set(filteredNodes.map((n) => n.id));
    filteredEdges = filteredEdges.filter((e) => keptIds.has(e.source) && keptIds.has(e.target));
  }

  const total = filteredNodes.length;
  const simNodes = filteredNodes.map((raw, idx) => {
    const degree = degreeMap.get(raw.id) || 0;
    const radius = Math.min(18, 6.5 + Math.sqrt(degree) * 2.5);
    const prev = state.positionMemory.get(raw.id);
    const angle = (idx / Math.max(1, total)) * Math.PI * 2;
    const spread = 28 + Math.sqrt(total) * 16;

    return {
      ...raw,
      degree,
      radius,
      x: prev ? prev.x : Math.cos(angle) * spread,
      y: prev ? prev.y : Math.sin(angle) * spread,
    };
  });

  const simEdges = filteredEdges.map((e) => ({ source: e.source, target: e.target }));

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

  if (state.hoveredId && !nodeById.has(state.hoveredId)) state.hoveredId = null;
  if (state.selectedId && !nodeById.has(state.selectedId)) state.selectedId = null;

  updateStatsHud();
  updateNodeCard();
  updateEmptyState();

  if (simNodes.length === 0) {
    requestRender();
    return;
  }

  const simulation = createForceSimulation(simNodes, simEdges, { theta: 0.9 });

  if (refit) {
    const warmup = simNodes.length <= 150 ? 80 : 35;
    simulation.tick(warmup);
    fitView();
    simulation.alpha(0.3).onTick(requestRender).start();
  } else if (reheat) {
    simulation.alpha(0.32).onTick(requestRender).start();
  } else {
    simulation.alpha(0.02).onTick(requestRender);
  }

  state.simulation = simulation;
  requestRender();
}

// --- HUD, leyenda y tarjeta de vista rápida ---

function renderLegend() {
  const palette = getPalette();
  dom.legendDots.textContent = '';
  for (const typeName of Object.keys(palette.typeColors)) {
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
  const nodeLabel = nVis === 1 ? 'nodo' : 'nodos';
  const edgeLabel = eVis === 1 ? 'enlace' : 'enlaces';
  const suffix = nVis !== nTot ? ` (de ${nTot})` : '';
  dom.statsText.textContent = `${nVis} ${nodeLabel}${suffix} · ${eVis} ${edgeLabel}`;
}

function updateEmptyState() {
  if (state.rawNodes.length === 0) {
    dom.emptyTitle.textContent = 'Tu Segundo Cerebro está vacío';
    dom.emptySubtitle.textContent =
      'Crea tu primer nodo para empezar a construir tu red de conocimiento local.';
    dom.emptyActionBtn.textContent = '+ Crear primer nodo';
    dom.emptyActionBtn.dataset.action = 'create';
    dom.emptyState.classList.remove('hidden');
    return;
  }

  if (state.nodes.length === 0) {
    dom.emptyTitle.textContent = 'Sin coincidencias';
    dom.emptySubtitle.textContent = 'Ningún nodo coincide con los filtros o la búsqueda actual.';
    dom.emptyActionBtn.textContent = 'Limpiar filtros';
    dom.emptyActionBtn.dataset.action = 'clear-filters';
    dom.emptyState.classList.remove('hidden');
    return;
  }

  dom.emptyState.classList.add('hidden');
}

function updateNodeCard() {
  if (state.editingId) {
    dom.nodeCard.classList.add('hidden');
    return;
  }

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

  const excerpt = (node.content || '')
    .replace(/[#>*_`]/g, '')
    .replace(/\[\[([^[\]]+)\]\]/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  dom.nodeCardExcerpt.textContent = excerpt;

  dom.nodeCardHint.textContent =
    state.openMode === 'click'
      ? 'Clic: editar · Shift+clic: conectar'
      : 'Doble clic: editar · Shift+clic: conectar';
  dom.nodeCardOpen.dataset.nodeId = node.id;
}

// --- Cámara y Canvas 2D HiDPI ---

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
  requestRender();
}

function getEffectiveViewportWidth() {
  const drawerOpen = Boolean(state.editingId) && state.camera.width > 720;
  return drawerOpen ? Math.max(200, state.camera.width - 456) : state.camera.width;
}

function screenToWorld(sx, sy) {
  return {
    x: (sx - state.camera.x) / state.camera.scale,
    y: (sy - state.camera.y) / state.camera.scale,
  };
}

function fitView() {
  const effW = getEffectiveViewportWidth();
  const height = state.camera.height || 600;
  if (state.nodes.length === 0) {
    state.camera.x = effW / 2;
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

  const graphW = Math.max(90, maxX - minX);
  const graphH = Math.max(90, maxY - minY);
  const topPad = dom.topbar.classList.contains('hidden') ? 48 : 84;
  const padX = Math.min(72, effW * 0.12);
  const padY = Math.min(72, height * 0.14);
  const availW = Math.max(120, effW - padX * 2);
  const availH = Math.max(120, height - topPad - padY);

  const scale = Math.min(1.65, Math.max(0.22, Math.min(availW / graphW, availH / graphH)));
  state.camera.scale = scale;
  state.camera.x = effW / 2 - ((minX + maxX) / 2) * scale;
  state.camera.y = (height + topPad * 0.35) / 2 - ((minY + maxY) / 2) * scale;
  requestRender();
}

function centerOnNode(nodeId) {
  const node = state.nodeById.get(nodeId);
  if (!node) return;
  const effW = getEffectiveViewportWidth();
  const height = state.camera.height || 600;
  const targetScale = Math.max(state.camera.scale, 1.05);
  state.camera.scale = targetScale;
  state.camera.x = effW / 2 - node.x * targetScale;
  state.camera.y = height / 2 - node.y * targetScale;
  requestRender();
}

function hitTestNode(sx, sy) {
  if (state.nodes.length === 0) return null;
  const { x: wx, y: wy } = screenToWorld(sx, sy);
  const pad = 6 / state.camera.scale;

  for (let i = state.nodes.length - 1; i >= 0; i--) {
    const node = state.nodes[i];
    const hitRadius = Math.max(node.radius + pad, 10 / state.camera.scale);
    const dx = wx - node.x;
    const dy = wy - node.y;
    if (dx * dx + dy * dy <= hitRadius * hitRadius) {
      return node;
    }
  }
  return null;
}

function truncateLabel(text, maxChars = 30) {
  if (!text || text.length <= maxChars) return text || '';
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

  const focusId = state.hoveredId || state.editingId || state.selectedId;
  const focusNeighbors = focusId ? state.adjacency.get(focusId) || new Set() : null;
  const isFocusMode = Boolean(focusId);

  ctx.translate(tx, ty);
  ctx.scale(scale, scale);

  // 1. Aristas
  const baseEdgeW = Math.max(0.75, 1.15 / Math.sqrt(scale));
  const focusEdgeW = Math.max(1.25, 1.9 / Math.sqrt(scale));

  if (!isFocusMode) {
    ctx.beginPath();
    ctx.strokeStyle = palette.edgeDefault;
    ctx.lineWidth = baseEdgeW;
    for (const edge of state.edges) {
      const s = typeof edge.source === 'object' ? edge.source : state.nodeById.get(edge.source);
      const t = typeof edge.target === 'object' ? edge.target : state.nodeById.get(edge.target);
      if (!s || !t) continue;
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(t.x, t.y);
    }
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.strokeStyle = palette.edgeDimmed;
    ctx.lineWidth = baseEdgeW;
    for (const edge of state.edges) {
      const s = typeof edge.source === 'object' ? edge.source : state.nodeById.get(edge.source);
      const t = typeof edge.target === 'object' ? edge.target : state.nodeById.get(edge.target);
      if (!s || !t || s.id === focusId || t.id === focusId) continue;
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(t.x, t.y);
    }
    ctx.stroke();

    ctx.beginPath();
    ctx.strokeStyle = palette.edgeFocused;
    ctx.lineWidth = focusEdgeW;
    for (const edge of state.edges) {
      const s = typeof edge.source === 'object' ? edge.source : state.nodeById.get(edge.source);
      const t = typeof edge.target === 'object' ? edge.target : state.nodeById.get(edge.target);
      if (!s || !t || (s.id !== focusId && t.id !== focusId)) continue;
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

    if (node.maturity === 'Consolidado') {
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius + 2.4, 0, Math.PI * 2);
      ctx.strokeStyle = palette.ringConsolidado;
      ctx.lineWidth = 1.25 / Math.sqrt(scale);
      ctx.stroke();
    } else if (node.maturity === 'Contrastado') {
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius + 2, 0, Math.PI * 2);
      ctx.strokeStyle = palette.ringContrastado;
      ctx.lineWidth = 1 / Math.sqrt(scale);
      ctx.stroke();
    } else if (node.maturity === 'Borrador' && (scale >= 0.72 || isFocused || isNeighbor)) {
      ctx.beginPath();
      ctx.setLineDash([2.5, 2.5]);
      ctx.arc(node.x, node.y, node.radius + 2.2, 0, Math.PI * 2);
      ctx.strokeStyle = palette.ringBorrador;
      ctx.lineWidth = 1 / Math.sqrt(scale);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.beginPath();
    ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
    ctx.fillStyle = getNodeColor(node);
    ctx.fill();

    if (isFocused) {
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius + 3.4, 0, Math.PI * 2);
      ctx.strokeStyle = palette.ringFocus;
      ctx.lineWidth = 2 / Math.sqrt(scale);
      ctx.stroke();
    }

    ctx.restore();
  }

  // 3. Etiquetas (LOD)
  const fontSize = Math.max(9.5, Math.min(13.5, 11.5 / Math.pow(scale, 0.35)));
  ctx.font = `500 ${fontSize}px ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  const showAll = state.nodes.length <= 45 ? scale >= 0.56 : scale >= 1.15;
  const showHubs = scale >= 0.42;

  for (const node of state.nodes) {
    const isFocused = node.id === focusId;
    const isNeighbor = isFocusMode && focusNeighbors.has(node.id);
    const shouldShow =
      isFocused || isNeighbor || (!isFocusMode && (showAll || (showHubs && node.degree >= 3)));
    if (!shouldShow) continue;

    const label = truncateLabel(node.title, isFocused ? 46 : 28);
    const labelY = node.y + node.radius + 5;
    const boxW = ctx.measureText(label).width + 8;
    const boxH = fontSize + 4;

    ctx.save();
    ctx.globalAlpha = isFocusMode && !isFocused && !isNeighbor ? 0.16 : 1;
    ctx.fillStyle = palette.labelBackdrop;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(node.x - boxW / 2, labelY - 2, boxW, boxH, 4);
    } else {
      ctx.rect(node.x - boxW / 2, labelY - 2, boxW, boxH);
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
  if (state.needsRender) draw();
}

function requestRender() {
  state.needsRender = true;
  if (state.rafId === null) {
    state.rafId = window.requestAnimationFrame(renderLoop);
  }
}

// --- Interacción en Canvas ---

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
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

async function toggleQuickConnection(sourceId, targetId) {
  if (!sourceId || !targetId || sourceId === targetId) return;
  const connected = state.rawAdjacency.get(sourceId)?.has(targetId);
  const sourceNode = state.rawNodeById.get(sourceId);
  const targetNode = state.rawNodeById.get(targetId);

  try {
    if (connected) {
      const res = await storage.removeEdge(sourceId, targetId);
      ingestGraph(res.graph);
      showBanner(`Desconectado: ${sourceNode?.title || ''} ✕ ${targetNode?.title || ''}`);
    } else {
      const res = await storage.addEdge(sourceId, targetId);
      ingestGraph(res.graph);
      showBanner(`Conectado: ${sourceNode?.title || ''} ↔ ${targetNode?.title || ''}`);
    }
  } catch (err) {
    showBanner(err.message || 'No se pudo actualizar la conexión.', { variant: 'error' });
  }
}

function setupCanvasInteractions() {
  dom.canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      const { x: sx, y: sy } = getCanvasOffset(event);
      const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0016));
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
    if (event.button !== 0 && event.pointerType === 'mouse') return;

    const pos = getCanvasOffset(event);
    state.pointer.activePointers.set(event.pointerId, pos);
    dom.canvas.setPointerCapture?.(event.pointerId);

    if (state.pointer.activePointers.size === 2) {
      const [p1, p2] = Array.from(state.pointer.activePointers.values());
      state.pointer.draggedNode = null;
      state.pointer.isPanning = false;
      state.pointer.pinchStartDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      state.pointer.pinchStartScale = state.camera.scale;
      updateCanvasCursor();
      return;
    }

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
      if (state.simulation) state.simulation.alphaTarget(0);
    }

    state.pointer.draggedNode = null;
    state.pointer.isPanning = false;
    state.pointer.pinchStartDist = 0;

    if (wasClick) {
      if (dragged) {
        const anchorId = state.editingId || state.selectedId;
        if (event.shiftKey && anchorId && anchorId !== dragged.id) {
          toggleQuickConnection(anchorId, dragged.id);
        } else if (state.openMode === 'click') {
          openDrawer(dragged.id);
        } else {
          state.selectedId = state.selectedId === dragged.id ? null : dragged.id;
          updateNodeCard();
        }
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
    openDrawer(hit.id);
  });
}

// --- Renderizador Markdown seguro (sin HTML crudo) + [[Wiki-enlaces]] ---

function extractWikiLinks(markdown) {
  const seen = new Set();
  const out = [];
  const regex = /\[\[([^[\]\n]{1,120})\]\]/g;
  let match;
  while ((match = regex.exec(markdown || '')) !== null) {
    const clean = match[1].replace(/\s+/g, ' ').trim();
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

function findNodeByTitle(title) {
  const targetNorm = normalizeText(title);
  if (!targetNorm) return null;
  for (const node of state.rawNodes) {
    if (normalizeText(node.title) === targetNorm) {
      return node;
    }
  }
  return null;
}

function appendInlineFormatted(container, text) {
  const tokenRegex = /(\[\[[^[\]\n]{1,120}\]\]|`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      container.append(document.createTextNode(text.slice(lastIndex, match.index)));
    }

    const token = match[0];
    if (token.startsWith('[[')) {
      const targetTitle = token.slice(2, -2).trim();
      const targetNode = findNodeByTitle(targetTitle);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = targetNode ? 'wiki-link' : 'wiki-link is-missing';
      btn.textContent = targetNode ? targetNode.title : `${targetTitle} +`;
      btn.title = targetNode
        ? `Ir a «${targetNode.title}»`
        : `Crear y conectar «${targetTitle}»`;
      btn.addEventListener('click', () => handleWikiLinkClick(targetTitle));
      container.append(btn);
    } else if (token.startsWith('`')) {
      const code = document.createElement('code');
      code.textContent = token.slice(1, -1);
      container.append(code);
    } else if (token.startsWith('**')) {
      const strong = document.createElement('strong');
      strong.textContent = token.slice(2, -2);
      container.append(strong);
    } else if (token.startsWith('*')) {
      const em = document.createElement('em');
      em.textContent = token.slice(1, -1);
      container.append(em);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    container.append(document.createTextNode(text.slice(lastIndex)));
  }
}

function renderMarkdownPreview(markdown, container) {
  container.textContent = '';
  const source = (markdown || '').replace(/\r\n/g, '\n').trim();
  if (!source) {
    const empty = document.createElement('p');
    empty.style.color = 'var(--text-muted)';
    empty.textContent = 'Nota vacía. Pulsa «Editar» para escribir contenido.';
    container.append(empty);
    return;
  }

  const lines = source.split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Bloque de código ```
    if (line.trim().startsWith('```')) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      const pre = document.createElement('pre');
      const code = document.createElement('code');
      code.textContent = codeLines.join('\n');
      pre.append(code);
      container.append(pre);
      continue;
    }

    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Encabezados
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const h = document.createElement(`h${level}`);
      appendInlineFormatted(h, headingMatch[2]);
      container.append(h);
      i += 1;
      continue;
    }

    // Cita
    if (line.trim().startsWith('> ')) {
      const bq = document.createElement('blockquote');
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        quoteLines.push(lines[i].trim().slice(2));
        i += 1;
      }
      appendInlineFormatted(bq, quoteLines.join(' '));
      container.append(bq);
      continue;
    }

    // Lista no ordenada
    if (/^\s*[-*]\s+/.test(line)) {
      const ul = document.createElement('ul');
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const li = document.createElement('li');
        appendInlineFormatted(li, lines[i].replace(/^\s*[-*]\s+/, ''));
        ul.append(li);
        i += 1;
      }
      container.append(ul);
      continue;
    }

    // Lista ordenada
    if (/^\s*\d+\.\s+/.test(line)) {
      const ol = document.createElement('ol');
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const li = document.createElement('li');
        appendInlineFormatted(li, lines[i].replace(/^\s*\d+\.\s+/, ''));
        ol.append(li);
        i += 1;
      }
      container.append(ol);
      continue;
    }

    // Párrafo
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('> ') &&
      !/^#{1,3}\s+/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    const p = document.createElement('p');
    appendInlineFormatted(p, paraLines.join(' '));
    container.append(p);
  }
}

async function handleWikiLinkClick(targetTitle) {
  const existing = findNodeByTitle(targetTitle);
  if (existing) {
    openDrawer(existing.id);
    centerOnNode(existing.id);
    return;
  }

  // Crear nodo nuevo y conectarlo automáticamente con el nodo actual
  const currentId = state.editingId;
  try {
    const res = await storage.createNode({
      title: targetTitle,
      type: 'Concepto',
      maturity: 'Borrador',
      connections: currentId ? [currentId] : [],
    });
    ingestGraph(res.graph);
    openDrawer(res.node.id, { focusTitle: false });
    centerOnNode(res.node.id);
    showBanner(`Creado y conectado: «${res.node.title}»`);
  } catch (err) {
    showBanner(err.message || 'No se pudo crear el nodo enlazado.', { variant: 'error' });
  }
}

// --- Panel lateral de edición (Note Drawer) ---

function ensureSelectHasValue(selectEl, value) {
  if (!value) {
    selectEl.value = '';
    return;
  }
  const exists = Array.from(selectEl.options).some((o) => o.value === value);
  if (!exists) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = value;
    selectEl.append(opt);
  }
  selectEl.value = value;
}

function setEditorTab(tab) {
  state.editorTab = tab === 'preview' ? 'preview' : 'write';
  const isPreview = state.editorTab === 'preview';
  dom.tabWrite.classList.toggle('is-active', !isPreview);
  dom.tabWrite.setAttribute('aria-selected', String(!isPreview));
  dom.tabPreview.classList.toggle('is-active', isPreview);
  dom.tabPreview.setAttribute('aria-selected', String(isPreview));
  dom.editorContent.classList.toggle('hidden', isPreview);
  dom.editorPreview.classList.toggle('hidden', !isPreview);

  if (isPreview) {
    renderMarkdownPreview(dom.editorContent.value, dom.editorPreview);
  }
}

function disarmDeleteConfirm() {
  state.deleteConfirmArmed = false;
  dom.drawerDeleteBtn.textContent = 'Eliminar';
  dom.drawerDeleteBtn.classList.remove('is-confirming');
}

function updateWikiLinkSyncBar() {
  const currentId = state.editingId;
  if (!currentId) {
    dom.wikilinkSyncBar.classList.add('hidden');
    return;
  }

  const neighbors = state.rawAdjacency.get(currentId) || new Set();
  const mentioned = extractWikiLinks(dom.editorContent.value);
  const unlinkedMatches = [];

  for (const title of mentioned) {
    const target = findNodeByTitle(title);
    if (target && target.id !== currentId && !neighbors.has(target.id)) {
      unlinkedMatches.push(target);
    }
  }

  if (unlinkedMatches.length === 0) {
    dom.wikilinkSyncBar.classList.add('hidden');
    return;
  }

  dom.wikilinkSyncText.textContent =
    unlinkedMatches.length === 1
      ? `1 mención [[…]] aún no está en Conexiones`
      : `${unlinkedMatches.length} menciones [[…]] aún no están en Conexiones`;
  dom.wikilinkSyncBar.classList.remove('hidden');
}

function syncDrawerDynamicLists() {
  const node = state.rawNodeById.get(state.editingId);
  if (!node) return;

  dom.drawerDot.style.backgroundColor = getNodeColor(node);

  // Etiquetas
  dom.editorTagsList.textContent = '';
  for (const tag of node.tags || []) {
    const chip = document.createElement('span');
    chip.className = 'tag-chip';
    const text = document.createElement('span');
    text.textContent = `#${tag}`;
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'chip-remove';
    removeBtn.title = `Quitar #${tag}`;
    removeBtn.textContent = '×';
    removeBtn.addEventListener('click', () => removeTagFromCurrentNode(tag));
    chip.append(text, removeBtn);
    dom.editorTagsList.append(chip);
  }

  // Conexiones actuales
  const neighborIds = Array.from(state.rawAdjacency.get(node.id) || []);
  const neighbors = neighborIds
    .map((id) => state.rawNodeById.get(id))
    .filter(Boolean)
    .sort((a, b) => a.title.localeCompare(b.title, 'es', { sensitivity: 'base' }));

  dom.connectionsCount.textContent = String(neighbors.length);
  dom.editorConnectionsList.textContent = '';

  for (const neighbor of neighbors) {
    const chip = document.createElement('span');
    chip.className = 'conn-chip';

    const linkBtn = document.createElement('button');
    linkBtn.type = 'button';
    linkBtn.className = 'conn-chip-link';
    const dot = document.createElement('span');
    dot.className = 'legend-swatch';
    dot.style.backgroundColor = getNodeColor(neighbor);
    const titleSpan = document.createElement('span');
    titleSpan.textContent = neighbor.title;
    linkBtn.append(dot, titleSpan);
    linkBtn.addEventListener('click', () => {
      openDrawer(neighbor.id);
      centerOnNode(neighbor.id);
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'chip-remove';
    removeBtn.title = `Desconectar de «${neighbor.title}»`;
    removeBtn.textContent = '×';
    removeBtn.addEventListener('click', () => disconnectFromCurrentNode(neighbor.id));

    chip.append(linkBtn, removeBtn);
    dom.editorConnectionsList.append(chip);
  }

  // Opciones conectables para el datalist
  dom.connectableNodesDatalist.textContent = '';
  const connectedSet = new Set(neighborIds);
  connectedSet.add(node.id);
  const candidates = state.rawNodes
    .filter((n) => !connectedSet.has(n.id))
    .sort((a, b) => a.title.localeCompare(b.title, 'es', { sensitivity: 'base' }));

  for (const cand of candidates) {
    const opt = document.createElement('option');
    opt.value = cand.title;
    dom.connectableNodesDatalist.append(opt);
  }

  dom.editorTimestamps.textContent = `Creado: ${formatDateTime(node.createdAt)} · Editado: ${formatDateTime(node.updatedAt)}`;
  updateWikiLinkSyncBar();
}

function openDrawer(nodeId, { focusTitle = false } = {}) {
  const node = state.rawNodeById.get(nodeId);
  if (!node) return;

  // Guardar cambios pendientes del nodo anterior antes de cambiar
  if (state.editingId && state.editingId !== nodeId && state.saveTimer) {
    flushEditorSave();
  }

  state.editingId = node.id;
  state.selectedId = node.id;
  disarmDeleteConfirm();

  dom.editorTitle.value = node.title === 'Sin título' ? '' : node.title;
  ensureSelectHasValue(dom.editorType, node.type || '');
  ensureSelectHasValue(dom.editorMaturity, node.maturity || '');
  dom.editorContent.value = node.content || '';
  dom.editorTagInput.value = '';
  dom.connectionSearchInput.value = '';

  setSaveStatus(storage.getMode() === 'server' ? 'Guardado en disco' : 'Guardado en navegador');
  setEditorTab('write');
  syncDrawerDynamicLists();

  dom.noteDrawer.classList.remove('hidden');
  dom.noteDrawer.setAttribute('aria-hidden', 'false');
  dom.viewport.classList.add('drawer-open');
  updateNodeCard();
  requestRender();

  if (focusTitle) {
    setTimeout(() => {
      dom.editorTitle.focus();
      dom.editorTitle.select();
    }, 20);
  }
}

function closeDrawer() {
  if (state.saveTimer) {
    flushEditorSave();
  }
  state.editingId = null;
  disarmDeleteConfirm();
  dom.noteDrawer.classList.add('hidden');
  dom.noteDrawer.setAttribute('aria-hidden', 'true');
  dom.viewport.classList.remove('drawer-open');
  updateNodeCard();
  requestRender();
}

function scheduleEditorSave() {
  if (!state.editingId) return;
  setSaveStatus('Guardando…', 'saving');
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(() => {
    flushEditorSave();
  }, 350);
}

async function flushEditorSave() {
  clearTimeout(state.saveTimer);
  state.saveTimer = null;

  const nodeId = state.editingId;
  if (!nodeId || !state.rawNodeById.has(nodeId)) return;

  const patch = {
    title: dom.editorTitle.value,
    type: dom.editorType.value || null,
    maturity: dom.editorMaturity.value || null,
    content: dom.editorContent.value,
  };

  try {
    const res = await storage.updateNode(nodeId, patch);
    ingestGraph(res.graph, { reheat: false });
    setSaveStatus(storage.getMode() === 'server' ? 'Guardado en disco' : 'Guardado en navegador');
  } catch (err) {
    setSaveStatus('Error al guardar', 'error');
    showBanner(err.message || 'No se pudieron guardar los cambios.', { variant: 'error' });
  }
}

async function addTagToCurrentNode(rawTag) {
  const node = state.rawNodeById.get(state.editingId);
  if (!node) return;

  const incoming = String(rawTag || '')
    .split(',')
    .map((t) => t.replace(/^#+/, '').trim())
    .filter(Boolean);
  if (incoming.length === 0) return;

  const nextTags = [...(node.tags || []), ...incoming];
  dom.editorTagInput.value = '';
  setSaveStatus('Guardando…', 'saving');
  try {
    const res = await storage.updateNode(node.id, { tags: nextTags });
    ingestGraph(res.graph);
    setSaveStatus(storage.getMode() === 'server' ? 'Guardado en disco' : 'Guardado en navegador');
  } catch (err) {
    setSaveStatus('Error al guardar', 'error');
    showBanner(err.message || 'Error al añadir etiqueta.', { variant: 'error' });
  }
}

async function removeTagFromCurrentNode(tagToRemove) {
  const node = state.rawNodeById.get(state.editingId);
  if (!node) return;
  const nextTags = (node.tags || []).filter((t) => t !== tagToRemove);
  try {
    const res = await storage.updateNode(node.id, { tags: nextTags });
    ingestGraph(res.graph);
  } catch (err) {
    showBanner(err.message || 'Error al quitar etiqueta.', { variant: 'error' });
  }
}

async function connectCurrentNodeByInput() {
  const currentId = state.editingId;
  if (!currentId) return;
  const rawInput = dom.connectionSearchInput.value.trim();
  if (!rawInput) return;

  dom.connectionSearchInput.value = '';
  const existing = findNodeByTitle(rawInput);

  try {
    if (existing) {
      if (existing.id === currentId) {
        showBanner('Un nodo no puede conectarse consigo mismo.', { variant: 'warn' });
        return;
      }
      const res = await storage.addEdge(currentId, existing.id);
      ingestGraph(res.graph);
      showBanner(`Conectado con «${existing.title}»`);
    } else {
      // Crear un nuevo nodo y enlazarlo directamente
      const res = await storage.createNode({
        title: rawInput,
        type: 'Concepto',
        maturity: 'Borrador',
        connections: [currentId],
      });
      ingestGraph(res.graph);
      showBanner(`Creado y conectado: «${res.node.title}»`);
    }
  } catch (err) {
    showBanner(err.message || 'No se pudo crear la conexión.', { variant: 'error' });
  }
}

async function disconnectFromCurrentNode(targetId) {
  const currentId = state.editingId;
  if (!currentId) return;
  try {
    const res = await storage.removeEdge(currentId, targetId);
    ingestGraph(res.graph);
  } catch (err) {
    showBanner(err.message || 'No se pudo eliminar la conexión.', { variant: 'error' });
  }
}

async function syncMentionedWikiLinks() {
  const currentId = state.editingId;
  if (!currentId) return;
  const neighbors = state.rawAdjacency.get(currentId) || new Set();
  const mentioned = extractWikiLinks(dom.editorContent.value);
  const toLink = [];

  for (const title of mentioned) {
    const target = findNodeByTitle(title);
    if (target && target.id !== currentId && !neighbors.has(target.id)) {
      toLink.push(target.id);
    }
  }

  if (toLink.length === 0) return;

  try {
    let latestGraph = null;
    for (const targetId of toLink) {
      const res = await storage.addEdge(currentId, targetId);
      latestGraph = res.graph;
    }
    if (latestGraph) {
      ingestGraph(latestGraph);
      showBanner(`Se añadieron ${toLink.length} conexiones desde [[enlaces]].`);
    }
  } catch (err) {
    showBanner(err.message || 'No se pudieron sincronizar las conexiones.', { variant: 'error' });
  }
}

async function createAndOpenNewNode() {
  // Si hay filtros activos que ocultarían el nuevo nodo, los limpiamos suavemente
  const hadFilters = Boolean(
    state.filters.query || state.filters.type || state.filters.maturity || state.filters.tag
  );

  try {
    const res = await storage.createNode({
      title: 'Nueva idea',
      type: state.filters.type || 'Concepto',
      maturity: state.filters.maturity || 'Borrador',
      tags: state.filters.tag ? [state.filters.tag] : [],
      content: '',
    });

    if (hadFilters && state.filters.query) {
      state.filters.query = '';
      dom.searchInput.value = '';
      dom.searchClear.classList.add('hidden');
    }
    if (state.filters.hideOrphans) {
      state.filters.hideOrphans = false;
      dom.toggleOrphans.setAttribute('aria-pressed', 'false');
    }

    ingestGraph(res.graph);
    openDrawer(res.node.id, { focusTitle: true });
    centerOnNode(res.node.id);
  } catch (err) {
    showBanner(err.message || 'No se pudo crear el nodo.', { variant: 'error' });
  }
}

async function handleDeleteCurrentNode() {
  const nodeId = state.editingId;
  if (!nodeId) return;

  if (!state.deleteConfirmArmed) {
    state.deleteConfirmArmed = true;
    dom.drawerDeleteBtn.textContent = '¿Seguro? Borrar';
    dom.drawerDeleteBtn.classList.add('is-confirming');
    return;
  }

  clearTimeout(state.saveTimer);
  state.saveTimer = null;

  try {
    const title = state.rawNodeById.get(nodeId)?.title || 'Nodo';
    const res = await storage.deleteNode(nodeId);
    closeDrawer();
    ingestGraph(res.graph);
    showBanner(`Nodo eliminado: «${title}»`);
  } catch (err) {
    showBanner(err.message || 'No se pudo eliminar el nodo.', { variant: 'error' });
  }
}

// --- Filtros, importación/exportación y eventos globales ---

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

function closeDataMenu() {
  dom.dataMenu.classList.add('hidden');
  dom.btnDataMenu.setAttribute('aria-expanded', 'false');
}

function bindEvents() {
  dom.btnNewNode.addEventListener('click', createAndOpenNewNode);
  dom.btnNewNodeMini.addEventListener('click', createAndOpenNewNode);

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

  // Menú Datos
  dom.btnDataMenu.addEventListener('click', (e) => {
    e.stopPropagation();
    const opening = dom.dataMenu.classList.contains('hidden');
    dom.dataMenu.classList.toggle('hidden', !opening);
    dom.btnDataMenu.setAttribute('aria-expanded', String(opening));
  });

  document.addEventListener('click', (e) => {
    if (!dom.dataMenu.contains(e.target) && e.target !== dom.btnDataMenu) {
      closeDataMenu();
    }
  });

  dom.menuExport.addEventListener('click', () => {
    closeDataMenu();
    storage.downloadBackup(state.rawNodes, state.rawEdges);
    showBanner('Copia de seguridad descargada en formato JSON.');
  });

  dom.menuImport.addEventListener('click', () => {
    closeDataMenu();
    dom.importFileInput.value = '';
    dom.importFileInput.click();
  });

  dom.importFileInput.addEventListener('change', async () => {
    const file = dom.importFileInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || !Array.isArray(parsed.nodes)) {
        throw new Error('El archivo JSON no contiene un array válido de "nodes".');
      }
      const res = await storage.importGraph(parsed, { mode: 'replace' });
      closeDrawer();
      state.positionMemory.clear();
      ingestGraph(res.graph, { refit: true });
      showBanner(`Importados ${res.graph.nodes.length} nodos y ${res.graph.edges.length} enlaces.`);
    } catch (err) {
      showBanner(err.message || 'No se pudo importar el archivo JSON.', { variant: 'error' });
    }
  });

  dom.menuReset.addEventListener('click', async () => {
    closeDataMenu();
    try {
      const res = await storage.resetToSeed();
      closeDrawer();
      state.positionMemory.clear();
      ingestGraph(res.graph, { refit: true });
      showBanner('Restaurados los 5 nodos de ejemplo iniciales.');
    } catch (err) {
      showBanner(err.message || 'No se pudieron restaurar los datos.', { variant: 'error' });
    }
  });

  dom.btnFit.addEventListener('click', () => fitView());

  const handleToggleTheme = () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark', { persist: true });
  };
  dom.btnTheme.addEventListener('click', handleToggleTheme);
  dom.btnThemeMini.addEventListener('click', handleToggleTheme);

  dom.btnCollapse.addEventListener('click', () => setTopbarCollapsed(true));
  dom.btnExpand.addEventListener('click', () => setTopbarCollapsed(false));
  dom.bannerClose.addEventListener('click', hideBanner);

  dom.emptyActionBtn.addEventListener('click', () => {
    if (dom.emptyActionBtn.dataset.action === 'clear-filters') {
      clearFilters();
    } else {
      createAndOpenNewNode();
    }
  });

  dom.nodeCardClose.addEventListener('click', () => {
    state.selectedId = null;
    updateNodeCard();
    requestRender();
  });

  dom.nodeCardOpen.addEventListener('click', () => {
    const id = dom.nodeCardOpen.dataset.nodeId;
    if (id) openDrawer(id);
  });

  // Eventos del Drawer editor
  dom.drawerCloseBtn.addEventListener('click', closeDrawer);
  dom.drawerFocusBtn.addEventListener('click', () => {
    if (state.editingId) centerOnNode(state.editingId);
  });
  dom.drawerDeleteBtn.addEventListener('click', handleDeleteCurrentNode);

  dom.editorTitle.addEventListener('input', scheduleEditorSave);
  dom.editorType.addEventListener('change', () => flushEditorSave());
  dom.editorMaturity.addEventListener('change', () => flushEditorSave());
  dom.editorContent.addEventListener('input', () => {
    scheduleEditorSave();
    updateWikiLinkSyncBar();
  });

  dom.tabWrite.addEventListener('click', () => setEditorTab('write'));
  dom.tabPreview.addEventListener('click', () => setEditorTab('preview'));
  dom.wikilinkSyncBtn.addEventListener('click', syncMentionedWikiLinks);

  dom.editorTagAdd.addEventListener('click', () => addTagToCurrentNode(dom.editorTagInput.value));
  dom.editorTagInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTagToCurrentNode(dom.editorTagInput.value);
    }
  });

  dom.connectionAddBtn.addEventListener('click', connectCurrentNodeByInput);
  dom.connectionSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      connectCurrentNodeByInput();
    }
  });

  // Atajos de teclado globales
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

    if ((event.key === 'n' || event.key === 'N') && !isTyping && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      createAndOpenNewNode();
      return;
    }

    if ((event.key === 'r' || event.key === 'R') && !isTyping && !event.metaKey && !event.ctrlKey) {
      fitView();
      return;
    }

    if (event.key === 'Escape') {
      closeDataMenu();
      if (isTyping && document.activeElement === dom.searchInput) {
        dom.searchInput.blur();
        return;
      }
      if (state.editingId) {
        closeDrawer();
        return;
      }
      if (state.selectedId) {
        state.selectedId = null;
        updateNodeCard();
        requestRender();
      }
    }
  });
}

// --- Arranque ---

async function bootstrap() {
  initTheme();
  renderLegend();

  const savedOpenMode = readLocal(STORAGE_KEY_OPEN_MODE);
  setOpenMode(savedOpenMode === 'click' ? 'click' : 'dblclick', { persist: false });

  const savedCollapsed = readLocal(STORAGE_KEY_COLLAPSED) === '1';
  setTopbarCollapsed(savedCollapsed, { persist: false });

  const resizeObserver = new ResizeObserver(() => resizeCanvas());
  resizeObserver.observe(dom.canvas);
  resizeCanvas();

  setupCanvasInteractions();
  bindEvents();

  const initialGraph = await storage.init();
  const isDisk = storage.getMode() === 'server';
  dom.storageBadge.textContent = isDisk ? 'Disco local' : 'Navegador';
  dom.storageBadge.title = isDisk
    ? 'Guardado automático en data/brain.json'
    : 'Guardado automático en localStorage (usa Exportar JSON para copias en disco)';

  ingestGraph(initialGraph, { refit: true });
}

bootstrap();
