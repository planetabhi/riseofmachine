import fs from 'node:fs';
import path from 'node:path';
import alternatives from '../../data/alternatives.json';
import categoryIndex from '../../data/category-index.json';
import summaries from '../../data/tool-summaries.json';
import data from '../../data/tools.json';
import type { Tool } from '../../types';
import { leadSentences, type Enrichment } from '../../utils/alternatives';

export type ListedTool = Tool & { slug: string; category: string };

export interface Comparison {
    tool: ListedTool;
    picks: ListedTool[];
}

const enrichments = import.meta.glob<Enrichment>('../../data/alternatives/*.json', { import: 'default', eager: true });
const details = import.meta.glob<{ about?: string }>('../../data/tool-details/*.json', { import: 'default', eager: true });

const tools = new Map<string, ListedTool>();
for (const { category, content } of data.tools as { category: string; content: Tool[] }[]) {
    for (const tool of content) {
        if (tool.slug && !tools.has(tool.slug)) tools.set(tool.slug, { ...tool, slug: tool.slug, category });
    }
}

export const comparisons: Comparison[] = Object.entries(alternatives)
    .map(([slug, picks]) => ({ tool: tools.get(slug)!, picks: picks.map((p) => tools.get(p)!) }))
    .sort((a, b) => a.tool.title.localeCompare(b.tool.title));

export const hasComparison = (slug: string) => slug in alternatives;

export const hasIcon = (slug: string) => fs.existsSync(path.join(process.cwd(), 'public/favicons', `${slug}.png`));

// Same category first. Starting after the current tool gives every page a link from another one.
export function moreComparisons(tool: ListedTool, limit: number): Comparison[] {
    const at = comparisons.findIndex((c) => c.tool.slug === tool.slug);
    const rest = [...comparisons.slice(at + 1), ...comparisons.slice(0, at)];
    const same = (c: Comparison) => c.tool.category === tool.category;
    return [...rest.filter(same), ...rest.filter((c) => !same(c))].slice(0, limit);
}

export const categoryTitle = (category: string) =>
    (categoryIndex as Record<string, { title: string }>)[category]?.title ?? category;

export const comparisonGroups = Object.keys(categoryIndex)
    .map((category) => ({
        category,
        title: categoryTitle(category),
        items: comparisons.filter((c) => c.tool.category === category),
    }))
    .filter((group) => group.items.length > 0);

export const enrichmentFor = (slug: string): Enrichment | undefined => enrichments[`../../data/alternatives/${slug}.json`];

// Only text we wrote: the reviewed About, then the one-line summary, then the listing.
export async function toolFacts(tool: ListedTool): Promise<{ summary: string; pricingUrl?: string }> {
    const meta = (await import(`../../data/tool-metadata/${tool.slug}.json`)).default as { links?: { pricing?: string } };
    const about = details[`../../data/tool-details/${tool.slug}.json`]?.about;
    const pricingUrl = meta.links?.pricing;
    return {
        summary: (about && leadSentences(about, 200)) || (summaries as Record<string, string>)[tool.slug] || tool.body,
        ...(pricingUrl?.startsWith('https://') ? { pricingUrl } : {}),
    };
}
