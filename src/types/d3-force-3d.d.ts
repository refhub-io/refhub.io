// The parts of d3-force-3d (no published types) that src/lib/graphLayout.ts uses, in 2D. A force's
// setters return the force, so calls chain; the simulation reads and moves the nodes it's given.
declare module 'd3-force-3d' {
  interface Force {
    (alpha: number): void;
  }
  interface ManyBodyForce extends Force {
    strength(value: number): ManyBodyForce;
    theta(value: number): ManyBodyForce;
    distanceMax(value: number): ManyBodyForce;
  }
  interface LinkForce extends Force {
    distance(value: number): LinkForce;
  }
  interface PositionForce extends Force {
    strength(value: number): PositionForce;
  }
  interface Simulation {
    force(name: string, force: Force | null): Simulation;
    stop(): Simulation;
    tick(iterations?: number): Simulation;
    alphaMin(): number;
    alphaDecay(): number;
    alphaDecay(value: number): Simulation;
  }
  export function forceSimulation(nodes: object[], numDimensions?: number): Simulation;
  export function forceManyBody(): ManyBodyForce;
  export function forceLink(links: object[]): LinkForce;
  export function forceCollide<N>(radius: (node: N) => number): Force;
  export function forceX(): PositionForce;
  export function forceY(): PositionForce;
}
