// The parts of d3-force-3d (no published types) that src/lib/graphLayout.ts uses, in 2D.
declare module 'd3-force-3d' {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  interface Force {
    (alpha: number): void;
  }
  interface Simulation {
    force(name: string, force: any): Simulation;
    stop(): Simulation;
    tick(iterations?: number): Simulation;
    alphaMin(): number;
    alphaDecay(): number;
    alphaDecay(value: number): Simulation;
  }
  export function forceSimulation(nodes: any[], numDimensions?: number): Simulation;
  export function forceManyBody(): Force & { strength(value: number): any; theta(value: number): any; distanceMax(value: number): any };
  export function forceLink(links: any[]): Force & { distance(value: number): any };
  export function forceCollide(radius: (node: any) => number): Force;
  export function forceX(): Force & { strength(value: number): any };
  export function forceY(): Force & { strength(value: number): any };
}
