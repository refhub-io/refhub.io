import { afterEach, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Bibbi from './Bibbi';
// the shared site header and footer open the help center
vi.mock('@/contexts/KeyboardContext', () => ({ useKeyboardContext: () => ({ openHelpOverlay: () => {} }) }));

const auth = vi.hoisted(() => ({ value: { user: null as null | { id: string } } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth.value }));

afterEach(() => {
  vi.restoreAllMocks();
  document.documentElement.classList.remove('dark');
});

it('previews the three tools by keyboard without asking for a key or a prompt', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const user = userEvent.setup();
  render(<MemoryRouter><Bibbi /></MemoryRouter>);

  expect(screen.getByText(/bring your own language model API key/i)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /sign in to chat with bibbi/ })).toHaveAttribute('href', '/auth');
  screen.getByRole('tab', { name: 'find papers' }).focus();
  for (const tool of ['refhub-skill', 'refhub-paper-drafter', 'refhub-cli']) {
    expect(await screen.findByRole('link', { name: tool })).toHaveAttribute('href', `https://github.com/refhub-io/${tool}`);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    if (tool !== 'refhub-cli') await user.keyboard('{ArrowRight}');
  }
  expect(screen.getByText(/refhub items search/)).toBeVisible();
});

it("greets with bibbi doing a lab experiment, on the pink tile, as the page's one large picture", () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  render(<MemoryRouter><Bibbi /></MemoryRouter>);
  const tiles = document.querySelectorAll('[data-bibbi-reaction]');
  expect(tiles).toHaveLength(1);
  const tile = tiles[0];
  expect(tile.getAttribute('data-bibbi-reaction')).toBe('lab-experiment');
  expect(tile.querySelector('img[src="/assets/bibbi/reactions/lab-experiment.webp"]')!.getAttribute('alt')).toMatch(/bibbi/);
  // it fills the hero's frame, and the tilted outline follows the tile's shape
  expect(tile.className).toContain('w-full');
  expect(tile.parentElement!.querySelector('[aria-hidden="true"].absolute')!.className).toContain('rounded-[30%]');
  expect(document.querySelector('img[src*="bibbi/idea"]')).toBeNull();
});

it('links a signed-in visitor straight to the chat', () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  auth.value = { user: { id: 'u1' } };
  render(<MemoryRouter><Bibbi /></MemoryRouter>);
  expect(screen.getByRole('link', { name: /open bibbi/ })).toHaveAttribute('href', '/bibbi/chat');
  expect(screen.getByText('// research_agent • preview')).toBeInTheDocument();
  auth.value = { user: null };
});

it('shows the bibbi video in the theme and shape that fit the screen', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const { unmount } = render(<MemoryRouter><Bibbi /></MemoryRouter>);
  const video = await screen.findByTestId('bibbi-video');
  expect(video.querySelector('video')).toHaveAttribute('src', '/assets/promo/bibbi/light/wide.mp4');
  // the poster is a progressive picture over the video (blurred placeholder first), not its poster attribute
  expect(video.querySelector('[data-promo-poster] img:not([aria-hidden])')).toHaveAttribute('src', '/assets/promo/bibbi/light/wide-poster.jpg');
  unmount();

  document.documentElement.classList.add('dark');
  const width = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  render(<MemoryRouter><Bibbi /></MemoryRouter>);
  const phone = await screen.findByTestId('bibbi-video');
  await vi.waitFor(() => expect(phone.querySelector('video')).toHaveAttribute('src', '/assets/promo/bibbi/dark/portrait.mp4'));
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
});
