// Layout for the vault analytics relationship graph: a force-directed layout computed once (in a
// worker, see src/workers/graphLayout.worker.ts), then pinned, so panning and zooming do no layout
// work. Plus, for each node, the zoom at which its label can show without overlapping a label of a
// better-connected node: the graph shows labels progressively as you zoom in.
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY } from 'd3-force-3d';

export interface GraphLayoutInput {
  /** Number of nodes; edges refer to them by index. */
  nodeCount: number;
  /** [source, target] node indices. Duplicates and either direction are fine. */
  edges: [number, number][];
  /** Each node's label length, in characters (labels are monospace). */
  labelLengths: number[];
}

export interface GraphLayoutResult {
  x: number[];
  y: number[];
  /** Undirected degree, counting each distinct neighbour once. */
  degree: number[];
  /** Node radius in layout units, from its degree. */
  radius: number[];
  /** The smallest zoom (canvas globalScale) at which the node's label shows. */
  labelZoom: number[];
}

/** Label metrics in screen pixels, matching how RelationshipGraph draws them (10px monospace). */
export const LABEL_FONT_PX = 10;
export const LABEL_CHAR_PX = 6.1;
export const LABEL_HEIGHT_PX = 14;
/** Labels sit below their node: keep a little extra space between neighbouring labels. */
const LABEL_GAP_PX = 6;

export const nodeRadius = (degree: number) => 3 + 1.2 * Math.sqrt(degree);

interface SimNode { index: number; x?: number; y?: number }

/** About 170 ticks (d3's default is 300): fast enough for a few thousand papers. */
const ALPHA_DECAY = 0.04;
const COLLIDE_TICKS = 40;

/**
 * The layout. Many-body repulsion (Barnes-Hut), link springs, collision avoidance, and a weak pull
 * to the centre that keeps separate groups of papers near each other. Deterministic: d3's initial
 * placement doesn't use randomness. `onProgress` reports ticks done of total.
 */
export function computeGraphLayout(
  { nodeCount, edges, labelLengths }: GraphLayoutInput,
  onProgress?: (done: number, total: number) => void,
): GraphLayoutResult {
  const neighbours = Array.from({ length: nodeCount }, () => new Set<number>());
  const unique = new Set<number>();
  const links: { source: number; target: number }[] = [];
  for (const [a, b] of edges) {
    if (a === b) continue;
    neighbours[a].add(b);
    neighbours[b].add(a);
    const key = a < b ? a * nodeCount + b : b * nodeCount + a;
    if (unique.has(key)) continue;
    unique.add(key);
    links.push({ source: a, target: b });
  }
  const degree = neighbours.map((set) => set.size);
  const radius = degree.map(nodeRadius);

  const nodes: SimNode[] = Array.from({ length: nodeCount }, (_, index) => ({ index }));
  const simulation = forceSimulation(nodes, 2)
    .alphaDecay(ALPHA_DECAY)
    .force('charge', forceManyBody().strength(-40).theta(1).distanceMax(250))
    .force('link', forceLink(links).distance(30))
    .force('x', forceX().strength(0.04))
    .force('y', forceY().strength(0.04))
    .stop();
  // Repulsion is most of the cost; collision only needs to settle overlaps at the end.
  const collide = forceCollide((node: SimNode) => radius[node.index] + 2);
  const total = Math.ceil(Math.log(simulation.alphaMin()) / Math.log(1 - ALPHA_DECAY));
  for (let tick = 1; tick <= total; tick++) {
    if (tick === total - COLLIDE_TICKS) simulation.force('collide', collide);
    simulation.tick();
    if (onProgress && (tick % 10 === 0 || tick === total)) onProgress(tick, total);
  }
  const x = nodes.map((node) => node.x ?? 0);
  const y = nodes.map((node) => node.y ?? 0);

  return { x, y, degree, radius, labelZoom: computeLabelZooms(x, y, degree, radius, labelLengths) };
}

/**
 * On screen, a node is drawn `radius` pixels across at most (at zoom 1), and smaller when zoomed out:
 * a node doesn't grow past its overview size as you zoom in.
 */
