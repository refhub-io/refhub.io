import { describe, expect, it } from 'vitest';
import { DOCK_LEFT, dockSide, placeTooltip } from './onboardingPlacement';

const viewport = { width: 1400, height: 900 };
const sidebarTarget = { top: 640, left: 8, width: 272, height: 56 }; // new_vault, in the sidebar
const headerTarget = { top: 80, left: 1240, width: 120, height: 48 }; // + paper, top right

describe('dockSide: the onboarding dialog moves away from what it points at', () => {
  it('a target on the left puts the dialog on the right, and the other way round', () => {
    expect(dockSide(sidebarTarget, 1400)).toBe('right');
    expect(dockSide(headerTarget, 1400)).toBe('left');
  });
  it('stays centred on narrower screens, or with nothing highlighted', () => {
    expect(dockSide(sidebarTarget, 1000)).toBe('center');
    expect(dockSide(null, 1400)).toBe('center');
  });
  it('each side is a left position for the dialog\'s centre', () => {
    expect(DOCK_LEFT.center).toBe('50%');
    expect(DOCK_LEFT.right).toMatch(/calc\(100%/);
    expect(DOCK_LEFT.left).toMatch(/calc\(/);
  });
});

describe('placeTooltip: the note beside the highlight never sits under the dialog', () => {
  it('goes right of the target when there is room and nothing in the way', () => {
    expect(placeTooltip(sidebarTarget, viewport, null)).toMatchObject({ left: 8 + 272 + 14 });
  });

  it('when the dialog covers the right side, it goes below the target instead', () => {
    const dialog = { top: 100, left: 480, width: 512, height: 700 };
    const place = placeTooltip(sidebarTarget, { width: 1024, height: 900 }, dialog);
    const box = { left: place.left, right: place.left + place.width, top: place.top, bottom: place.top + 80 };
    const overlaps = box.left < dialog.left + dialog.width && box.right > dialog.left && box.top < dialog.top + dialog.height && box.bottom > dialog.top;
    expect(overlaps).toBe(false);
  });

  it('a target on the right with the dialog on the left: the note goes left of the target', () => {
    const dialog = { top: 100, left: 32, width: 512, height: 700 };
    const place = placeTooltip(headerTarget, viewport, dialog);
    expect(place.left + place.width).toBeLessThanOrEqual(headerTarget.left);
  });
});
