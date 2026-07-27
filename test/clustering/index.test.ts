import { describe, it, expect } from 'vitest';
import { buildClusters } from '../../src/clustering';
import type { PageRecord } from '../../src/types';
import { computeDomFingerprint } from '../../src/clustering/domFingerprint';

function page(url: string, html: string): PageRecord {
  return {
    url,
    path: new URL(url).pathname,
    depth: 1,
    status: 'ok',
    links: [],
    requestUrls: [],
    scriptSrcs: [],
    domFingerprint: computeDomFingerprint(html),
  };
}

const TEMPLATE_A = '<html><body><header></header><main><h1></h1><p></p></main></body></html>';
const TEMPLATE_B = '<html><body><header></header><article></article></body></html>';

describe('buildClusters', () => {
  it('groups structurally identical pages under the same url pattern', () => {
    const pages = [
      page('http://example.com/physicians/jane-doe', TEMPLATE_A),
      page('http://example.com/physicians/john-smith', TEMPLATE_A),
      page('http://example.com/blog/hello-world', TEMPLATE_B),
    ];
    const clusters = buildClusters(pages);
    expect(clusters).toHaveLength(2);
    const physicianCluster = clusters.find((c) => c.urlPattern === '/physicians/{slug}');
    expect(physicianCluster?.pageUrls).toHaveLength(2);
  });

  it('merges near-identical fingerprints across different url patterns', () => {
    const pages = [
      page('http://example.com/physicians/jane-doe', TEMPLATE_A),
      page('http://example.com/staff/mary-jones', TEMPLATE_A),
    ];
    const clusters = buildClusters(pages);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].pageUrls).toHaveLength(2);
  });

  it('excludes failed pages from clustering', () => {
    const pages: PageRecord[] = [
      {
        url: 'http://example.com/broken',
        path: '/broken',
        depth: 1,
        status: 'error',
        error: 'timeout',
        links: [],
        requestUrls: [],
        scriptSrcs: [],
        domFingerprint: {},
      },
    ];
    expect(buildClusters(pages)).toHaveLength(0);
  });
});
