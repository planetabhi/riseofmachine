import categorySeoData from '../data/category-seo.json';

export interface CategorySeo {
    title: string;
    h1: string;
    keyword: string;
    description: string;
    intro: string;
}

// `<title>` gets " | Rise of Machine" (18 chars) appended; keep the whole thing within ~60.
export const MAX_PAGE_TITLE = 42;

// New categories from crawls fall back to the generic pattern until they get an entry.
export function categorySeo(slug: string, categoryTitle: string): CategorySeo {
    return (
        (categorySeoData as Record<string, CategorySeo>)[slug] ?? {
            title: `${categoryTitle} AI Tools`,
            h1: `${categoryTitle} AI tools`,
            keyword: `${categoryTitle} AI Tool`,
            description: `Explore ${categoryTitle} AI tools curated by autonomous AI agents for makers and SMBs.`,
            intro: '',
        }
    );
}

// Tool pages drop the site suffix, so the whole title gets the ~60 chars search results show.
export const MAX_TOOL_PAGE_TITLE = 60;

// Build month, so titles stay current as long as the site redeploys at least monthly.
const BUILD_MONTH = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date());

// "Best AI Art Generators in December 2026"; drops the site suffix when both would overflow the result snippet.
export function datedPageTitle(title: string): { pageTitle: string; pageTitleSuffix: boolean } {
    const pageTitle = `${title} in ${BUILD_MONTH}`;
    return { pageTitle, pageTitleSuffix: pageTitle.length <= MAX_PAGE_TITLE };
}

// "{Name}: {body}" when it fits, else just the name.
export function toolPageTitle(name: string, body?: string): string {
    const summary = (body ?? '').replace(/[.\s]+$/, '').trim();
    const full = summary ? `${name}: ${summary}` : name;
    return full.length <= MAX_TOOL_PAGE_TITLE ? full : name;
}

export function truncateDescription(text: string, max = 160): string {
    const clean = text.replace(/\s+/g, ' ').trim();
    return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

// Names shared by more than one listing need a disambiguator to keep titles unique.
export function sharedNames(titles: string[]): Set<string> {
    const counts = new Map<string, number>();
    for (const t of titles) {
        const k = t.trim().toLowerCase();
        counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return new Set([...counts].filter(([, n]) => n > 1).map(([k]) => k));
}

// Registry titles are often taglines ("Foo — does X for Y"); keep the product name and avoid "MCP Server — MCP Server".
export function mcpPageTitle(title: string, disambiguator?: string): string {
    let name = title.split(/\s+[—–|]\s+|:\s+/)[0]!.trim();
    if (disambiguator) name = `${name} (${disambiguator})`;
    const full = /\bmcp\b/i.test(name) ? name : `${name} MCP Server`;
    return full.length <= MAX_PAGE_TITLE ? full : name;
}

// Registry descriptions can be a few words; pad short ones so the snippet says what the page offers.
export function mcpDescription(description: string, title: string, categoryTitle: string): string {
    const base = description.replace(/\s+/g, ' ').trim();
    if (base.length >= 70) return truncateDescription(base);
    const sep = base && !/[.!?]$/.test(base) ? '. ' : base ? ' ' : '';
    return truncateDescription(`${base}${sep}${title} is a ${categoryTitle} MCP server: install command, client config, transports, and environment variables.`);
}
