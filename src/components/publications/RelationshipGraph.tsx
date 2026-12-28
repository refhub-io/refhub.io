import { useRef, useEffect, useCallback, useMemo, useState, useLayoutEffect } from 'react';
import ForceGraph2D, { ForceGraphMethods, LinkObject, NodeObject } from 'react-force-graph-2d';
import { Publication, PublicationRelation, RELATION_TYPES } from '@/types/database';
import { RELATION_COLORS, relationColor } from '@/lib/relationColors';
import { GraphLayoutInput, LABEL_FONT_PX, LabelBox, nearestNeighbourDistances, placeLabels, pointerRadius, screenRadius } from '@/lib/graphLayout';
import { useGraphLayout } from '@/hooks/useGraphLayout';
import { Progress } from '@/components/ui/progress';
import { SpinnerLoader } from '@/components/ui/loading';

interface GraphNode {
  id: string;
  name: string;
  x: number;
  y: number;
  fx: number;
  fy: number;
  radius: number;
  /** The zoom from which this node's label shows (see computeLabelZooms). */
  labelZoom: number;
  /** Distance to the closest other node, in layout units: caps the hover area (see pointerRadius). */
  nearest: number;
}

interface GraphLink {
  source: string | GraphNode;
  target: string | GraphNode;
  type: string;
}

export interface RelationshipGraphPanelProps {
  publications: Publication[];
  relations: PublicationRelation[];
  onSelectPublication?: (publication: Publication) => void;
}

// Edges are faint until a paper is hovered: then its own edges show in full and the rest fade out.
// Colours are #rrggbb, so an alpha byte can be appended.
const EDGE_COLORS: Record<string, { full: string; normal: string; faded: string }> = Object.fromEntries(
  Object.entries(RELATION_COLORS).map(([type, color]) => [type, { full: color, normal: `${color}66`, faded: `${color}14` }]),
);
const NODE_COLOR = 'hsl(260, 80%, 60%)';
const NODE_STROKE = 'hsl(260, 80%, 80%)';
const FADED_NODE = 'hsla(260, 30%, 50%, 0.15)';

/**
 * Space around the fitted graph, for the labels of its outermost papers: a share of the box's
 * shorter side, so that a short box (a phone's) still goes mostly to the graph.
 */
const fitPadding = ({ width, height }: { width: number; height: number }) => Math.min(80, 0.13 * Math.min(width, height));

const linkEnd = (end: string | GraphNode) => (typeof end === 'string' ? end : end.id);

/** FNV-1a over the graph's node ids and edges: the same graph gets the same layout from the cache. */
function graphKey(ids: string[], edges: [number, number][]): string {
  let hash = 0x811c9dc5;
  const mix = (value: string) => {
    for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 0x01000193);
  };
  ids.forEach(mix);
  edges.forEach(([a, b]) => mix(`${a}>${b}`));
  return `${ids.length}:${edges.length}:${(hash >>> 0).toString(36)}`;
}

