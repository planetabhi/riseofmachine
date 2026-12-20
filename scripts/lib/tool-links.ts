// Per-tool links storage and the gate between fetched data and the site.
// Source: src/data/tool-links/{slug}.json. Published: public/tool-links/{slug}.json.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { LinkType, ToolLinks } from '../../src/types/index.ts';
import {
    extractLinks,
    LINK_TYPES,
    matchCommunity,
    matchResource,
    normalizeHref,
    registrableDomain,
    type LinksStatus,
} from '../extractors/links.ts';
import type { CrawlTool, Extractor, PageResult } from './homepage-crawl.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const LINKS_SOURCE_DIR = path.join(__dirname, '../../src/data/tool-links');
export const LINKS_PUBLIC_DIR = path.join(__dirname, '../../public/tool-links');

// Types with at least 20% coverage in the dry run (see plans/next-phase.md).
export const PUBLISHED_TYPES: readonly LinkType[] = ['pricing', 'privacy', 'terms', 'x', 'linkedin', 'youtube'];

export const SLUG_RE = /^[a-z0-9-]+$/;
const RETRY_AFTER_DAYS = 7;
const DAY_MS = 86_400_000;

export interface LinksRecord {
    checkedAt: string;
    links: ToolLinks;
    status: LinksStatus;
}

export function sourcePath(slug: string): string {
    if (!SLUG_RE.test(slug)) throw new Error(`Invalid slug: ${JSON.stringify(slug)}`);
    return path.join(LINKS_SOURCE_DIR, `${slug}.json`);
}

export function publicPath(slug: string): string {
    if (!SLUG_RE.test(slug)) throw new Error(`Invalid slug: ${JSON.stringify(slug)}`);
    return path.join(LINKS_PUBLIC_DIR, `${slug}.json`);
}

export function readRecord(slug: string): LinksRecord | null {
    try {
        const raw = JSON.parse(fs.readFileSync(sourcePath(slug), 'utf-8'));
        if (!raw || typeof raw !== 'object' || typeof raw.checkedAt !== 'string' || typeof raw.status !== 'string') return null;
        return { checkedAt: raw.checkedAt, status: raw.status, links: raw.links && typeof raw.links === 'object' ? raw.links : {} };
    } catch {
        return null;
    }
}

// The gate: re-checks every stored URL with the extractor's own rules and drops anything else.
export function validateLinks(raw: unknown, toolUrl: string, types: readonly LinkType[] = PUBLISHED_TYPES): ToolLinks {
    const out: ToolLinks = {};
    if (!raw || typeof raw !== 'object') return out;
    let tool: URL;
    try {
        tool = new URL(toolUrl);
    } catch {
        return out;
    }
    const toolDomain = registrableDomain(tool.hostname);
    for (const type of types) {
        const value = (raw as Record<string, unknown>)[type];
        if (typeof value !== 'string' || value.length > 300 || !value.startsWith('https://')) continue;
        const url = normalizeHref(value, tool);
        if (!url) continue;
        const resource = toolDomain ? matchResource(url, toolDomain) : null;
        const community = matchCommunity(url);
        const ok = (resource && resource[0] === type && resource[1] === value)
            || (community && community[0] === type && community[1].url === value);
        if (ok) out[type] = value;
    }
    return out;
}

export function sortedLinks(links: ToolLinks): ToolLinks {
    const out: ToolLinks = {};
    for (const type of [...LINK_TYPES].sort()) if (links[type]) out[type] = links[type];
    return out;
}

// Writes only when content changes, via a temp file renamed into place. Never follows a symlink.
export function writeIfChanged(file: string, content: string): boolean {
    let existing: string | null = null;
    try {
        const stat = fs.lstatSync(file);
        if (stat.isSymbolicLink() || !stat.isFile()) throw new Error(`Refusing to write non-regular file: ${file}`);
        existing = fs.readFileSync(file, 'utf-8');
    } catch (err: any) {
        if (err?.code !== 'ENOENT') throw err;
    }
    if (existing === content) return false;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, content, { flag: 'wx' });
    fs.renameSync(tmp, file);
    return true;
}

// Deletes {slug}.json files whose slug is not in `keep`. Returns the count removed.
export function pruneDir(dir: string, keep: Set<string>, dryRun = false): number {
    if (!fs.existsSync(dir)) return 0;
    let removed = 0;
    for (const file of fs.readdirSync(dir)) {
        if (!file.endsWith('.json')) continue;
        if (keep.has(file.slice(0, -5))) continue;
        if (!dryRun) fs.unlinkSync(path.join(dir, file));
        removed++;
    }
    return removed;
}

export interface LinksExtractor extends Extractor {
    stats: Record<LinksStatus, number>;
    changed: string[];
}

export function createLinksExtractor(opts: { dryRun: boolean; refreshOlderThanDays?: number; now?: Date }): LinksExtractor {
    const now = opts.now ?? new Date();
    const stats: Record<LinksStatus, number> = { ok: 0, empty: 0, redirected: 0, failed: 0 };
    const changed: string[] = [];
    const ageDays = (iso: string) => (now.getTime() - new Date(iso).getTime()) / DAY_MS;

    return {
        name: 'links',
        stats,
        changed,
        needs(tool: CrawlTool) {
            if (!SLUG_RE.test(tool.slug)) return false;
            const prev = readRecord(tool.slug);
            if (!prev) return true;
            const age = ageDays(prev.checkedAt);
            if (!(age >= 0)) return true;
            if (opts.refreshOlderThanDays !== undefined && age >= opts.refreshOlderThanDays) return true;
            return (prev.status === 'failed' || prev.status === 'redirected') && age >= RETRY_AFTER_DAYS;
        },
        handle(tool: CrawlTool, page: PageResult) {
            const prev = readRecord(tool.slug);
            let status: LinksStatus;
            let links: ToolLinks;
            if (!page.ok || page.insecure) {
                status = 'failed';
                // A transient failure keeps the last good links.
                links = prev?.links ?? {};
            } else {
                const result = extractLinks(page.html, page.finalUrl, tool.url, tool.title);
                status = result.status;
                links = result.links;
            }
            stats[status]++;
            const record: LinksRecord = { checkedAt: now.toISOString(), links: sortedLinks(links), status };
            if (JSON.stringify(prev?.links ?? {}) !== JSON.stringify(record.links)) changed.push(tool.slug);
            if (!opts.dryRun) writeIfChanged(sourcePath(tool.slug), `${JSON.stringify(record, null, 2)}\n`);
        },
    };
}
