import fs from 'fs';
import path from 'path';
import type { ToolsConfig, Category, Tool } from '../../src/types/index.ts';

// Generic terms that would otherwise make every AI tool look similar.
const STOP = new Set([
    'the', 'a', 'an', 'and', 'or', 'for', 'to', 'of', 'with', 'your', 'you',
    'ai', 'app', 'tool', 'tools', 'online', 'free', 'best', 'create', 'generate',
    'make', 'using', 'use', 'from', 'on', 'in', 'by', 'into', 'it', 'is', 'are',
    'that', 'this', 'all', 'platform', 'powered', 'based', 'simple', 'easy',
    'get', 'more', 'new', 'generator', 'way',
]);

const SHORT_TERMS = new Set(['2d', '3d', 'cv', 'hr', 'qa', 'ui', 'ux', 'vr']);

export function tokenize(s: string): Set<string> {
    const set = new Set<string>();
    const text = (s || '').toLowerCase().replace(/\bno[- ]code\b/g, 'nocode');
    // Unicode-aware split drops emoji/punctuation, keeping only word chars.
    for (const w of text.split(/[^\p{L}\p{N}]+/u)) {
        if ((w.length < 3 && !SHORT_TERMS.has(w)) || STOP.has(w)) continue;
        // "news" is not the plural of "new".
        const plural = w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && w !== 'news';
        const singular = plural ? w.slice(0, -1) : w;
        if (!STOP.has(singular)) set.add(singular);
    }
    return set;
}

function domainOf(url: string): string {
    try {
        return new URL(url).hostname.replace(/^www\./, '');
    } catch {
        return '';
    }
}

function jaccard(a: Set<string>, b: Set<string>): number {
    if (!a.size || !b.size) return 0;
    let inter = 0;
    for (const v of a) if (b.has(v)) inter += 1;
    return inter / (a.size + b.size - inter);
}

// Unit-length TF-IDF-style vectors: rare words count for more, listing words count double.
function vectorize(items: Iterable<Item>): void {
    const all = [...items];
    const df = new Map<string, number>();
    for (const item of all) {
        for (const w of new Set([...item.short, ...item.long])) df.set(w, (df.get(w) ?? 0) + 1);
    }
    for (const item of all) {
        let sum = 0;
        for (const w of new Set([...item.short, ...item.long])) {
            const weight = Math.log(all.length / df.get(w)!) * (item.short.has(w) ? 2 : 1);
            item.vector.set(w, weight);
            sum += weight * weight;
        }
        const norm = Math.sqrt(sum) || 1;
        for (const [w, weight] of item.vector) item.vector.set(w, weight / norm);
    }
}

function cosine(a: Map<string, number>, b: Map<string, number>): number {
    let dot = 0;
    for (const [w, weight] of a) dot += weight * (b.get(w) ?? 0);
    return dot;
}

interface Item {
    slug: string;
    primary: string;
    cats: Set<string>;
    tag: string;
    domain: string;
    date: string;
    short: Set<string>;
    long: Set<string>;
    vector: Map<string, number>;
}

const RELATED_LIMIT = 8;
const MIN_SIMILARITY = 0.08;

// Reviewed About text where it exists, otherwise the vendor's meta description.
export function readDescriptions(dataDir: string): Record<string, string> {
    const result: Record<string, string> = {};
    const metadataPath = path.join(dataDir, 'metadata.json');
    if (fs.existsSync(metadataPath)) {
        const metadata: Record<string, { description?: string }> = JSON.parse(fs.readFileSync(metadataPath, 'utf-8'));
        for (const [slug, entry] of Object.entries(metadata)) {
            if (entry.description) result[slug] = entry.description;
        }
    }
    const detailsDir = path.join(dataDir, 'tool-details');
    if (fs.existsSync(detailsDir)) {
        for (const file of fs.readdirSync(detailsDir)) {
            if (!file.endsWith('.json')) continue;
            const { about } = JSON.parse(fs.readFileSync(path.join(detailsDir, file), 'utf-8'));
            if (about) result[file.slice(0, -5)] = about;
        }
    }
    return result;
}

/**
 * Derive related-tool slugs from existing signals (no "alternative-of" data):
 * text similarity (required), boosted by category, slug-map co-listing and pricing tag.
 * Candidate set is scoped to tools sharing a category, so this stays near-linear.
 */
export function computeRelated(
    data: ToolsConfig,
    slugMap: Record<string, string[]>,
    descriptions: Record<string, string>,
): Record<string, string[]> {
    const items = new Map<string, Item>();
    const byCategory = new Map<string, string[]>();

    data.tools.forEach((category: Category) => {
        category.content.forEach((tool: Tool) => {
            const slug = tool.slug;
            if (!slug || items.has(slug)) return;
            const cats = new Set(slugMap[slug] ?? [category.category]);
            items.set(slug, {
                slug,
                primary: slugMap[slug]?.[0] ?? category.category,
                cats,
                tag: tool.tag ?? '',
                domain: domainOf(tool.url ?? ''),
                date: tool['date-added'] ?? '',
                short: tokenize(`${tool.title} ${tool.body}`),
                long: tokenize(descriptions[slug] ?? ''),
                vector: new Map(),
            });
        });
    });
    vectorize(items.values());

    for (const item of items.values()) {
        for (const cat of item.cats) {
            const list = byCategory.get(cat) ?? [];
            list.push(item.slug);
            byCategory.set(cat, list);
        }
    }

    const result: Record<string, string[]> = {};

    for (const x of items.values()) {
        const candidates = new Set<string>();
        for (const cat of x.cats) {
            for (const slug of byCategory.get(cat) ?? []) candidates.add(slug);
        }

        const scored: { slug: string; score: number; date: string }[] = [];
        for (const slug of candidates) {
            if (slug === x.slug) continue;
            const y = items.get(slug)!;
            if (y.domain && y.domain === x.domain) continue; // drop spam clusters

            const sText = cosine(x.vector, y.vector);
            if (sText < MIN_SIMILARITY) continue;
            const sCat = x.primary === y.primary ? 1 : 0;
            const sCol = jaccard(x.cats, y.cats);
            const sTag =
                x.tag && x.tag === y.tag && x.tag !== 'Not available' ? 1 : 0;
            const score = sText * (1 + 0.3 * sCat + 0.2 * sCol + 0.1 * sTag);
            scored.push({ slug, score, date: y.date });
        }

        scored.sort(
            (a, b) =>
                b.score - a.score ||
                new Date(b.date).getTime() - new Date(a.date).getTime() ||
                a.slug.localeCompare(b.slug),
        );
        result[x.slug] = scored.slice(0, RELATED_LIMIT).map((s) => s.slug);
    }

    return result;
}
