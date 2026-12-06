// Runs the analytics graph layout off the main thread (see src/lib/graphLayout.ts).
import { computeGraphLayout, GraphLayoutInput } from '@/lib/graphLayout';

self.onmessage = (event: MessageEvent<{ id: number; input: GraphLayoutInput }>) => {
  const { id, input } = event.data;
  const result = computeGraphLayout(input, (done, total) => self.postMessage({ id, type: 'progress', done, total }));
  self.postMessage({ id, type: 'done', result });
};
