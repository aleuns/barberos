// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./marketingSite', () => ({
  getApiOrigin: () => 'https://api.turnogestor.com/api',
}));

vi.mock('./publicLandingRouting', () => ({
  resolveHostLandingSlug: vi.fn(),
}));

import { api, resolveAssetUrl } from './api';
import { resolveHostLandingSlug } from './publicLandingRouting';

const originalBaseUrl = api.defaults.baseURL;

afterEach(() => {
  api.defaults.baseURL = originalBaseUrl;
  vi.mocked(resolveHostLandingSlug).mockReset();
});

describe('resolveAssetUrl', () => {
  it('uses the API origin for relative uploads on a public account subdomain', () => {
    api.defaults.baseURL = '/api';
    vi.mocked(resolveHostLandingSlug).mockReturnValue('grego');

    expect(resolveAssetUrl('/uploads/system/landing-assistant/RESTING.gif'))
      .toBe('https://api.turnogestor.com/uploads/system/landing-assistant/RESTING.gif');
  });

  it('keeps relative uploads on the current origin outside public account subdomains', () => {
    api.defaults.baseURL = '/api';
    vi.mocked(resolveHostLandingSlug).mockReturnValue(null);

    expect(resolveAssetUrl('/uploads/system/landing-assistant/RESTING.gif'))
      .toBe(`${window.location.origin}/uploads/system/landing-assistant/RESTING.gif`);
  });
});