// Phase 1 dry run: fetch a stratified sample of tool homepages and report links coverage.
// Writes nothing to the repo; per-tool details go to a temp file.
// Usage: bun run scripts/links-dry-run.ts [--limit 100] [--seed 42]

import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { CONCURRENCY, fetchPage, pool } from './lib/homepage-crawl.ts';
import { extractLinks, LINK_TYPES, type LinksStatus } from './extractors/links.ts';
import type { ToolLinks, ToolsConfig } from '../src/types/index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const toolsPath = path.join(__dirname, '../src/data/tools.json');

const THRESHOLD = 0.2;

function arg(name: string, fallback: number): number {
    const i = process.argv.indexOf(`--${name}`);
    const n = i >= 0 ? Number(process.argv[i + 1]) : NaN;
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

function mulberry32(seed: number) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

interface Sampled {
    slug: string;
    title: string;
    url: string;
    category: string;
}

// Round-robin across shuffled categories so every category is represented.
function sample(config: ToolsConfig, limit: number, seed: number): Sampled[] {
    const rand = mulberry32(seed);
    const queues = config.tools.map((cat) => {
        const items = cat.content
            .filter((t) => t.slug && t.url)
            .map((t) => ({ slug: t.slug!, title: t.title, url: t.url, category: cat.category }));
        for (let i = items.length - 1; i > 0; i--) {
            const j = Math.floor(rand() * (i + 1));
            [items[i], items[j]] = [items[j]!, items[i]!];
        }
        return items;
    });
    const out: Sampled[] = [];
    while (out.length < limit && queues.some((q) => q.length)) {
        for (const q of queues) {
            const next = q.shift();
            if (next && out.length < limit) out.push(next);
        }
    }
    return out;
}

interface Row {
    slug: string;
    category: string;
    status: LinksStatus;
    reason?: string;
    links: ToolLinks;
}

async function processTool(tool: Sampled): Promise<Row> {
    const page = await fetchPage(tool.url);
    if (!page.ok) return { slug: tool.slug, category: tool.category, status: 'failed', reason: page.reason, links: {} };
    if (page.insecure) return { slug: tool.slug, category: tool.category, status: 'failed', reason: 'insecure-hop', links: {} };
    const result = extractLinks(page.html, page.finalUrl, tool.url, tool.title);
    return { slug: tool.slug, category: tool.category, ...result };
}

const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(1)}%` : '-');

async function main() {
    const limit = arg('limit', 100);
    const seed = arg('seed', 42);
    const config: ToolsConfig = JSON.parse(fs.readFileSync(toolsPath, 'utf-8'));
    const tools = sample(config, limit, seed);

    console.log(`Dry run: ${tools.length} tools across ${new Set(tools.map((t) => t.category)).size} categories (seed ${seed}). Nothing is written to the repo.\n`);
    const started = Date.now();
    const rows: Row[] = new Array(tools.length);
    await pool(tools.map((tool, i) => ({ tool, i })), CONCURRENCY, async ({ tool, i }) => {
        rows[i] = await processTool(tool);
    });
    const seconds = ((Date.now() - started) / 1000).toFixed(1);

    const byStatus = new Map<string, number>();
    for (const r of rows) byStatus.set(r.status, (byStatus.get(r.status) ?? 0) + 1);
    const reasons = new Map<string, number>();
    for (const r of rows) if (r.reason) reasons.set(r.reason, (reasons.get(r.reason) ?? 0) + 1);

    const reachable = rows.filter((r) => r.status === 'ok' || r.status === 'empty').length;
    console.log(`Status (${seconds}s):`);
    for (const s of ['ok', 'empty', 'redirected', 'failed']) console.log(`  ${s.padEnd(11)} ${String(byStatus.get(s) ?? 0).padStart(4)}`);
    if (reasons.size) console.log(`  failed by reason: ${[...reasons].map(([k, v]) => `${k}=${v}`).join(', ')}`);

    console.log(`\nCoverage per link type (of ${rows.length} sampled / of ${reachable} reachable), threshold ${THRESHOLD * 100}% of sampled:`);
    for (const type of LINK_TYPES) {
        const n = rows.filter((r) => r.links[type]).length;
        const verdict = n / rows.length >= THRESHOLD ? 'keep' : 'drop';
        console.log(`  ${type.padEnd(10)} ${String(n).padStart(4)}  ${pct(n, rows.length).padStart(6)}  ${pct(n, reachable).padStart(6)}  ${verdict}`);
    }

    const outFile = path.join(os.tmpdir(), `links-dry-run-${seed}-${tools.length}.json`);
    fs.writeFileSync(outFile, JSON.stringify(rows, null, 2));
    console.log(`\nPer-tool details: ${outFile}`);
}

main();
