import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QRCodeDialog } from '../QRCodeDialog';
import type { Vault } from '@/types/database';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

const vault = { id: 'v1', name: 'Transformers', visibility: 'public', public_slug: 'transformers', archived_at: null } as unknown as Vault;
// What the generator returns, plus what an attacker who took over it might add.
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/><script>window.__qrRan = true</script></svg>';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(svg, { status: 200, headers: { 'content-type': 'image/svg+xml' } })));
});
afterEach(() => vi.unstubAllGlobals());

describe('QRCodeDialog', () => {
  it("shows the generator's QR code as an image, so nothing inside the SVG can run in refhub's page", async () => {
    render(<QRCodeDialog vault={vault} />);
    fireEvent.click(screen.getAllByRole('button')[0]);
    const img = await screen.findByRole('img', { name: 'QR code for Transformers' });
    expect(img.tagName).toBe('IMG');
    expect(img.getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
    expect(document.querySelector('script')).toBeNull();
    expect(document.querySelector('.qr-code svg')).toBeNull();
  });
});
