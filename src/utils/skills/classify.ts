// Deterministic, offline skills classifier. Pure function of (slug, description)
// against the taxonomy — used by the crawl to categorize seed-repo skills that
// have no skills.sh topic. Returns matched category slugs, best score first,
// capped at MAX_CATEGORIES; empty when nothing matches.
import { DEFAULT_SKILL_CATEGORY, SKILLS_TAXONOMY } from './taxonomy';

const MAX_CATEGORIES = 3;

// Lowercase word tokens: split acronym runs (MCPServer) and camelCase, strip punctuation.
export function tokenize(input: string | undefined): string[] {
    if (!input) return [];
    return input
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter(Boolean);
}

// True when `parts` appear as an ordered, contiguous run inside `tokens`.
function containsSequence(tokens: string[], parts: string[]): boolean {
    for (let i = 0; i + parts.length <= tokens.length; i++) {
        let ok = true;
        for (let j = 0; j < parts.length; j++) {
            if (tokens[i + j] !== parts[j]) {
                ok = false;
                break;
            }
        }
        if (ok) return true;
    }
    return false;
}

export function classifySkill(slug: string, description: string): string[] {
    const tokens = [...tokenize(slug), ...tokenize(description)];
    if (tokens.length === 0) return [];
    const tokenSet = new Set(tokens);
    const count = (keywords: string[]) =>
        keywords.filter((keyword) => {
            const parts = keyword.toLowerCase().split(/\s+/).filter(Boolean);
            return parts.length === 1 ? tokenSet.has(parts[0]!) : containsSequence(tokens, parts);
        }).length;

    const scored: { slug: string; score: number }[] = [];
    for (const rule of SKILLS_TAXONOMY) {
        const score = count(rule.keywords);
        if (score > 0) scored.push({ slug: rule.slug, score: score + count(rule.ambiguous ?? []) });
    }

    scored.sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug));
    return scored.slice(0, MAX_CATEGORIES).map((s) => s.slug);
}

export interface SeedCategories {
    categories?: string[]; // used when the classifier finds nothing
    always?: string[]; // on every skill, ahead of classifier matches
    overrides?: Record<string, string[]>; // slug -> exact categories
}

export function seedCategories(slug: string, description: string, seed: SeedCategories): string[] {
    const override = seed.overrides?.[slug];
    if (override) return override;
    const cats = [...new Set([...(seed.always ?? []), ...classifySkill(slug, description)])].slice(0, MAX_CATEGORIES);
    if (cats.length) return cats;
    return seed.categories?.length ? seed.categories : [DEFAULT_SKILL_CATEGORY];
}
