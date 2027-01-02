// Where onboarding puts its dialog and the note beside the highlighted spot, so neither covers the
// other: the dialog moves away from the highlight, and the note avoids the dialog.

export interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

export type DockSide = 'left' | 'right' | 'center';

/** From this width the sidebar (and so most highlights) shows beside the page. */
const DOCK_FROM = 1024;

/** The dialog's centre for each side (it keeps its translate(-50%)): 2rem from the edge, or the middle. */
export const DOCK_LEFT: Record<DockSide, string> = {
  center: '50%',
  right: 'calc(100% - min(95vw, 32rem) / 2 - 2rem)',
  left: 'calc(min(95vw, 32rem) / 2 + 2rem)',
};

/** The side away from the highlight: a highlight on the left sends the dialog right, and the other way round. */
export function dockSide(target: Box | null, viewportWidth: number): DockSide {
  if (!target || viewportWidth < DOCK_FROM) return 'center';
  return target.left + target.width / 2 < viewportWidth / 2 ? 'right' : 'left';
}

const NOTE_WIDTH = 220;
const NOTE_HEIGHT = 80; // a heading and a line or two
const GAP = 14;
const EDGE = 12;

const overlaps = (a: Box, b: Box) =>
  a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top;

/**
 * The note's place: right of the target, else left of it, else below, else above; the first that
 * fits on screen and stays clear of the obstacle (the dialog). With none clear, the old clamp.
 */
export function placeTooltip(target: Box, viewport: { width: number; height: number }, obstacle: Box | null) {
  const midTop = Math.min(Math.max(EDGE, target.top + target.height / 2 - 34), viewport.height - NOTE_HEIGHT);
  const clampLeft = (left: number) => Math.min(Math.max(EDGE, left), viewport.width - NOTE_WIDTH - EDGE);
  const candidates = [
    { left: target.left + target.width + GAP, top: midTop },
    { left: target.left - NOTE_WIDTH - GAP, top: midTop },
    { left: clampLeft(target.left), top: target.top + target.height + GAP },
    { left: clampLeft(target.left), top: target.top - NOTE_HEIGHT - GAP },
  ];
  const fits = ({ left, top }: { left: number; top: number }) =>
    left >= EDGE - 0.5 && left + NOTE_WIDTH <= viewport.width - EDGE + 0.5 && top >= EDGE - 0.5 && top + NOTE_HEIGHT <= viewport.height - EDGE + 0.5;
  const clear = ({ left, top }: { left: number; top: number }) =>
    !obstacle || !overlaps({ left, top, width: NOTE_WIDTH, height: NOTE_HEIGHT }, obstacle);
  const best = candidates.find((c) => fits(c) && clear(c)) ?? candidates.find(fits) ?? { left: clampLeft(target.left), top: midTop };
  return { left: best.left, top: best.top, width: NOTE_WIDTH };
}
