import { describe, expect, it } from 'vitest';
import { computeGraphLayout, computeLabelZooms, LABEL_CHAR_PX, LABEL_HEIGHT_PX } from './graphLayout';

let seed = 5;
const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;

// A citation-like graph: a few papers are cited by many.
function graph(nodeCount: number, edgeCount: number) {
  const edges: [number, number][] = [];
  const ends = [0, 1];
  while (edges.length < edgeCount) {
    const a = Math.floor(rand() * nodeCount);
    const b = rand() < 0.7 ? ends[Math.floor(rand() * ends.length)] : Math.floor(rand() * nodeCount);
    if (a === b) continue;
    edges.push([a, b]);
    ends.push(a, b);
  }
  return { nodeCount, edges, labelLengths: Array.from({ length: nodeCount }, () => 8 + Math.floor(rand() * 16)) };
}

describe('computeGraphLayout', () => {
  const input = graph(150, 600);
  const layout = computeGraphLayout(input);

  it('places every node, at finite and distinct positions', () => {
    expect(layout.x).toHaveLength(150);
    expect(layout.x.every(Number.isFinite) && layout.y.every(Number.isFinite)).toBe(true);
    expect(new Set(layout.x.map((x, i) => `${x.toFixed(3)},${layout.y[i].toFixed(3)}`)).size).toBe(150);
  });

  it('is the same every time for the same graph', () => {
    expect(computeGraphLayout(input).x).toEqual(layout.x);
  });

  it('counts each distinct neighbour once, in either direction, ignoring self-loops', () => {
    const { degree } = computeGraphLayout({ nodeCount: 3, edges: [[0, 1], [1, 0], [0, 1], [2, 2], [1, 2]], labelLengths: [1, 1, 1] });
    expect(degree).toEqual([1, 2, 1]);
  });

  it('reports progress up to the last tick', () => {
    const seen: [number, number][] = [];
    computeGraphLayout(graph(20, 40), (done, total) => seen.push([done, total]));
    expect(seen.length).toBeGreaterThan(1);
    expect(seen.at(-1)![0]).toBe(seen.at(-1)![1]);
  });
});

describe('computeLabelZooms', () => {
  const { nodeCount, labelLengths } = graph(120, 0);
  const x = Array.from({ length: nodeCount }, () => rand() * 400);
  const y = Array.from({ length: nodeCount }, () => rand() * 400);
  const degree = Array.from({ length: nodeCount }, () => Math.floor(rand() * 30));
  const radius = degree.map((d) => 3 + Math.sqrt(d));
  const zooms = computeLabelZooms(x, y, degree, radius, labelLengths);

  it('shows the best-connected label at any zoom, and more as you zoom in', () => {
    const best = degree.indexOf(Math.max(...degree));
    expect(zooms[best]).toBe(0);
    const shown = (zoom: number) => zooms.filter((z) => z <= zoom).length;
    expect(shown(0.5)).toBeLessThan(shown(2));
    expect(shown(2)).toBeLessThan(shown(50));
  });

  it('never shows two labels that overlap', () => {
    for (const zoom of [0.3, 1, 2.5, 6, 20]) {
      const shown = zooms.map((z, i) => (z <= zoom ? i : -1)).filter((i) => i >= 0);
      for (const i of shown) {
        for (const j of shown) {
          if (i >= j) continue;
          const apartX = Math.abs(x[i] - x[j]) * zoom >= ((labelLengths[i] + labelLengths[j]) * LABEL_CHAR_PX) / 2;
          const apartY = Math.abs(y[i] - y[j]) * zoom >= LABEL_HEIGHT_PX + Math.abs(radius[i] - radius[j]);
          expect(apartX || apartY, `labels ${i} and ${j} at zoom ${zoom}`).toBe(true);
        }
      }
    }
  });
});
