#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { crawl } from './crawl.js';
import { writeCrawlResult, defaultOutputPath } from './output.js';
import { CrawlAbortedError } from './types.js';
import type { CrawlOptions } from './types.js';

export interface ParsedCliArgs {
  domain: string;
  options: Partial<CrawlOptions>;
  outPath?: string;
}

function parsePositiveInt(value: string, flagName: string): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`Invalid value for --${flagName}: "${value}" (must be a positive number)`);
  }
  return n;
}

export function parseCliArgs(argv: string[]): ParsedCliArgs {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      'max-pages': { type: 'string' },
      'max-depth': { type: 'string' },
      out: { type: 'string' },
    },
  });

  const domain = positionals[0];
  if (!domain) {
    throw new Error('Usage: crawl <domain> [--max-pages N] [--max-depth N] [--out path]');
  }

  return {
    domain,
    options: {
      ...(values['max-pages'] ? { maxPages: parsePositiveInt(values['max-pages'], 'max-pages') } : {}),
      ...(values['max-depth'] ? { maxDepth: parsePositiveInt(values['max-depth'], 'max-depth') } : {}),
    },
    outPath: values.out,
  };
}

async function main() {
  let parsed: ParsedCliArgs;
  try {
    parsed = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
    return;
  }

  try {
    const result = await crawl(parsed.domain, parsed.options);
    const outPath = parsed.outPath ?? defaultOutputPath(result.domain);
    await writeCrawlResult(result, outPath);
    console.log(
      `Crawl complete: ${result.pages.length} pages, ${result.clusters.length} clusters, ${result.integrations.length} integrations.`
    );
    console.log(`Written to ${outPath}`);
  } catch (err) {
    if (err instanceof CrawlAbortedError) {
      console.error(`Crawl aborted: ${err.message}`);
    } else {
      console.error(`Crawl failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    process.exit(1);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
