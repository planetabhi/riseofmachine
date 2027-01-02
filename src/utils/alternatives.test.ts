import { describe, expect, it } from 'vitest';
import { alternativesErrors, checkedMonth, enrichmentErrors, isStale, leadSentences, linkTools, type Enrichment } from './alternatives';
import alternatives from '../data/alternatives.json';
import summaries from '../data/tool-summaries.json';
import data from '../data/tools.json';

const files = import.meta.glob<Enrichment>('../data/alternatives/*.json', { import: 'default', eager: true });
const details = import.meta.glob('../data/tool-details/*.json');
const listed = new Set(data.tools.flatMap((c) => c.content.map((t) => t.slug)));

const picks = ['a', 'b', 'c', 'd', 'e'];
const slugs = new Set(['target', ...picks]);
const facts = { freePlan: 'None', paidFrom: '$1/mo', sources: ['https://example.com/'] };
const valid: Enrichment = {
    slug: 'target',
    checked: '2027-01-02',
    answer: 'Answer.',
    target: facts,
    picks: picks.map((slug) => ({ slug, why: 'Why.', ...facts })),
};

describe('alternatives data', () => {
    it.each(Object.entries(alternatives))('%s has valid picks', (slug, list) => {
        expect(alternativesErrors(slug, list, listed)).toEqual([]);
    });

    it.each(Object.entries(files))('%s is valid', (path, page) => {
        const slug = path.split('/').pop()!.replace('.json', '');
        expect(enrichmentErrors(page, slug, (alternatives as Record<string, string[]>)[slug])).toEqual([]);
    });
});

describe('tool summaries', () => {
    it('cover every compared tool without a reviewed About', () => {
        const used = new Set(Object.entries(alternatives).flatMap(([slug, list]) => [slug, ...list]));
        const missing = [...used].filter((s) => !(s in summaries) && !(`../data/tool-details/${s}.json` in details));
        expect(missing).toEqual([]);
    });

    it('are short, complete, and free of marketing words', () => {
        const hype = /\b(best|most|leading|powerful|ultimate|stunning|revolutionary|cutting-edge|seamless|effortless(ly)?|amazing|your?)\b|!/i;
        const bad = Object.entries(summaries).filter(([, text]) => text.length > 160 || !text.endsWith('.') || hype.test(text));
        expect(bad).toEqual([]);
    });
});

describe('leadSentences', () => {
    it('keeps whole sentences that fit', () => {
        expect(leadSentences('FaceSwap.Free swaps faces. It is free. It also edits video.', 40)).toBe('FaceSwap.Free swaps faces. It is free.');
    });

    it('returns nothing when the first sentence is too long', () => {
        expect(leadSentences('A very long first sentence.', 10)).toBe('');
    });
});

describe('alternativesErrors', () => {
    it('accepts valid picks', () => {
        expect(alternativesErrors('target', picks, slugs)).toEqual([]);
    });

    it('reports a pick that is no longer listed', () => {
        const without = new Set([...slugs].filter((s) => s !== 'c'));
        expect(alternativesErrors('target', picks, without)).toEqual(['"c" isn\'t in tools.json']);
    });

    it('reports too few picks', () => {
        expect(alternativesErrors('target', picks.slice(1), slugs)).toHaveLength(1);
    });
});

describe('enrichmentErrors', () => {
    it('accepts a valid file', () => {
        expect(enrichmentErrors(valid, 'target', picks)).toEqual([]);
    });

    it('reports a pick without facts', () => {
        expect(enrichmentErrors({ ...valid, picks: valid.picks.slice(1) }, 'target', picks)).toEqual(['has no facts for "a"']);
    });

    it('reports a source that is not HTTPS', () => {
        const target = { ...facts, sources: ['http://example.com/'] };
        expect(enrichmentErrors({ ...valid, target }, 'target', picks)).toEqual(['"target" needs HTTPS sources']);
    });

    it.each(['2027-13-02', '2027-02-31', '2027-02-29', '2027-1-2', ''])('rejects the date "%s"', (checked) => {
        expect(enrichmentErrors({ ...valid, checked }, 'target', picks)).toEqual(['"checked" isn\'t a YYYY-MM-DD date']);
    });

    it.each(['2027-02-28', '2028-02-29'])('accepts the date "%s"', (checked) => {
        expect(enrichmentErrors({ ...valid, checked }, 'target', picks)).toEqual([]);
    });
});

describe('linkTools', () => {
    const tools = [{ title: 'Song', slug: 'song' }, { title: 'Song Maker', slug: 'song-maker' }];

    it('links the first mention, preferring the longest name', () => {
        expect(linkTools('Song Maker or Song. Song Maker again, Songs.', tools)).toBe(
            '[Song Maker](/tools/song-maker) or [Song](/tools/song). Song Maker again, Songs.',
        );
    });
});

describe('dates', () => {
    it('turns stale after 90 days', () => {
        expect(isStale('2027-01-02', Date.parse('2027-04-02'))).toBe(false);
        expect(isStale('2027-01-02', Date.parse('2027-04-03'))).toBe(true);
    });

    it('names the month in UTC', () => {
        expect(checkedMonth('2027-01-01')).toBe('January 2027');
    });
});
