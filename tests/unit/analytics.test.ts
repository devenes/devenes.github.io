import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANALYTICS_CONFIG, getUmamiScriptAttributes } from '../../src/data/analytics';
import { trackUmamiEvent } from '../../src/utils/analytics';

describe('Umami Cloud Analytics Configuration & Tracking Helper', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('matches the shared turan-dock Umami Cloud website ID and devenes.github.io domain scope', () => {
    const attrs = getUmamiScriptAttributes(ANALYTICS_CONFIG);

    expect(attrs).toEqual({
      src: 'https://cloud.umami.is/script.js',
      websiteId: '8eaa5053-0b42-46dd-b582-fd6fd47691db',
      domains: 'devenes.github.io',
    });
  });

  it('rejects disabled, invalid UUID, non-HTTPS, or domainless analytics configs', () => {
    expect(getUmamiScriptAttributes({ ...ANALYTICS_CONFIG, enabled: false })).toBeNull();
    expect(getUmamiScriptAttributes({ ...ANALYTICS_CONFIG, websiteId: 'not-a-uuid' })).toBeNull();
    expect(
      getUmamiScriptAttributes({ ...ANALYTICS_CONFIG, scriptUrl: 'http://cloud.umami.is/script.js' })
    ).toBeNull();
    expect(getUmamiScriptAttributes({ ...ANALYTICS_CONFIG, domains: [] })).toBeNull();
  });

  it('safely delegates custom events to window.umami.track and caps event names at 50 chars', () => {
    const track = vi.fn();
    vi.stubGlobal('window', { umami: { track } });

    trackUmamiEvent('Map: Select City', { city: 'istanbul-tr', source: 'pin' });
    expect(track).toHaveBeenCalledWith('Map: Select City', {
      city: 'istanbul-tr',
      source: 'pin',
    });

    trackUmamiEvent('   ');
    expect(track).toHaveBeenCalledTimes(1);

    const longName = 'A'.repeat(70);
    trackUmamiEvent(longName);
    expect(track).toHaveBeenLastCalledWith('A'.repeat(50));
  });

  it('never throws when window.umami is absent or throws an error', () => {
    vi.stubGlobal('window', {});
    expect(() => trackUmamiEvent('Archive: Open', { source: 'trigger' })).not.toThrow();

    vi.stubGlobal('window', {
      umami: {
        track: () => {
          throw new Error('blocked');
        },
      },
    });
    expect(() => trackUmamiEvent('Archive: Open', { source: 'trigger' })).not.toThrow();
  });
});
