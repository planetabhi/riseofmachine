// Domain registration year from public RDAP records, one file per tool.
// Source: src/data/tool-domain/{slug}.json. Only the year is published (via generate-tool-links).

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { safeHttpRequest } from './safe-http.ts';
import { pool, USER_AGENT, type CrawlTool } from './homepage-crawl.ts';
import { registrableDomain } from '../extractors/links.ts';
import { SLUG_RE, writeIfChanged } from './tool-links.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DOMAIN_SOURCE_DIR = path.join(__dirname, '../../src/data/tool-domain');

// IANA's RDAP bootstrap maps each TLD to its registry's RDAP server.
const BOOTSTRAP_URL = 'https://data.iana.org/rdap/dns.json';
const CONCURRENCY = 2;
const MAX_CONSECUTIVE_429 = 5;
const DAY_MS = 86_400_000;
const RETRY_FAILED_DAYS = 30;
const RETRY_UNKNOWN_DAYS = 90;
export const MIN_YEAR = 1985;

export type DomainStatus = 'ok' | 'unknown' | 'failed';

export interface DomainRecord {
    checkedAt: string;
    registeredYear?: number;
    status: DomainStatus;
}

export function domainPath(slug: string): string {
    if (!SLUG_RE.test(slug)) throw new Error(`Invalid slug: ${JSON.stringify(slug)}`);
    return path.join(DOMAIN_SOURCE_DIR, `${slug}.json`);
}

export function isValidYear(year: unknown, now = new Date()): year is number {
    return Number.isInteger(year) && (year as number) >= MIN_YEAR && (year as number) <= now.getUTCFullYear();
}

// Reads the year of the RDAP "registration" event, or null.
export function parseRegistrationYear(rdap: unknown, now = new Date()): number | null {
    const events = (rdap as { events?: unknown })?.events;
    if (!Array.isArray(events)) return null;
    for (const event of events) {
        if (event?.eventAction !== 'registration' || typeof event.eventDate !== 'string') continue;
        const year = new Date(event.eventDate).getUTCFullYear();
        return isValidYear(year, now) ? year : null;
    }
    return null;
}

export function readDomainRecord(slug: string): DomainRecord | null {
    try {
        const raw = JSON.parse(fs.readFileSync(domainPath(slug), 'utf-8'));
        if (!raw || typeof raw.checkedAt !== 'string' || typeof raw.status !== 'string') return null;
        return raw as DomainRecord;
    } catch {
        return null;
    }
}

// Published year only when the record is ok and the year is plausible.
export function publishedYear(slug: string): number | null {
    const record = SLUG_RE.test(slug) ? readDomainRecord(slug) : null;
    return record?.status === 'ok' && isValidYear(record.registeredYear) ? record.registeredYear : null;
}

function needs(slug: string, now: Date): boolean {
    const prev = readDomainRecord(slug);
    if (!prev) return true;
    const age = (now.getTime() - new Date(prev.checkedAt).getTime()) / DAY_MS;
    if (!(age >= 0)) return true;
    if (prev.status === 'failed') return age >= RETRY_FAILED_DAYS;
    if (prev.status === 'unknown') return age >= RETRY_UNKNOWN_DAYS;
    return false;
}

type Lookup = { status: DomainStatus; year?: number; rateLimited?: boolean };

const REQUEST = { method: 'GET' as const, timeoutMs: 8000, totalTimeoutMs: 15000, maxRedirects: 3 };

// TLD -> https RDAP base URL (ending in "/"), from the IANA bootstrap.
export function parseBootstrap(data: unknown): Map<string, string> {
    const map = new Map<string, string>();
    const services = (data as { services?: unknown })?.services;
    if (!Array.isArray(services)) return map;
    for (const service of services) {
        if (!Array.isArray(service) || !Array.isArray(service[0]) || !Array.isArray(service[1])) continue;
        const base = service[1].find((u: unknown) => typeof u === 'string' && u.startsWith('https://'));
        if (!base) continue;
        for (const tld of service[0]) {
            if (typeof tld === 'string') map.set(tld.toLowerCase(), base.endsWith('/') ? base : `${base}/`);
        }
    }
    return map;
}

async function loadBootstrap(): Promise<Map<string, string>> {
    const res = await safeHttpRequest(BOOTSTRAP_URL, {
        ...REQUEST,
        maxBytes: 1_000_000,
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
    });
    if (res.status !== 200) throw new Error(`RDAP bootstrap returned ${res.status}`);
    return parseBootstrap(JSON.parse(res.body.toString('utf-8')));
}

async function lookup(domain: string, base: string, now: Date): Promise<Lookup> {
    try {
        const res = await safeHttpRequest(`${base}domain/${encodeURIComponent(domain)}`, {
            ...REQUEST,
            maxBytes: 300_000,
            headers: { Accept: 'application/rdap+json', 'User-Agent': USER_AGENT },
        });
        if (res.status === 429) return { status: 'failed', rateLimited: true };
        if (res.status === 404) return { status: 'unknown' };
        if (res.status < 200 || res.status >= 300) return { status: 'failed' };
        const year = parseRegistrationYear(JSON.parse(res.body.toString('utf-8')), now);
        return year ? { status: 'ok', year } : { status: 'unknown' };
    } catch {
        return { status: 'failed' };
    }
}

export interface DomainRunResult {
    checked: number;
    stats: Record<DomainStatus, number>;
    stoppedOnRateLimit: boolean;
}

export async function runDomainAges(
    tools: CrawlTool[],
    opts: { dryRun: boolean; limit?: number; now?: Date },
): Promise<DomainRunResult> {
    const now = opts.now ?? new Date();
    let jobs = tools.filter((t) => SLUG_RE.test(t.slug) && needs(t.slug, now));
    if (opts.limit) jobs = jobs.slice(0, opts.limit);
    const bootstrap = jobs.length ? await loadBootstrap() : new Map<string, string>();

    const stats: Record<DomainStatus, number> = { ok: 0, unknown: 0, failed: 0 };
    const byDomain = new Map<string, Promise<Lookup>>();
    let consecutive429 = 0;
    let stopped = false;

    await pool(jobs, CONCURRENCY, async (tool) => {
        if (stopped) return;
        let domain: string | null = null;
        try {
            domain = registrableDomain(new URL(tool.url).hostname);
        } catch { /* invalid URL */ }
        let result: Lookup;
        const base = domain ? bootstrap.get(domain.slice(domain.lastIndexOf('.') + 1)) : undefined;
        if (!domain || !base) {
            // No registrable domain, or the TLD's registry has no RDAP service.
            result = { status: 'unknown' };
        } else {
            let pending = byDomain.get(domain);
            if (!pending) {
                pending = lookup(domain, base, now);
                byDomain.set(domain, pending);
            }
            result = await pending;
        }
        if (result.rateLimited) {
            if (++consecutive429 >= MAX_CONSECUTIVE_429) stopped = true;
            return;
        }
        consecutive429 = 0;
        stats[result.status]++;
        const record: DomainRecord = {
            checkedAt: now.toISOString(),
            ...(result.year ? { registeredYear: result.year } : {}),
            status: result.status,
        };
        if (!opts.dryRun) writeIfChanged(domainPath(tool.slug), `${JSON.stringify(record, null, 2)}\n`);
    });

    return { checked: jobs.length, stats, stoppedOnRateLimit: stopped };
}
