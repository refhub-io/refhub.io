// "/" sits outside the app shell (#511), so for someone signed in it sends them to /dashboard, inside
// it, rather than drawing the Dashboard itself: the Dashboard needs the shell, and drawn here it
// crashed the app for everyone landing on "/" after signing in (3.21.0).
import { readFileSync, readdirSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, loading: false }) }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: { id: 'p1', is_setup: true }, loading: false }) }));
vi.mock('./lazyPages', () => ({ pages: { Dashboard: () => <p>dashboard drawn outside the shell</p>, ProfileEdit: () => <p>profile setup</p> } }));
import Index from './Index';

describe('Index ("/")', () => {
  it('sends someone signed in to /dashboard, inside the app shell', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/dashboard" element={<p>dashboard route</p>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('dashboard route')).toBeInTheDocument();
    expect(screen.queryByText('dashboard drawn outside the shell')).toBeNull();
  });

  it('renders no page that needs the app shell', () => {
    const shellPages = readdirSync('src/pages')
      .filter((f) => f.endsWith('.tsx') && !f.includes('.test.'))
      .filter((f) => /useAppShell|useShellDropHandler/.test(readFileSync(`src/pages/${f}`, 'utf8')))
      .map((f) => f.replace('.tsx', ''));
    expect(shellPages).toContain('Dashboard');
    const index = readFileSync('src/pages/Index.tsx', 'utf8');
    for (const page of shellPages) expect(index).not.toMatch(new RegExp(`<${page}[\\s/>]`));
  });
});
