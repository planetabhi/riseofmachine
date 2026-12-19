// Fetches each tool homepage at most once per run and hands it to every extractor
// that asked for that tool. HTML is kept in memory only while extractors run.

import { safeHttpRequest } from './safe-http.ts';

export interface CrawlTool {
    slug: string;
    title: string;
    url: string;
}

export type PageResult =
    | { ok: true; finalUrl: string; insecure: boolean; html: string }
    | { ok: false; reason: string };

export interface Extractor {
    name: string;
    needs(tool: CrawlTool): boolean;
    handle(tool: CrawlTool, page: PageResult): void;
}

export const CONCURRENCY = 25;
const TIMEOUT_MS = 6000;
const TOTAL_TIMEOUT_MS = 20000;
const MAX_BYTES = 2_000_000;
const MAX_REDIRECTS = 5;
export const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export async function fetchPage(url: string): Promise<PageResult> {
    try {
        const response = await safeHttpRequest(url, {
            method: 'GET',
            timeoutMs: TIMEOUT_MS,
            totalTimeoutMs: TOTAL_TIMEOUT_MS,
            maxBytes: MAX_BYTES,
            maxRedirects: MAX_REDIRECTS,
            headers: { 'User-Agent': USER_AGENT },
        });
        if (response.status < 200 || response.status >= 300) return { ok: false, reason: `status-${response.status}` };
        const contentType = response.headers['content-type'];
        if (contentType && !String(contentType).includes('text/html')) return { ok: false, reason: 'non-html' };
        return { ok: true, finalUrl: response.url, insecure: response.insecure, html: response.body.toString('utf-8') };
    } catch (err: any) {
        return { ok: false, reason: typeof err?.code === 'string' ? err.code : 'fetch-error' };
    }
}

// Rolling pool: a slow item never holds up the rest.
export async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>): Promise<void> {
    let next = 0;
    const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
        while (next < items.length) await fn(items[next++]!);
    });
    await Promise.all(workers);
}

export async function crawl(
    tools: CrawlTool[],
    extractors: Extractor[],
    opts: { limit?: number; onProgress?: (done: number, total: number) => void } = {},
): Promise<number> {
    let jobs = tools
        .map((tool) => ({ tool, wanted: extractors.filter((e) => e.needs(tool)) }))
        .filter((job) => job.wanted.length > 0);
    if (opts.limit) jobs = jobs.slice(0, opts.limit);

    let done = 0;
    await pool(jobs, CONCURRENCY, async ({ tool, wanted }) => {
        const page = await fetchPage(tool.url);
        for (const extractor of wanted) extractor.handle(tool, page);
        opts.onProgress?.(++done, jobs.length);
    });
    return jobs.length;
}
