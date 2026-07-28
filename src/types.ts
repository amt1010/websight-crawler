export interface CrawlOptions {
  maxPages: number;
  maxDepth: number;
  delayMs: number;
}

export interface PageRecord {
  url: string;
  path: string;
  depth: number;
  status: 'ok' | 'error';
  error?: string;
  links: string[];
  requestUrls: string[];
  scriptSrcs: string[];
  domFingerprint: Record<string, number>;
  html: string;
  screenshot: Buffer;
}

export interface DetectedIntegration {
  name: string;
  category: string;
  matchedUrls: string[];
}

export interface Cluster {
  id: string;
  urlPattern: string;
  pageUrls: string[];
  representativeFingerprint: Record<string, number>;
}

export interface CrawlResult {
  domain: string;
  crawledAt: string;
  pages: PageRecord[];
  clusters: Cluster[];
  integrations: DetectedIntegration[];
  errors: { url: string; error: string }[];
}

export class CrawlAbortedError extends Error {}
