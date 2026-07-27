import { writeFile } from 'node:fs/promises';
import type { CrawlResult } from './types.js';

export function defaultOutputPath(domain: string): string {
  const safe = domain.replace(/[^a-z0-9.-]/gi, '_');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  return `./crawl-${safe}-${timestamp}.json`;
}

export async function writeCrawlResult(result: CrawlResult, outPath: string): Promise<void> {
  await writeFile(outPath, JSON.stringify(result, null, 2), 'utf-8');
}