export function RelationshipGraphPanel({
  publications,
  relations,
  onSelectPublication,
}: RelationshipGraphPanelProps) {
  const graphRef = useRef<ForceGraphMethods<NodeObject<GraphNode>, LinkObject<GraphNode, GraphLink>>>();
  const containerRef = useRef<HTMLDivElement>(null);
  const hasFittedRef = useRef(false);

  // The box's inner size, from layout rather than getBoundingClientRect, which also counts the
  // dialog's opening zoom animation. The observer reports once on start, then on every change.
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [hiddenTypes, setHiddenTypes] = useState<Set<string>>(new Set());

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = container;
      if (width === 0 || height === 0) return;
      setDimensions((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // The papers that have a relation, the relations, and what the layout needs.
  const graph = useMemo(() => {
    const pubById = new Map(publications.map((pub) => [pub.id, pub]));
    const index = new Map<string, number>();
    const ids: string[] = [];
    const edges: [number, number][] = [];
    const links: GraphLink[] = [];
    const neighbours = new Map<string, Set<string>>();
    const typeCounts = new Map<string, number>();
    const indexOf = (id: string) => {
      let i = index.get(id);
      if (i === undefined) {
        i = ids.length;
        index.set(id, i);
        ids.push(id);
        neighbours.set(id, new Set());
      }
      return i;
    };
    for (const rel of relations) {
      // A relation to a paper that isn't loaded (or not in this vault) has nothing to draw.
      if (!pubById.has(rel.publication_id) || !pubById.has(rel.related_publication_id)) continue;
      edges.push([indexOf(rel.publication_id), indexOf(rel.related_publication_id)]);
      links.push({ source: rel.publication_id, target: rel.related_publication_id, type: rel.relation_type });
      neighbours.get(rel.publication_id)!.add(rel.related_publication_id);
      neighbours.get(rel.related_publication_id)!.add(rel.publication_id);
      typeCounts.set(rel.relation_type, (typeCounts.get(rel.relation_type) ?? 0) + 1);
    }
    const names = ids.map((id) => {
      const pub = pubById.get(id)!;
      return pub.bibtex_key || (pub.title.length > 20 ? pub.title.slice(0, 20) + '...' : pub.title);
    });
    const input: GraphLayoutInput = { nodeCount: ids.length, edges, labelLengths: names.map((name) => name.length) };
    return { pubById, ids, names, links, neighbours, typeCounts, input, key: graphKey(ids, edges) };
  }, [publications, relations]);

  const { layout, progress } = useGraphLayout(graph.key, graph.ids.length > 0 ? graph.input : null);

  // Positions are pinned (fx/fy): the layout is done, so the graph library has nothing to simulate.
  const graphData = useMemo(() => {
    if (!layout) return null;
    const nearest = nearestNeighbourDistances(layout.x, layout.y);
    const nodes: GraphNode[] = graph.ids.map((id, i) => ({
      id,
      name: graph.names[i],
      x: layout.x[i],
      y: layout.y[i],
      fx: layout.x[i],
      fy: layout.y[i],
      radius: layout.radius[i],
      labelZoom: layout.labelZoom[i],
      nearest: nearest[i],
    }));
    return { nodes, links: graph.links.map((link) => ({ ...link })) };
  }, [graph, layout]);

  const fitToBox = useCallback(() => {
    graphRef.current?.zoomToFit(0, fitPadding(dimensions));
  }, [dimensions]);

  // A new graph is fitted once it's drawn, which the first engine stop reports. Later stops (a
  // relation type was hidden) leave the pan and zoom alone.
  useEffect(() => {
    hasFittedRef.current = false;
  }, [graph.key]);
  const handleEngineStop = useCallback(() => {
    if (hasFittedRef.current) return;
    hasFittedRef.current = true;
    fitToBox();
  }, [fitToBox]);

  // A box that changes size (a rotated phone, a resized window) needs a new fit.
  useEffect(() => {
    fitToBox();
  }, [fitToBox]);

  const handleNodeClick = useCallback(
    (node: GraphNode) => {
      const pub = graph.pubById.get(node.id);
      if (pub && onSelectPublication) onSelectPublication(pub);
    },
    [graph, onSelectPublication],
  );

  // The hovered paper and its neighbours. Held in refs, so the drawing callbacks stay the same
  // functions across hovers: the graph library redraws for every prop that changes, and only
  // linkColor (below) changes with the hover, so a hover costs one redraw.
  const hoveredRef = useRef<string | null>(null);
  const highlightedRef = useRef<Set<string> | null>(null);
  hoveredRef.current = hoveredId;
  highlightedRef.current = useMemo(
    () => (hoveredId ? new Set([hoveredId, ...(graph.neighbours.get(hoveredId) ?? [])]) : null),
    [hoveredId, graph],
  );
  const hiddenTypesRef = useRef(hiddenTypes);
  hiddenTypesRef.current = hiddenTypes;
  const touchesHovered = useCallback((link: GraphLink) => {
    const hovered = hoveredRef.current;
    return hovered !== null && (linkEnd(link.source) === hovered || linkEnd(link.target) === hovered);
  }, []);

  const nodeCanvasObject = useCallback(
    (node: GraphNode, ctx: CanvasRenderingContext2D, globalScale: number) => {
      const highlighted = highlightedRef.current;
      const faded = highlighted !== null && !highlighted.has(node.id);
      const radius = screenRadius(node.radius, globalScale) / globalScale;
      ctx.beginPath();
      ctx.arc(node.x, node.y, radius, 0, 2 * Math.PI);
      ctx.fillStyle = faded ? FADED_NODE : NODE_COLOR;
      ctx.fill();
      if (!faded) {
        ctx.strokeStyle = NODE_STROKE;
        ctx.lineWidth = 1.2 / globalScale;
        ctx.stroke();
      }
    },
    [],
  );

  // The one callback that changes with the hover, so the graph redraws once per hover.
  const linkColor = useCallback(
    (link: GraphLink) => {
      const colors = EDGE_COLORS[link.type] ?? EDGE_COLORS.related;
      if (hoveredId === null) return colors.normal;
      return touchesHovered(link) ? colors.full : colors.faded;
    },
    [hoveredId, touchesHovered],
  );
  const linkWidth = useCallback((link: GraphLink) => (touchesHovered(link) ? 1.5 : 0.6), [touchesHovered]);
  const linkVisibility = useCallback((link: GraphLink) => !hiddenTypesRef.current.has(link.type), []);
  const linkArrowLength = useCallback((link: GraphLink) => (touchesHovered(link) ? 4 : 0), [touchesHovered]);
  const linkArrowColor = useCallback((link: GraphLink) => relationColor(link.type), []);
  const handleNodeHover = useCallback((node: GraphNode | null) => setHoveredId(node?.id ?? null), []);
  // A paper's hover area stops short of every other paper's centre: the library hovers whichever
  // area was painted last, so a wider one would hide a neighbour (dense graphs, seen zoomed out).
  const nodePointerAreaPaint = useCallback((node: GraphNode, color: string, ctx: CanvasRenderingContext2D, globalScale: number) => {
    ctx.beginPath();
    ctx.arc(node.x, node.y, pointerRadius(node.radius, node.nearest, globalScale) / globalScale, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
  }, []);
  // Edges aren't hoverable or clickable, so they take no hover area. Without this, the library paints
  // every edge onto its hover canvas a few pixels wide on each redraw: thousands of lines that do
  // nothing but slow the frame that shows the highlight (Firefox most).
  const linkPointerAreaPaint = useCallback(() => {}, []);
  // No library tooltip at the pointer: the hovered paper's label is drawn on the graph already.
  const noTooltip = useCallback(() => '', []);
  // A dragged paper has new neighbours: work the gaps out again.
  const handleNodeDragEnd = useCallback(() => {
    const nodes = graphDataRef.current?.nodes;
    if (!nodes) return;
    const nearest = nearestNeighbourDistances(nodes.map((n) => n.x), nodes.map((n) => n.y));
    nodes.forEach((node, i) => { node.nearest = nearest[i]; });
  }, []);
  // Hiding a type changes no callback (they read the ref): ask for one redraw.
  useEffect(() => {
    graphRef.current?.d3ReheatSimulation();
  }, [hiddenTypes]);

  // Labels, drawn after every node and edge so nothing covers them: the hovered paper's relation
  // types at the middle of its edges, then paper labels. A paper's label shows from the zoom at
  // which it can't overlap a better-connected one's; when a paper is hovered, its neighbourhood is
  // labelled whatever the zoom, as many as fit without overlapping (placeLabels).
  const graphDataRef = useRef<{ nodes: GraphNode[]; links: GraphLink[] } | null>(null);
  graphDataRef.current = graphData;
  const drawLabels = useCallback((ctx: CanvasRenderingContext2D, globalScale: number) => {
    const data = graphDataRef.current;
    if (!data) return;
    const highlighted = highlightedRef.current;
    const fontSize = LABEL_FONT_PX / globalScale;
    const pad = 2 / globalScale;
    ctx.save();
    ctx.font = `${fontSize}px "SF Mono", Monaco, monospace`;
    ctx.textAlign = 'center';
    const nodeBox = (node: GraphNode): LabelBox => {
      const width = ctx.measureText(node.name).width;
      const top = node.y + screenRadius(node.radius, globalScale) / globalScale + pad;
      return { id: node.id, x: node.x - width / 2 - pad, y: top, width: width + 2 * pad, height: fontSize + pad };
    };
    // A hovered paper's neighbourhood: its own label, then its neighbours' (best connected first),
    // then the relation types at mid-edge, each left out where it would overlap one already placed.
    let shown: Set<string> | null = null;
    const edgeLabels: { key: string; link: GraphLink & { source: GraphNode; target: GraphNode }; label: string; box: LabelBox }[] = [];
    if (highlighted) {
      const hovered = hoveredRef.current;
      const neighbourhood = data.nodes.filter((n) => highlighted.has(n.id))
        .sort((a, b) => (a.id === hovered ? -1 : b.id === hovered ? 1 : b.radius - a.radius));
      data.links.forEach((link, i) => {
        if (!touchesHovered(link) || hiddenTypesRef.current.has(link.type)) return;
        if (typeof link.source === 'string' || typeof link.target === 'string') return;
        const label = RELATION_TYPES.find((t) => t.value === link.type)?.label || link.type;
        const width = ctx.measureText(label).width;
        const midX = (link.source.x + link.target.x) / 2;
        const midY = (link.source.y + link.target.y) / 2;
        edgeLabels.push({
          key: `edge:${i}`,
          link: link as GraphLink & { source: GraphNode; target: GraphNode },
          label,
          box: { id: `edge:${i}`, x: midX - width / 2 - pad, y: midY - fontSize / 2 - pad / 2, width: width + 2 * pad, height: fontSize + pad },
        });
      });
      shown = placeLabels([...neighbourhood.map(nodeBox), ...edgeLabels.map((e) => e.box)]);
      ctx.textBaseline = 'middle';
      for (const { key, link, label, box } of edgeLabels) {
        if (!shown.has(key)) continue;
        ctx.fillStyle = 'hsla(240, 10%, 8%, 0.9)';
        ctx.fillRect(box.x, box.y, box.width, box.height);
        ctx.fillStyle = relationColor(link.type);
        ctx.fillText(label, box.x + box.width / 2, box.y + box.height / 2);
      }
    }
    ctx.textBaseline = 'top';
    for (const node of data.nodes) {
      if (shown ? !shown.has(node.id) : globalScale < node.labelZoom) continue;
      const box = nodeBox(node);
      ctx.fillStyle = 'hsla(240, 10%, 10%, 0.85)';
      ctx.fillRect(box.x, box.y, box.width, box.height);
      ctx.fillStyle = 'hsl(0, 0%, 95%)';
      ctx.fillText(node.name, node.x, box.y + pad / 2);
    }
    ctx.restore();
  }, [touchesHovered]);

  const toggleType = (type: string) => {
    setHiddenTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center justify-between gap-2 pb-2">
        <span className="text-sm font-mono text-muted-foreground whitespace-nowrap">// graph</span>
        <div className="flex flex-wrap gap-2">
          {RELATION_TYPES.map((type) => {
            const count = graph.typeCounts.get(type.value) ?? 0;
            const hidden = hiddenTypes.has(type.value);
            return (
              <button
                key={type.value}
                type="button"
                onClick={() => toggleType(type.value)}
                disabled={count === 0}
                aria-pressed={!hidden}
                title={hidden ? 'show these relations' : 'hide these relations'}
                className={`flex items-center gap-1 rounded px-0.5 hover:bg-muted/40 disabled:cursor-default disabled:hover:bg-transparent ${hidden || count === 0 ? 'opacity-40' : ''}`}
              >
                <div
                  className="w-2.5 h-0.5 rounded-full"
                  style={{ backgroundColor: RELATION_COLORS[type.value] }}
                />
                <span className={`text-[10px] text-muted-foreground font-mono ${hidden ? 'line-through' : ''}`}>
                  {`${type.label.toLowerCase().replace(/ /g, '_')}${count > 0 ? ` (${count})` : ''}`}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div ref={containerRef} className="flex-1 min-h-0 w-full rounded-lg overflow-hidden bg-background/50 border">
        {graph.ids.length === 0 ? (
          <div className="w-full h-full flex items-center justify-center text-muted-foreground font-mono text-sm">
            // no paper relationships to visualize yet
          </div>
        ) : !graphData ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3 px-8 text-muted-foreground font-mono text-xs">
            <div className="flex items-center gap-2">
              <SpinnerLoader className="w-3.5 h-3.5" />
              <span>{`laying_out_${graph.ids.length}_papers... ${Math.round(progress * 100)}%`}</span>
            </div>
            <Progress value={progress * 100} className="h-1.5 w-full max-w-xs" />
          </div>
        ) : dimensions.width === 0 ? (
          <div className="w-full h-full flex items-center justify-center text-muted-foreground font-mono text-sm">
            // loading graph...
          </div>
        ) : (
          <ForceGraph2D
            ref={graphRef}
            graphData={graphData}
            width={dimensions.width}
            height={dimensions.height}
            nodeCanvasObject={nodeCanvasObject}
            onNodeClick={handleNodeClick}
            onNodeHover={handleNodeHover}
            nodePointerAreaPaint={nodePointerAreaPaint}
            linkPointerAreaPaint={linkPointerAreaPaint}
            nodeLabel={noTooltip}
            onNodeDragEnd={handleNodeDragEnd}
            linkColor={linkColor}
            linkWidth={linkWidth}
            linkVisibility={linkVisibility}
            onRenderFramePost={drawLabels}
            linkDirectionalArrowLength={linkArrowLength}
            linkDirectionalArrowRelPos={1}
            linkDirectionalArrowColor={linkArrowColor}
            onEngineStop={handleEngineStop}
            warmupTicks={0}
            cooldownTicks={0}
            enableNodeDrag={true}
            enableZoomInteraction={true}
            enablePanInteraction={true}
            backgroundColor="transparent"
          />
        )}
      </div>
    </div>
  );
}
