/**
 * Motor de simulación de grafos por fuerzas 2D en JavaScript puro (100 % offline).
 * Implementa:
 *  - Repulsión N-cuerpos acelerada con árbol cuaternario Barnes-Hut (theta = 0.9)
 *  - Resortes de enlace ponderados por grado (estilo d3-force)
 *  - Detección y resolución de colisiones entre radios de nodos
 *  - Centrado y gravedad suave hacia el origen para mantener componentes conectados visibles
 */

const MAX_QUADTREE_DEPTH = 24;

function deterministicJiggle(seed) {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return (s - Math.floor(s) - 0.5) * 1e-3;
}

class QuadCell {
  constructor(x0, y0, size, depth = 0) {
    this.x0 = x0;
    this.y0 = y0;
    this.size = size;
    this.depth = depth;
    this.children = null; // [NW, NE, SW, SE]
    this.node = null;
    this.extraNodes = null; // Solo para nodos exactamente coincidentes a profundidad máxima
    this.strength = 0;
    this.cx = 0;
    this.cy = 0;
    this.count = 0;
  }

  insert(node, nodeStrength) {
    if (this.count === 0) {
      this.node = node;
      this.count = 1;
      this.strength = nodeStrength;
      this.cx = node.x;
      this.cy = node.y;
      return;
    }

    // Límite de profundidad para coordenadas idénticas
    if (this.depth >= MAX_QUADTREE_DEPTH) {
      if (!this.extraNodes) {
        this.extraNodes = [this.node];
        this.node = null;
      }
      this.extraNodes.push(node);
      const totalStrength = this.strength + nodeStrength;
      if (totalStrength !== 0) {
        this.cx = (this.cx * this.strength + node.x * nodeStrength) / totalStrength;
        this.cy = (this.cy * this.strength + node.y * nodeStrength) / totalStrength;
      }
      this.strength = totalStrength;
      this.count += 1;
      return;
    }

    if (!this.children) {
      this._subdivide();
      const prevNode = this.node;
      const prevStrength = this.strength;
      this.node = null;
      this._insertIntoChild(prevNode, prevStrength);
    }

    this._insertIntoChild(node, nodeStrength);

    const totalStrength = this.strength + nodeStrength;
    if (totalStrength !== 0) {
      this.cx = (this.cx * this.strength + node.x * nodeStrength) / totalStrength;
      this.cy = (this.cy * this.strength + node.y * nodeStrength) / totalStrength;
    }
    this.strength = totalStrength;
    this.count += 1;
  }

  _subdivide() {
    const half = this.size * 0.5;
    const d = this.depth + 1;
    this.children = [
      new QuadCell(this.x0, this.y0, half, d),
      new QuadCell(this.x0 + half, this.y0, half, d),
      new QuadCell(this.x0, this.y0 + half, half, d),
      new QuadCell(this.x0 + half, this.y0 + half, half, d),
    ];
  }

  _insertIntoChild(node, nodeStrength) {
    const midX = this.x0 + this.size * 0.5;
    const midY = this.y0 + this.size * 0.5;
    const right = node.x >= midX ? 1 : 0;
    const bottom = node.y >= midY ? 2 : 0;
    this.children[right + bottom].insert(node, nodeStrength);
  }
}

function buildBarnesHutTree(nodes, strengthFn) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of nodes) {
    if (node.x < minX) minX = node.x;
    if (node.y < minY) minY = node.y;
    if (node.x > maxX) maxX = node.x;
    if (node.y > maxY) maxY = node.y;
  }

  const span = Math.max(maxX - minX, maxY - minY, 1) + 4;
  const root = new QuadCell(minX - 2, minY - 2, span, 0);

  for (const node of nodes) {
    root.insert(node, strengthFn(node));
  }

  return root;
}

/**
 * Crea una simulación física de fuerzas lista para ejecutarse en navegador o Node.js.
 */
