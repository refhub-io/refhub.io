import { describe, expect, it, vi } from 'vitest';
import { scrollToSection } from './scrollToSection';

describe('scrollToSection', () => {
  it("scrolls only the section's own scroll area, vertically, never the page or the dialog sideways", () => {
    const area = document.createElement('div');
    area.setAttribute('data-help-scroll', '');
    const heading = document.createElement('h2');
    area.appendChild(heading);
    document.body.appendChild(area);
    heading.scrollIntoView = vi.fn();
    area.getBoundingClientRect = () => ({ top: 100 } as DOMRect);
    heading.getBoundingClientRect = () => ({ top: 700 } as DOMRect);
    area.scrollTop = 50;
    scrollToSection(heading, { offset: 80 });
    expect(heading.scrollIntoView).not.toHaveBeenCalled();
    expect(area.scrollTop).toBe(50 + 600 - 80);
    expect(heading.hasAttribute('data-help-flash')).toBe(true);
  });

  it('does nothing without an element', () => {
    expect(() => scrollToSection(null)).not.toThrow();
  });
});
