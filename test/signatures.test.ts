import { describe, it, expect } from 'vitest';
import { matchSignatures } from '../src/signatures';

describe('matchSignatures', () => {
  it('detects known signatures', () => {
    const result = matchSignatures(
      [
        'https://maps.googleapis.com/maps/api/js?key=abc',
        'https://www.googletagmanager.com/gtm.js?id=GTM-X',
      ],
      'example.com'
    );
    expect(result.find((r) => r.name === 'Google Maps')).toBeTruthy();
    expect(result.find((r) => r.name === 'Google Tag Manager')).toBeTruthy();
  });

  it('buckets unmatched external domains as unknown third-party', () => {
    const result = matchSignatures(['https://totally-unknown-vendor.example.net/widget.js'], 'example.com');
    const unknown = result.find((r) => r.name === 'unknown third-party');
    expect(unknown?.matchedUrls).toContain('totally-unknown-vendor.example.net');
  });

  it('ignores same-host urls', () => {
    const result = matchSignatures(['https://example.com/app.js'], 'example.com');
    expect(result).toEqual([]);
  });
});
