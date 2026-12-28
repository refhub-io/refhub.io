import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Publication, PublicationRelation } from '@/types/database';
import { RelationshipGraphPanel } from './RelationshipGraph';

// The graph library draws on a canvas, which jsdom lacks: keep the props it was given instead.
const rendered = vi.hoisted(() => [] as Record<string, unknown>[]);
const graph = vi.hoisted(() => ({ zoomToFit: vi.fn(), d3ReheatSimulation: vi.fn(), mounts: 0 }));
vi.mock('react-force-graph-2d', async () => {
  const { forwardRef, useEffect, useImperativeHandle } = await import('react');
  return {
    default: forwardRef((props: Record<string, unknown>, ref) => {
      rendered.push(props);
      useImperativeHandle(ref, () => graph);
      useEffect(() => { graph.mounts++; }, []);
      return <div data-testid="force-graph" />;
    }),
  };
});

const pub = (id: string): Publication => ({ id, title: `Paper ${id}`, bibtex_key: `key_${id}` }) as Publication;
const rel = (id: string, from: string, to: string, type: string): PublicationRelation => ({
  id, publication_id: from, related_publication_id: to, relation_type: type, created_at: '', created_by: 'u1',
});

const publications = ['a', 'b', 'c', 'd'].map(pub);
const relations = [
  rel('r1', 'a', 'b', 'cites'),
  rel('r2', 'a', 'c', 'cites'),
  rel('r3', 'b', 'c', 'extends'),
  rel('r4', 'a', 'gone', 'cites'), // a paper that isn't loaded: nothing to draw
];

const latest = () => rendered[rendered.length - 1];

type Link = { source: string; target: string; type: string };
type Node = { id: string; x: number; y: number };

// jsdom has no layout: the box's size, and the observer that reports when it changes.
let box = { width: 600, height: 400 };
let notifyResize = () => {};
function resizeTo(width: number, height: number) {
  box = { width, height };
  act(() => notifyResize());
}

beforeEach(() => {
  rendered.length = 0;
  graph.zoomToFit.mockClear();
  graph.mounts = 0;
  box = { width: 600, height: 400 };
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { notifyResize = callback; }
    observe() {}
    disconnect() {}
  });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => box.width);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => box.height);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function renderGraph() {
  render(<RelationshipGraphPanel publications={publications} relations={relations} />);
  await waitFor(() => expect(screen.getByTestId('force-graph')).toBeInTheDocument());
  return latest() as Record<string, unknown> & { graphData: { nodes: Node[]; links: Link[] } };
}

