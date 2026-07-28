import { describe, it, expect } from 'vitest';
import { computeDomFingerprint, fingerprintSimilarity } from '../../src/clustering/domFingerprint';

const PAGE_A = '<html><body><header><nav></nav></header><main><section></section><section></section></main></body></html>';
const PAGE_B = '<html><body><header><nav></nav></header><main><section></section><section></section></main></body></html>';
const PAGE_C = '<html><body><header></header><article></article></body></html>';

describe('computeDomFingerprint', () => {
  it('produces identical fingerprints for structurally identical pages', () => {
    expect(computeDomFingerprint(PAGE_A)).toEqual(computeDomFingerprint(PAGE_B));
  });

  it('ignores text content', () => {
    const withText = '<html><body><header>Some Company</header></body></html>';
    const withoutText = '<html><body><header></header></body></html>';
    expect(computeDomFingerprint(withText)).toEqual(computeDomFingerprint(withoutText));
  });
});

describe('fingerprintSimilarity', () => {
  it('scores identical fingerprints as 1', () => {
    const fp = computeDomFingerprint(PAGE_A);
    expect(fingerprintSimilarity(fp, fp)).toBeCloseTo(1);
  });

  it('scores structurally different pages below 0.5', () => {
    const fpA = computeDomFingerprint(PAGE_A);
    const fpC = computeDomFingerprint(PAGE_C);
    expect(fingerprintSimilarity(fpA, fpC)).toBeLessThan(0.5);
  });
});