export const screenRadius = (radius: number, zoom: number) => Math.min(radius * zoom, radius);

/**
 * For each node, the zoom from which its label can show. Labels have a fixed size on screen and sit
 * just below their node, so two labels separate as you zoom in: nodes dx, dy apart (layout units)
 * have labels that stop overlapping at zoom min((wa + wb) / 2 / |dx|, (h + |ra - rb|) / |dy|), the
 * radius difference allowing for labels starting lower under a bigger node. Nodes are taken
 * best-connected first, and each gets the zoom at which it clears every label taken before it. So
 * at any zoom, the labels shown don't overlap, and more appear as you zoom in.
 */
export function computeLabelZooms(x: number[], y: number[], degree: number[], radius: number[], labelLengths: number[]): number[] {
  const n = x.length;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => degree[b] - degree[a] || a - b);
  const width = labelLengths.map((length) => length * LABEL_CHAR_PX + LABEL_GAP_PX);
  const height = LABEL_HEIGHT_PX + LABEL_GAP_PX / 2;
  const zoom = new Array<number>(n).fill(0);
  for (let k = 0; k < n; k++) {
    const i = order[k];
    let needed = 0;
    for (let m = 0; m < k; m++) {
      const j = order[m];
      const dx = Math.abs(x[i] - x[j]);
      const dy = Math.abs(y[i] - y[j]);
      const apart = Math.min(
        dx === 0 ? Infinity : (width[i] + width[j]) / 2 / dx,
        dy === 0 ? Infinity : (height + Math.abs(radius[i] - radius[j])) / dy,
      );
      if (apart > needed) needed = apart;
    }
    zoom[i] = needed;
  }
  return zoom;
}

/** The most a small node's hover area reaches beyond its dot, in screen pixels, when there's room. */
export const POINTER_MIN_PX = 6;

/**
 * Each node's distance to its closest other node, in layout units (Infinity for a lone node). A
 * sweep over nodes sorted by x, stopping once the x gap alone is farther than the best so far.
 */
export function nearestNeighbourDistances(x: number[], y: number[]): number[] {
  const order = x.map((_, i) => i).sort((a, b) => x[a] - x[b]);
  return order.reduce((best, i, at) => {
    let nearest = Infinity;
    // outwards from i in x order, each way, until the x gap alone is no closer
    for (const step of [1, -1]) {
      for (let k = at + step; k >= 0 && k < order.length; k += step) {
        const j = order[k];
        if (Math.abs(x[j] - x[i]) >= nearest) break;
        nearest = Math.min(nearest, Math.hypot(x[j] - x[i], y[j] - y[i]));
      }
    }
    best[i] = nearest;
    return best;
  }, x.map(() => Infinity));
}

/**
 * How far from a node's centre the pointer still hovers it, in screen pixels. Small dots get up to
 * POINTER_MIN_PX to aim at, but never more than half the distance to the nearest node: the graph
 * library hovers whichever node was painted last, so a bigger area would cover a neighbour's centre,
 * and in a dense graph seen zoomed out some papers couldn't be hovered at all. Never less than the
 * dot itself.
 */
export function pointerRadius(radius: number, nearest: number, zoom: number): number {
  return Math.max(screenRadius(radius, zoom), Math.min(POINTER_MIN_PX, (nearest * zoom) / 2));
}

/** A label's box: its top-left corner and size, in any one unit. */
export interface LabelBox { id: string; x: number; y: number; width: number; height: number }

/**
 * Which labels to draw, given in order of priority: each is kept unless it overlaps one already
 * kept (boxes that only touch don't overlap). The first is always kept. A hovered paper's
 * neighbourhood is labelled this way, so a hub's neighbours don't pile their labels on each other.
 */
export function placeLabels(boxes: LabelBox[]): Set<string> {
  const kept: LabelBox[] = [];
  for (const b of boxes) {
    const clash = kept.some((k) => b.x < k.x + k.width && k.x < b.x + b.width && b.y < k.y + k.height && k.y < b.y + b.height);
    if (!clash || kept.length === 0) kept.push(b);
  }
  return new Set(kept.map((b) => b.id));
}
