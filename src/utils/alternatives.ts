export interface PlanFacts {
    freePlan: string;
    paidFrom: string;
    sources: string[];
}

// Optional researched layer for a page in alternatives.json.
export interface Enrichment {
    slug: string;
    checked: string;
    answer: string;
    target: PlanFacts;
    picks: (PlanFacts & { slug: string; why: string })[];
}

const MIN_PICKS = 5;
const STALE_DAYS = 90;
const DAY_MS = 86_400_000;

const isHttps = (url: string) => URL.canParse(url) && new URL(url).protocol === 'https:';

// Date rolls impossible days over (February 31 becomes March 3), so compare it with the input.
function isCalendarDate(value: string): boolean {
    const date = new Date(value);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function alternativesErrors(slug: string, picks: string[], listed: Set<string>): string[] {
    const errors = [slug, ...picks].filter((s) => !listed.has(s)).map((s) => `"${s}" isn't in tools.json`);
    if (picks.length < MIN_PICKS) errors.push(`has ${picks.length} picks, needs at least ${MIN_PICKS}`);
    if (new Set(picks).size !== picks.length) errors.push('lists a pick twice');
    if (picks.includes(slug)) errors.push('lists itself as a pick');
    return errors;
}

export function enrichmentErrors(page: Enrichment, slug: string, picks: string[] | undefined): string[] {
    if (!picks) return [`"${slug}" isn't in alternatives.json`];
    const errors: string[] = [];
    if (page.slug !== slug) errors.push(`slug "${page.slug}" doesn't match the file name`);
    if (!isCalendarDate(page.checked)) {
        errors.push('"checked" isn\'t a YYYY-MM-DD date');
    }
    if (!page.answer) errors.push('"answer" is empty');

    const enriched = new Set(page.picks.map((p) => p.slug));
    for (const s of picks) if (!enriched.has(s)) errors.push(`has no facts for "${s}"`);
    for (const s of enriched) if (!picks.includes(s)) errors.push(`"${s}" isn't one of its picks`);
    for (const pick of page.picks) if (!pick.why) errors.push(`"${pick.slug}" has no "why"`);

    for (const entry of [{ ...page.target, slug }, ...page.picks]) {
        if (!entry.freePlan || !entry.paidFrom) errors.push(`"${entry.slug}" is missing a price`);
        if (!entry.sources.length || !entry.sources.every(isHttps)) errors.push(`"${entry.slug}" needs HTTPS sources`);
    }
    return errors;
}

export function isStale(checked: string, now = Date.now()): boolean {
    return now - Date.parse(checked) > STALE_DAYS * DAY_MS;
}

// Titles use the month prices were checked, not the build month.
export function checkedMonth(checked: string): string {
    return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(checked));
}

export function checkedDate(checked: string): string {
    return new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(checked));
}

// Whole sentences from the start of a text, as many as fit; empty when the first is too long.
export function leadSentences(text: string, max: number): string {
    let end = 0;
    for (const m of text.matchAll(/[.!?](?=\s+[A-Z]|$)/g)) {
        if (m.index + 1 > max) break;
        end = m.index + 1;
    }
    return text.slice(0, end);
}

// Turns the first mention of each tool into a [name](/tools/slug) link for Inline.astro.
export function linkTools(text: string, tools: { title: string; slug: string }[]): string {
    const bySlug = new Map(tools.map((t) => [t.title, t.slug]));
    const names = [...bySlug.keys()]
        .sort((a, b) => b.length - a.length)
        .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!names.length) return text;
    const seen = new Set<string>();
    return text.replace(new RegExp(`(?<!\\w)(?:${names.join('|')})(?!\\w)`, 'g'), (name) => {
        if (seen.has(name)) return name;
        seen.add(name);
        return `[${name}](/tools/${bySlug.get(name)})`;
    });
}
