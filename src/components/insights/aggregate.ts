// Data model and pure aggregations for /insights. Shared by the generator, the page, and the charts.

import { group } from 'd3-array';

export const PRICING = ['Free', 'Freemium', 'Open-source', 'Paid', 'Other'] as const;
export type Pricing = (typeof PRICING)[number];
export const PRICING_SLUG: Record<Pricing, string> = {
    Free: 'free',
    Freemium: 'freemium',
    'Open-source': 'open-source',
    Paid: 'paid',
    Other: 'other',
};

export const SLUG_RE = /^[a-z0-9-]+$/;

// .io is absent on purpose: its registry doesn't publish registration dates.
export const ENDINGS = ['ai', 'com', 'app', 'org', 'other'] as const;
export type Ending = (typeof ENDINGS)[number];
export const ENDING_LABELS: Record<Ending, string> = { ai: '.ai', com: '.com', app: '.app', org: '.org', other: 'Other' };
export const ENDINGS_FROM = 2020;

export interface ToolRow {
    s: string; // slug
    t: string; // title
    c: string; // category id
    p: Pricing;
    y: number | null; // domain registration year
    d: string; // domain ending (last hostname label), '' if unknown
}

export interface InsightsData {
    snapshot: string; // YYYY-MM-DD
    categories: Record<string, string>; // id -> title
    tools: ToolRow[];
}

export function pricingOf(tag: unknown): Pricing {
    return typeof tag === 'string' && tag !== 'Other' && (PRICING as readonly string[]).includes(tag)
        ? (tag as Pricing)
        : 'Other';
}

export function endingOf(url: string): string {
    try {
        const label = new URL(url).hostname.toLowerCase().split('.').pop() ?? '';
        return /^[a-z0-9-]{2,63}$/.test(label) ? label : '';
    } catch {
        return '';
    }
}

export const endingGroup = (d: string): Ending =>
    (ENDINGS as readonly string[]).includes(d) && d !== 'other' ? (d as Ending) : 'other';

export interface EndingYear {
    year: number;
    total: number;
    counts: Record<Ending, number>;
}

// Domain endings among domains registered each year, from ENDINGS_FROM to the snapshot year.
export function endingsByYear(rows: ToolRow[], toYear: number): EndingYear[] {
    const out: EndingYear[] = [];
    for (let year = ENDINGS_FROM; year <= toYear; year++) {
        const counts = Object.fromEntries(ENDINGS.map((e) => [e, 0])) as Record<Ending, number>;
        let total = 0;
        for (const r of rows) {
            if (r.y !== year || !r.d) continue;
            counts[endingGroup(r.d)]++;
            total++;
        }
        out.push({ year, total, counts });
    }
    return out;
}

// Validates the fetched file; drops any malformed row rather than trusting it.
export function parseData(raw: unknown): InsightsData | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    if (typeof r.snapshot !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.snapshot)) return null;
    if (!r.categories || typeof r.categories !== 'object' || !Array.isArray(r.tools)) return null;
    const categories: Record<string, string> = {};
    for (const [id, title] of Object.entries(r.categories as Record<string, unknown>)) {
        if (SLUG_RE.test(id) && typeof title === 'string') categories[id] = title;
    }
    const tools: ToolRow[] = [];
    for (const t of r.tools as Record<string, unknown>[]) {
        if (!t || typeof t !== 'object') continue;
        const { s, t: title, c, p, y, d } = t;
        if (typeof s !== 'string' || !SLUG_RE.test(s) || typeof title !== 'string') continue;
        if (typeof c !== 'string' || !Object.hasOwn(categories, c)) continue;
        if (y !== null && !Number.isInteger(y)) continue;
        const ending = typeof d === 'string' && /^[a-z0-9-]{2,63}$/.test(d) ? d : '';
        tools.push({ s, t: title, c, p: pricingOf(p), y: y as number | null, d: ending });
    }
    return { snapshot: r.snapshot, categories, tools };
}

export const snapshotYear = (data: InsightsData): number => Number(data.snapshot.slice(0, 4));

export interface CategoryStat {
    id: string;
    title: string;
    count: number;
    pricing: Record<Pricing, number>;
}

export function byCategory(rows: ToolRow[], categories: Record<string, string>): CategoryStat[] {
    return [...group(rows, (r) => r.c)]
        .map(([id, list]) => {
            const pricing = Object.fromEntries(PRICING.map((p) => [p, 0])) as Record<Pricing, number>;
            for (const r of list) pricing[r.p]++;
            return { id, title: categories[id] ?? id, count: list.length, pricing };
        })
        .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
}

export interface Selection {
    cat?: string;
    pricing?: Pricing;
    year?: number;
    ending?: Ending;
}

export function toolsFor(rows: ToolRow[], sel: Selection): ToolRow[] {
    return rows
        .filter(
            (r) =>
                (sel.cat === undefined || r.c === sel.cat)
                && (sel.pricing === undefined || r.p === sel.pricing)
                && (sel.year === undefined || r.y === sel.year)
                && (sel.ending === undefined || (!!r.d && endingGroup(r.d) === sel.ending)),
        )
        .sort((a, b) => a.t.localeCompare(b.t));
}
