import { allTools, categories, latestDate } from '@api/repositories/tools';
import { full } from '@api/serialize';
import { API_BASE, SITE_URL } from './data';

export interface CatalogStats {
    tools: number;
    categories: number;
    updated: string;
}

export interface AgentExample {
    id: string;
    task: string;
    // Task plus its source line, so the prompt works with or without an integration.
    prompt: string;
}

const numberFormat = new Intl.NumberFormat('en-US');

export function catalogStats(): CatalogStats {
    return { tools: allTools().length, categories: categories().length, updated: latestDate() };
}

export function formatStats(stats: CatalogStats): { label: string; value: string }[] {
    const out = [
        { label: 'AI tools', value: numberFormat.format(stats.tools) },
        { label: 'Categories', value: numberFormat.format(stats.categories) },
    ];
    // Non-prose elements use YYYY-MM-DD.
    if (stats.updated) out.push({ label: 'Newest tool added', value: stats.updated });
    return out;
}

// Each copied prompt names its source so it works with or without an integration installed.
const FROM_CATALOG = `Use the Rise of Machine catalog at ${SITE_URL}/SKILL.md`;
const FROM_API = `Use the Rise of Machine API at ${API_BASE}/tools.json`;

const example = (id: string, task: string, source = FROM_CATALOG): AgentExample => ({
    id,
    task,
    prompt: `${task}\n${source}`,
});

// The alternatives prompt names a real tool from the catalog.
export function buildExamples(): AgentExample[] {
    const examples: AgentExample[] = [
        example('new', 'List the AI tools added most recently.'),
        example('find', 'Find a free AI copywriting tool.'),
        example('categories', 'List the AI tool categories with the most tools.'),
    ];
    const withRelated = allTools().find((t) => t.related.length >= 2);
    if (withRelated) examples.push(example('compare', `Suggest alternatives to ${withRelated.title}.`));
    examples.push(example('build', 'Add a widget to my site that shows the newest AI tools.', FROM_API));
    return examples;
}

export function sampleToolResponse(): { path: string; body: string } | null {
    const tool = allTools()[0];
    if (!tool) return null;
    return {
        path: `/api/v1/tools/${tool.slug}.json`,
        body: JSON.stringify({ data: full(tool) }, null, 2),
    };
}
