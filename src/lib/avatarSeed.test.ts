import { describe, expect, it } from 'vitest';
import { avatarSeed } from './avatarSeed';

describe('avatarSeed', () => {
  it('draws the face from the display name, so the same person looks the same everywhere', () => {
    expect(avatarSeed({ display_name: 'Lin Zhou', username: 'lin_zhou' })).toBe('Lin Zhou');
  });

  it('falls back to the username, then the email before @, then a fixed seed', () => {
    expect(avatarSeed({ display_name: '  ', username: 'lin_zhou' })).toBe('lin_zhou');
    expect(avatarSeed({ username: null, email: 'lin@example.com' })).toBe('lin');
    expect(avatarSeed({})).toBe('user');
  });
});
