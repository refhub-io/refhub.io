import { describe, expect, it } from 'vitest';
import { computeGraphLayout, computeLabelZooms, LABEL_CHAR_PX, LABEL_HEIGHT_PX, nearestNeighbourDistances, placeLabels, pointerRadius, screenRadius } from './graphLayout';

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

describe('nearestNeighbourDistances', () => {
  it("gives each node the distance to its closest other node", () => {
    const d = nearestNeighbourDistances([0, 3, 10], [0, 4, 0]);
    expect(d[0]).toBeCloseTo(5);
    expect(d[1]).toBeCloseTo(5);
    expect(d[2]).toBeCloseTo(Math.hypot(7, 4));
  });

  it('is Infinity for a node on its own, and matches a brute-force search on a real layout', () => {
    expect(nearestNeighbourDistances([1], [2])).toEqual([Infinity]);
    const { x, y } = computeGraphLayout(graph(300, 1500));
    const fast = nearestNeighbourDistances(x, y);
    const slow = x.map((_, i) => Math.min(...x.map((_, j) => (i === j ? Infinity : Math.hypot(x[i] - x[j], y[i] - y[j])))));
    fast.forEach((d, i) => expect(d).toBeCloseTo(slow[i]));
  });
});

describe('pointerRadius', () => {
  // The hover area of a node painted later must never reach the centre of another node, or that node
  // can't be hovered at all: this is what happened in big, dense graphs viewed zoomed out.
  it("never lets one node's hover area cover another node's centre, at any zoom", () => {
    const { x, y, radius } = computeGraphLayout(graph(300, 1500));
    const nearest = nearestNeighbourDistances(x, y);
    const covered: string[] = [];
    for (const zoom of [0.05, 0.2, 0.5, 1, 3]) {
      for (let i = 0; i < x.length; i++) {
        const area = pointerRadius(radius[i], nearest[i], zoom); // screen px
        for (let j = 0; j < x.length; j++) {
          if (i !== j && Math.hypot(x[i] - x[j], y[i] - y[j]) * zoom <= area) covered.push(`zoom ${zoom}: ${i} covers ${j}`);
        }
      }
    }
    expect(covered).toEqual([]);
  });

  it("is generous where there's room, and never smaller than the dot itself", () => {
    expect(pointerRadius(3, 100, 1)).toBe(6); // a small dot far from others: 6px to aim at
    expect(pointerRadius(10, 100, 1)).toBe(10); // a big dot: the dot
    expect(pointerRadius(3, 8, 1)).toBe(4); // tight: half the gap to the nearest node
    expect(pointerRadius(3, 8, 0.1)).toBeCloseTo(0.4); // zoomed far out: half the gap, still more than the dot
    expect(pointerRadius(3, 4, 0.1)).toBeCloseTo(screenRadius(3, 0.1)); // never less than the dot
  });
});

describe('placeLabels', () => {
  const box = (id: string, x: number, y: number, width = 40, height = 10) => ({ id, x, y, width, height });

  it('keeps labels in order of priority, leaving out any that would overlap one already kept', () => {
    const kept = placeLabels([box('hovered', 0, 0), box('overlaps-hovered', 20, 5), box('clear', 0, 30), box('overlaps-clear', 30, 32)]);
    expect([...kept]).toEqual(['hovered', 'clear']);
  });

  it('always keeps the first (the hovered paper), and labels that only touch are both kept', () => {
    expect([...placeLabels([box('a', 0, 0), box('b', 40, 0), box('c', 0, 10)])]).toEqual(['a', 'b', 'c']);
    expect([...placeLabels([box('only', 5, 5)])]).toEqual(['only']);
    expect(placeLabels([]).size).toBe(0);
  });
});
