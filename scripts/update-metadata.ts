// Refreshes favicons, metadata.json, per-tool links, and domain registration years.
// Each homepage is fetched once per run; domain years come from public RDAP records.
// Usage: bun run update-metadata [--only metadata|links|domain] [--dry-run] [--limit <n>] [--refresh-older-than <days>]

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { ToolsConfig, Tool, MetadataMap } from '../src/types/index.ts';
import { CONCURRENCY, crawl, pool, USER_AGENT, type CrawlTool, type Extractor } from './lib/homepage-crawl.ts';
import { createMetadataExtractor } from './extractors/metadata.ts';
import { createLinksExtractor, LINKS_SOURCE_DIR, pruneDir } from './lib/tool-links.ts';
import { DOMAIN_SOURCE_DIR, runDomainAges } from './lib/tool-domain.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const toolsPath = path.join(__dirname, '../src/data/tools.json');
const metadataPath = path.join(__dirname, '../src/data/metadata.json');
const faviconsDir = path.join(__dirname, '../public/favicons');

const TIMEOUT_MS = 6000;

function flag(name: string): string | undefined {
    const i = process.argv.indexOf(`--${name}`);
    return i >= 0 ? process.argv[i + 1] : undefined;
}
function positiveInt(name: string): number | undefined {
    const value = flag(name);
    if (value === undefined) return undefined;
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0) throw new Error(`--${name} must be a non-negative integer`);
    return n;
}

const only = flag('only');
if (only !== undefined && !['metadata', 'links', 'domain'].includes(only)) {
    throw new Error('--only must be "metadata", "links", or "domain"');
}
const dryRun = process.argv.includes('--dry-run');
const limit = positiveInt('limit');
const refreshOlderThanDays = positiveInt('refresh-older-than');
const runMetadata = !only || only === 'metadata';
const runLinks = !only || only === 'links';
const runDomain = !only || only === 'domain';

// Ensure favicons directory exists
if (runMetadata && !dryRun && !fs.existsSync(faviconsDir)) {
    fs.mkdirSync(faviconsDir, { recursive: true });
    console.log(`📁 Created favicons directory: ${faviconsDir}`);
}

function extractDomain(url: string): string | null {
    try {
        return new URL(url).hostname.replace(/^www\./, '');
    } catch {
        return null;
    }
}

async function fetchFavicon(tool: Tool): Promise<boolean> {
    if (!tool.url || !tool.slug) return false;

    const domain = extractDomain(tool.url);
    if (!domain) return false;

    const faviconPath = path.join(faviconsDir, `${tool.slug}.png`);

    // Skip if favicon already exists
    if (fs.existsSync(faviconPath)) {
        return true;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
        // Use Google's favicon service to fetch (one-time download, then self-hosted)
        const faviconUrl = `https://www.google.com/s2/favicons?sz=128&domain=${domain}`;
        const response = await fetch(faviconUrl, {
            headers: { "User-Agent": USER_AGENT },
            signal: controller.signal,
        });

        if (!response.ok) return false;

        // Guard against non-image responses (error pages) being cached as icons.
        const contentType = response.headers.get('content-type') || '';
        if (!contentType.startsWith('image/')) return false;

        const buffer = await response.arrayBuffer();
        if (buffer.byteLength < 100) return false;
        fs.writeFileSync(faviconPath, new Uint8Array(buffer));
        return true;

    } catch (err: any) {
        return false;
    } finally {
        clearTimeout(timeoutId);
    }
}

async function main() {
    console.log(`🚀 Starting update (${only ?? 'metadata + links'}${dryRun ? ', dry run' : ''})...\n`);
    const data: ToolsConfig = JSON.parse(fs.readFileSync(toolsPath, 'utf-8'));
    const allTools: Tool[] = data.tools.flatMap((cat) => cat.content).filter((t) => t.slug && t.url);
    const crawlTools: CrawlTool[] = allTools.map((t) => ({ slug: t.slug!, title: t.title, url: t.url }));
    console.log(`Found ${allTools.length} tools (concurrency ${CONCURRENCY}).`);

    // Favicons: fetched once, then self-hosted. Existing files are skipped.
    let faviconsFetched = 0;
    if (runMetadata && !dryRun) {
        await pool(allTools, CONCURRENCY, async (tool) => {
            if (await fetchFavicon(tool)) faviconsFetched++;
        });
    }

    let existingMetadata: MetadataMap = {};
    if (fs.existsSync(metadataPath)) {
        try {
            existingMetadata = JSON.parse(fs.readFileSync(metadataPath, 'utf-8'));
        } catch {
            console.log('Could not read existing metadata, starting fresh.');
        }
    }

    const metadata = runMetadata ? createMetadataExtractor(existingMetadata) : null;
    const links = runLinks ? createLinksExtractor({ dryRun, refreshOlderThanDays }) : null;
    const extractors = [metadata, links].filter((e): e is NonNullable<typeof e> => !!e) as Extractor[];

    const fetched = await crawl(crawlTools, extractors, {
        limit,
        onProgress: (done, total) => {
            if (done % 50 === 0 || done === total) process.stdout.write(`\rFetched ${done}/${total} homepages`);
        },
    });
    console.log(`\n\n✨ Fetched ${fetched} homepage(s).`);

    if (metadata) {
        const results = metadata.finalize(crawlTools);
        console.log(`📊 Metadata entries: ${Object.keys(results).length} (${metadata.fetchedCount()} refreshed)`);
        console.log(`🎨 Favicons stored: ${faviconsFetched}`);
        if (!dryRun) {
            fs.writeFileSync(metadataPath, JSON.stringify(results, null, 2));
            console.log(`💾 Saved metadata to ${metadataPath}`);
        }
    }

    if (links) {
        const pruned = pruneDir(LINKS_SOURCE_DIR, new Set(crawlTools.map((t) => t.slug)), dryRun);
        const s = links.stats;
        console.log(`🔗 Links: ok ${s.ok}, empty ${s.empty}, redirected ${s.redirected}, failed ${s.failed}; pruned ${pruned}`);
        if (links.changed.length) {
            console.log(`   Changed links (${links.changed.length}), review in the diff:`);
            for (const slug of links.changed) console.log(`   - ${slug}`);
        }
    }

    if (runDomain) {
        const domain = await runDomainAges(crawlTools, { dryRun, limit });
        const pruned = pruneDir(DOMAIN_SOURCE_DIR, new Set(crawlTools.map((t) => t.slug)), dryRun);
        const s = domain.stats;
        console.log(`🗓️  Domain years: checked ${domain.checked}; ok ${s.ok}, unknown ${s.unknown}, failed ${s.failed}; pruned ${pruned}`);
        if (domain.stoppedOnRateLimit) console.log('   Stopped early: RDAP rate limit. Run again later to continue.');
    }
    if (dryRun) console.log('\nDry run: nothing was written.');
}

main().catch((err) => {
    console.error('❌ Update failed:', err?.message ?? err);
    process.exit(1);
});