describe('RelationshipGraphPanel', () => {
  it('lays out the papers that have relations, then draws them with their positions pinned', async () => {
    render(<RelationshipGraphPanel publications={publications} relations={relations} />);
    expect(screen.getByText(/laying_out_3_papers/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('force-graph')).toBeInTheDocument());
    const { graphData } = latest() as { graphData: { nodes: (Node & { fx: number })[]; links: Link[] } };
    expect(graphData.nodes.map((n) => n.id).sort()).toEqual(['a', 'b', 'c']);
    expect(graphData.nodes.every((n) => Number.isFinite(n.x) && n.fx === n.x)).toBe(true);
    expect(graphData.links).toHaveLength(3);
  });

  it('counts each relation type in the legend, and hides a type when it is clicked', async () => {
    const props = await renderGraph();
    const cites = screen.getByRole('button', { name: /cites \(2\)/ });
    expect(screen.getByRole('button', { name: /extends \(1\)/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^reviews$/ })).toBeDisabled();
    const visible = () => (props.linkVisibility as (link: Link) => boolean);
    const citesLink = props.graphData.links.find((l) => l.type === 'cites')!;
    expect(visible()(citesLink)).toBe(true);
    fireEvent.click(cites);
    expect(cites).toHaveAttribute('aria-pressed', 'false');
    expect((latest().linkVisibility as (link: Link) => boolean)(citesLink)).toBe(false);
    fireEvent.click(cites);
    expect((latest().linkVisibility as (link: Link) => boolean)(citesLink)).toBe(true);
  });

  // The library hovers whichever paper's area was painted last, so an area reaching a neighbour's
  // centre made that neighbour impossible to hover (dense graphs, seen zoomed out).
  it("paints each paper's hover area short of every other paper's centre, also after a drag", async () => {
    const props = await renderGraph();
    const paint = props.nodePointerAreaPaint as (node: Node, color: string, ctx: CanvasRenderingContext2D, scale: number) => void;
    const areaOf = (node: Node, scale: number) => {
      const arc = vi.fn();
      paint(node, '#000', { beginPath() {}, arc, fill() {}, fillStyle: '' } as unknown as CanvasRenderingContext2D, scale);
      return arc.mock.calls[0][2] as number; // graph units
    };
    const { nodes } = props.graphData;
    const gap = (a: Node) => Math.min(...nodes.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.y - b.y)));
    for (const scale of [0.05, 0.3, 1, 4]) for (const node of nodes) expect(areaOf(node, scale)).toBeLessThan(gap(node));

    // drag a close to b: both areas shrink to stay short of the other's centre
    const [a, b] = nodes;
    const before = areaOf(a, 1);
    Object.assign(a, { x: b.x + 6, y: b.y, fx: b.x + 6, fy: b.y });
    act(() => (props.onNodeDragEnd as (node: Node) => void)(a));
    expect(areaOf(a, 1)).toBeLessThan(before);
    expect(areaOf(a, 1)).toBeLessThan(6);
    expect(areaOf(b, 1)).toBeLessThan(6);
  });

  it('fades the edges away from a hovered paper', async () => {
    const props = await renderGraph();
    const links = props.graphData.links;
    const ofB = links.find((l) => l.source === 'b')!; // b -> c
    const ofA = links.find((l) => l.source === 'a' && l.target === 'b')!;
    const colorBefore = (props.linkColor as (link: Link) => string)(ofB);
    act(() => (props.onNodeHover as (node: Node | null) => void)({ id: 'a', x: 0, y: 0 }));
    const linkColor = latest().linkColor as (link: Link) => string;
    expect(linkColor(ofA)).toBe('#22c55e'); // the hovered paper's own edge, in full
    expect(linkColor(ofB)).not.toBe(colorBefore);
    expect(linkColor(ofB).length).toBe(9); // faded: an alpha byte appended
  });

  describe('fitting the graph to its box (#431)', () => {
    const stopEngine = () => act(() => (latest().onEngineStop as () => void)());
    const padding = () => graph.zoomToFit.mock.lastCall![1] as number;

    it('leaves most of a short box to the graph', async () => {
      box = { width: 341, height: 183 }; // the box on a 390px wide phone
      await renderGraph();
      stopEngine();
      expect(183 - 2 * padding()).toBeGreaterThan(183 * 0.7);
    });

    it('fits once, not again whenever the engine stops, so a pan or zoom is kept', async () => {
      await renderGraph();
      graph.zoomToFit.mockClear();
      stopEngine();
      stopEngine();
      expect(graph.zoomToFit).toHaveBeenCalledTimes(1);
    });

    it('fits again when the box changes size, without remounting the graph', async () => {
      await renderGraph();
      stopEngine();
      graph.zoomToFit.mockClear();
      resizeTo(800, 200);
      expect(latest()).toMatchObject({ width: 800, height: 200 });
      expect(graph.zoomToFit).toHaveBeenCalledTimes(1);
      expect(graph.mounts).toBe(1);
    });
  });
  it("gives edges no hover area: they aren't hoverable, and painting thousands onto the hover canvas slowed every highlight (#514)", async () => {
    const props = await renderGraph();
    const paint = props.linkPointerAreaPaint as ((link: unknown, color: string, ctx: CanvasRenderingContext2D) => void) | undefined;
    expect(typeof paint).toBe('function');
    const ctx = { beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), fill: vi.fn(), arc: vi.fn() };
    paint!(props.graphData.links[0], '#123456', ctx as unknown as CanvasRenderingContext2D);
    expect(Object.values(ctx).every((fn) => fn.mock.calls.length === 0)).toBe(true);
  });
  it('labels a hovered neighbourhood without overlaps: the hovered paper first, then the best connected (#514)', async () => {
    // a hub with eight neighbours packed close together
    const hub = ['h', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8'].map(pub);
    const spokes = hub.slice(1).map((p, i) => rel(`s${i}`, 'h', p.id, 'cites'));
    render(<RelationshipGraphPanel publications={hub} relations={spokes} />);
    await waitFor(() => expect(screen.getByTestId('force-graph')).toBeInTheDocument());
    const props = latest() as Record<string, unknown> & { graphData: { nodes: (Node & { radius: number })[]; links: Link[] } };
    // squeeze the neighbours together so their labels would collide
    props.graphData.nodes.forEach((n, i) => { n.x = n.id === 'h' ? 0 : (i % 3) * 3; n.y = n.id === 'h' ? 0 : Math.floor(i / 3) * 2; });
    props.graphData.links.forEach((l) => { const s = l as unknown as { source: unknown; target: unknown }; s.source = props.graphData.nodes.find((n) => n.id === l.source) ?? s.source; s.target = props.graphData.nodes.find((n) => n.id === l.target) ?? s.target; });
    act(() => (props.onNodeHover as (n: unknown) => void)(props.graphData.nodes.find((n) => n.id === 'h')));
    const draw = (latest().onRenderFramePost as (ctx: CanvasRenderingContext2D, scale: number) => void);
    const boxes: { text: string; x: number; y: number; w: number; h: number }[] = [];
    let last: { x: number; y: number; w: number; h: number } | null = null;
    const ctx = {
      save: vi.fn(), restore: vi.fn(), font: '', textAlign: '', textBaseline: '', fillStyle: '',
      measureText: (t: string) => ({ width: t.length * 7 }),
      fillRect: (x: number, y: number, w: number, h: number) => { last = { x, y, w, h }; },
      fillText: (text: string) => { if (last) boxes.push({ text, ...last }); },
    };
    draw(ctx as unknown as CanvasRenderingContext2D, 1);
    const names = boxes.map((b) => b.text);
    expect(names).toContain('key_h');
    expect(names.length).toBeGreaterThan(1);
    const overlap = (a: typeof boxes[number], b: typeof boxes[number]) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], boxes[j]), `${boxes[i].text} / ${boxes[j].text}`).toBe(false);
  });
  it("shows no library tooltip at the pointer: the hovered paper's label is drawn on the graph, and the tooltip covered a neighbour's (#514)", async () => {
    const props = await renderGraph();
    const label = props.nodeLabel as ((node: unknown) => string) | undefined;
    expect(typeof label).toBe('function');
    expect(label!(props.graphData.nodes[0])).toBe('');
  });
});