export function createForceSimulation(
  nodes,
  edges,
  {
    theta = 0.9,
    distanceMin = 12,
    distanceMax = 1400,
    gravityStrength = 0.045,
    linkStrength = 0.55,
    collidePadding = 10,
    velocityDecay = 0.4,
    alphaMin = 0.001,
    alphaDecay = 1 - Math.pow(0.001, 1 / 280),
    chargeStrength = (d) => -210 - (d.degree || 0) * 16,
    linkDistance = (link) => 62 + ((link.source.radius || 8) + (link.target.radius || 8)) * 1.4,
  } = {}
) {
  const thetaSq = theta * theta;
  const distMinSq = distanceMin * distanceMin;
  const distMaxSq = distanceMax * distanceMax;
  const damping = 1 - velocityDecay;

  const nodeMap = new Map();
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    n.index = i;
    if (!Number.isFinite(n.x)) n.x = 0;
    if (!Number.isFinite(n.y)) n.y = 0;
    if (!Number.isFinite(n.vx)) n.vx = 0;
    if (!Number.isFinite(n.vy)) n.vy = 0;
    nodeMap.set(n.id, n);
  }

  // Resolver referencias de extremos y calcular sesgo por grado (estilo d3-force)
  const linkCount = new Map();
  const resolvedEdges = [];
  for (const rawEdge of edges) {
    const s = typeof rawEdge.source === 'object' ? rawEdge.source : nodeMap.get(rawEdge.source);
    const t = typeof rawEdge.target === 'object' ? rawEdge.target : nodeMap.get(rawEdge.target);
    if (!s || !t || s === t) continue;
    rawEdge.source = s;
    rawEdge.target = t;
    linkCount.set(s.id, (linkCount.get(s.id) || 0) + 1);
    linkCount.set(t.id, (linkCount.get(t.id) || 0) + 1);
    resolvedEdges.push(rawEdge);
  }

  const edgeBiases = resolvedEdges.map((edge) => {
    const cs = linkCount.get(edge.source.id) || 1;
    const ct = linkCount.get(edge.target.id) || 1;
    return cs / (cs + ct);
  });

  let alpha = 1;
  let alphaTarget = 0;
  let running = false;
  let rafId = null;
  let tickCallback = null;

  function applyManyBody(currentAlpha) {
    if (nodes.length < 2) {
      return;
    }

    const root = buildBarnesHutTree(nodes, chargeStrength);

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const stack = [root];

      while (stack.length > 0) {
        const cell = stack.pop();
        if (!cell || cell.count === 0) continue;

        if (!cell.children && cell.node === node) {
          continue;
        }

        let dx = cell.cx - node.x;
        let dy = cell.cy - node.y;
        let distSq = dx * dx + dy * dy;

        const isLeaf = !cell.children;
        const canApproximate = !isLeaf && (cell.size * cell.size) / Math.max(distSq, 1e-6) < thetaSq;

        if (isLeaf || canApproximate) {
          if (distSq >= distMaxSq) {
            continue;
          }
          if (dx === 0) {
            dx = deterministicJiggle(i + cell.count);
            distSq += dx * dx;
          }
          if (dy === 0) {
            dy = deterministicJiggle(i * 3 + 7);
            distSq += dy * dy;
          }
          if (distSq < distMinSq) {
            distSq = Math.sqrt(distMinSq * distSq);
          }

          const factor = (cell.strength * currentAlpha) / distSq;
          node.vx += dx * factor;
          node.vy += dy * factor;
        } else {
          for (let q = 0; q < 4; q++) {
            const child = cell.children[q];
            if (child.count > 0) {
              stack.push(child);
            }
          }
        }
      }
    }
  }

  function applyLinks(currentAlpha) {
    for (let i = 0; i < resolvedEdges.length; i++) {
      const link = resolvedEdges[i];
      const s = link.source;
      const t = link.target;

      let dx = t.x + t.vx - (s.x + s.vx);
      let dy = t.y + t.vy - (s.y + s.vy);
      if (dx === 0 && dy === 0) {
        dx = deterministicJiggle(i + 1);
        dy = deterministicJiggle(i + 11);
      }

      const dist = Math.hypot(dx, dy) || 1;
      const desired = linkDistance(link);
      const k = ((dist - desired) / dist) * currentAlpha * linkStrength;
      const bias = edgeBiases[i];

      const fx = dx * k;
      const fy = dy * k;

      t.vx -= fx * bias;
      t.vy -= fy * bias;
      s.vx += fx * (1 - bias);
      s.vy += fy * (1 - bias);
    }
  }

  function applyGravityAndCenter(currentAlpha) {
    if (nodes.length === 0) return;

    let sx = 0;
    let sy = 0;
    for (const node of nodes) {
      node.vx += (0 - node.x) * gravityStrength * currentAlpha;
      node.vy += (0 - node.y) * gravityStrength * currentAlpha;
      sx += node.x;
      sy += node.y;
    }

    const avgX = sx / nodes.length;
    const avgY = sy / nodes.length;
    // Centrado suave solo cuando no hay nodo fijado manualmente
    let anyFixed = false;
    for (const node of nodes) {
      if (node.fx != null || node.fy != null) {
        anyFixed = true;
        break;
      }
    }
    if (!anyFixed) {
      const shiftX = avgX * 0.12;
      const shiftY = avgY * 0.12;
      for (const node of nodes) {
        node.x -= shiftX;
        node.y -= shiftY;
      }
    }
  }

  function applyCollisions() {
    const n = nodes.length;
    if (n < 2) return;

    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < n; i++) {
        const a = nodes[i];
        const ra = (a.radius || 8) + collidePadding;
        for (let j = i + 1; j < n; j++) {
          const b = nodes[j];
          const rb = (b.radius || 8) + collidePadding;
          const minDist = ra + rb;

          let dx = b.x + b.vx - (a.x + a.vx);
          let dy = b.y + b.vy - (a.y + a.vy);
          let distSq = dx * dx + dy * dy;

          if (distSq < minDist * minDist) {
            if (distSq === 0) {
              dx = deterministicJiggle(i * 31 + j);
              dy = deterministicJiggle(j * 17 + i);
              distSq = dx * dx + dy * dy;
            }
            const dist = Math.sqrt(distSq) || 1e-4;
            const overlap = ((minDist - dist) / dist) * 0.55;
            const ox = dx * overlap;
            const oy = dy * overlap;

            const rRatio = (rb * rb) / (ra * ra + rb * rb);
            if (b.fx == null) b.vx += ox * (1 - rRatio);
            if (b.fy == null) b.vy += oy * (1 - rRatio);
            if (a.fx == null) a.vx -= ox * rRatio;
            if (a.fy == null) a.vy -= oy * rRatio;
          }
        }
      }
    }
  }

  function stepOnce() {
    alpha += (alphaTarget - alpha) * alphaDecay;

    applyManyBody(alpha);
    applyLinks(alpha);
    applyGravityAndCenter(alpha);
    applyCollisions();

    for (const node of nodes) {
      if (node.fx != null) {
        node.x = node.fx;
        node.vx = 0;
      } else {
        node.vx *= damping;
        node.x += node.vx;
      }

      if (node.fy != null) {
        node.y = node.fy;
        node.vy = 0;
      } else {
        node.vy *= damping;
        node.y += node.vy;
      }
    }
  }

  function loop() {
    rafId = null;
    if (!running) return;

    stepOnce();
    if (tickCallback) {
      tickCallback();
    }

    if (alpha < alphaMin && alphaTarget === 0) {
      running = false;
      return;
    }

    if (typeof globalThis.requestAnimationFrame === 'function') {
      rafId = globalThis.requestAnimationFrame(loop);
    }
  }

  const api = {
    tick(iterations = 1) {
      const count = Math.max(1, Math.floor(iterations));
      for (let i = 0; i < count; i++) {
        stepOnce();
      }
      return api;
    },
    start() {
      if (running) return api;
      running = true;
      if (typeof globalThis.requestAnimationFrame === 'function') {
        rafId = globalThis.requestAnimationFrame(loop);
      }
      return api;
    },
    restart() {
      if (!running) {
        api.start();
      }
      return api;
    },
    stop() {
      running = false;
      if (rafId !== null && typeof globalThis.cancelAnimationFrame === 'function') {
        globalThis.cancelAnimationFrame(rafId);
        rafId = null;
      }
      return api;
    },
    alpha(value) {
      if (value === undefined) return alpha;
      alpha = Number(value);
      return api;
    },
    alphaTarget(value) {
      if (value === undefined) return alphaTarget;
      alphaTarget = Number(value);
      return api;
    },
    onTick(fn) {
      tickCallback = typeof fn === 'function' ? fn : null;
      return api;
    },
  };

  return api;
}
