import { useEffect, useRef, useState } from 'react';
import { computeGraphLayout, GraphLayoutInput, GraphLayoutResult } from '@/lib/graphLayout';

// Layouts already computed this session, by graph: reopening analytics on an unchanged graph is
// instant. Small, since a graph can be large.
const cache = new Map<string, GraphLayoutResult>();
const CACHE_SIZE = 4;

let nextId = 0;

/**
 * The layout for a graph, computed in a worker (inline where workers aren't available, as in
 * tests). `key` identifies the graph: the same key gives the same layout. Null until it's ready;
 * `progress` says how far it has got.
 */
export function useGraphLayout(key: string, input: GraphLayoutInput | null) {
  const [state, setState] = useState<{ key: string; layout: GraphLayoutResult | null; progress: number }>(() => ({
    key,
    layout: cache.get(key) ?? null,
    progress: 0,
  }));

  // The input is read when the key changes (a new graph means a new key), or when it first arrives.
  const inputRef = useRef(input);
  inputRef.current = input;
  const hasInput = input != null;

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    const cached = cache.get(key);
    if (cached) {
      setState({ key, layout: cached, progress: 1 });
      return;
    }
    setState({ key, layout: null, progress: 0 });
    const finish = (layout: GraphLayoutResult) => {
      cache.set(key, layout);
      if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
      setState({ key, layout, progress: 1 });
    };

    if (typeof Worker === 'undefined') {
      const timer = setTimeout(() => finish(computeGraphLayout(input)), 0);
      return () => clearTimeout(timer);
    }
    const id = ++nextId;
    const worker = new Worker(new URL('../workers/graphLayout.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent) => {
      const message = event.data;
      if (message.id !== id) return;
      if (message.type === 'progress') setState((prev) => ({ ...prev, progress: message.done / message.total }));
      else {
        finish(message.result);
        worker.terminate();
      }
    };
    // The worker's script can fail to load (an older build's file, after a deploy): lay out here instead.
    let fallback: ReturnType<typeof setTimeout> | undefined;
    worker.onerror = (event) => {
      event.preventDefault();
      worker.terminate();
      fallback = setTimeout(() => finish(computeGraphLayout(input)), 0);
    };
    worker.postMessage({ id, input });
    return () => {
      worker.terminate();
      clearTimeout(fallback);
    };
  }, [key, hasInput]);

  const current = state.key === key;
  return { layout: current ? state.layout : null, progress: current ? state.progress : 0 };
}
