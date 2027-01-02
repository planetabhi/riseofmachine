import { describe, it, expect } from 'vitest';
import { classifySkill, seedCategories, tokenize } from './classify';

describe('seedCategories', () => {
    it('keeps `always` categories first, alongside classifier matches', () => {
        expect(seedCategories('paywalls', 'Improve mobile paywalls.', { always: ['marketing'] })).toEqual(['marketing', 'mobile']);
    });

    it('uses an override exactly as written', () => {
        const seed = { always: ['marketing'], overrides: { revops: ['agent-workflows'] } };
        expect(seedCategories('revops', 'Design a pipeline.', seed)).toEqual(['agent-workflows']);
    });

    it('falls back to the seed categories, then the default', () => {
        expect(seedCategories('zzz', 'A gadget.', { categories: ['design'] })).toEqual(['design']);
        expect(seedCategories('zzz', 'A gadget.', {})).toEqual(['agent-workflows']);
    });
});

describe('tokenize', () => {
    it('splits camelCase, hyphens, and punctuation', () => {
        expect(tokenize('reactHooks-guide')).toEqual(['react', 'hooks', 'guide']);
    });

    it('returns an empty array for empty input', () => {
        expect(tokenize('')).toEqual([]);
        expect(tokenize(undefined)).toEqual([]);
    });
});

describe('classifySkill', () => {
    it('classifies a database skill as databases (primary first)', () => {
        const cats = classifySkill('postgres-migrations', 'Manage SQL database schema migrations for Postgres.');
        expect(cats[0]).toBe('databases');
    });

    it('classifies a React skill as react', () => {
        expect(classifySkill('react-hooks', 'Best practices for React hooks and context.')).toContain('react');
    });

    it('matches multi-word keywords as an ordered sequence', () => {
        expect(classifySkill('routing-helper', 'Uses the Next.js app router and server component patterns.')).toContain(
            'nextjs',
        );
    });

    it.each([
        ['react', 'ad-creative', 'Which ad, hook, or angle to run.'],
        ['react', 'product-marketing', 'Update the product marketing context doc.'],
        ['databases', 'schema', 'Add schema markup (JSON-LD) for SEO.'],
        ['databases', 'revops', 'Lifecycle stages, MQL and SQL, scoring.'],
        ['marketing', 'transitions-polish', 'Scan for ad-hoc transitions.'],
        ['testing', 'public-relations', 'Press and media coverage.'],
    ])('does not tag %s for an unrelated meaning in %s', (category, slug, description) => {
        expect(classifySkill(slug, description)).not.toContain(category);
    });

    it.each([
        ['react', 'ask-sonner', 'Toasts for React apps, with a hook.'],
        ['databases', 'tune', 'Speed up slow SQL queries.'],
        ['marketing', 'ads', 'Plan ads and ad copy.'],
    ])('still tags %s when a clear keyword is present in %s', (category, slug, description) => {
        expect(classifySkill(slug, description)).toContain(category);
    });

    it('returns an empty array when nothing matches', () => {
        expect(classifySkill('zzz-widget', 'A nondescript gadget.')).toEqual([]);
    });

    it('caps the number of categories at three', () => {
        const cats = classifySkill(
            'everything',
            'react hooks tailwind css design testing vitest database sql marketing seo mobile ios',
        );
        expect(cats.length).toBeLessThanOrEqual(3);
    });
});
