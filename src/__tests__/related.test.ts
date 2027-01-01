import { describe, it, expect } from 'vitest';
import { computeRelated, tokenize } from '../../scripts/lib/related.ts';

describe('tokenize', () => {
    it('keeps "news" instead of trimming it to the stop word "new"', () => {
        expect([...tokenize('Banking news')]).toEqual(['banking', 'news']);
    });

    it('keeps meaningful short terms', () => {
        expect([...tokenize('3D UI and UX')]).toEqual(['3d', 'ui', 'ux']);
    });

    it('treats "no-code" as one word, not "code"', () => {
        expect([...tokenize('No-code builder')]).toEqual(['nocode', 'builder']);
        expect([...tokenize('no code')]).toEqual(['nocode']);
    });

    it('matches plurals to singulars', () => {
        expect([...tokenize('songs song')]).toEqual(['song']);
    });
});

describe('computeRelated', () => {
    const tool = (slug: string, body: string) => ({
        title: slug,
        body,
        tag: 'Free',
        url: `https://${slug}.example`,
        'date-added': '2026-01-01',
        slug,
    });
    const content = [
        tool('alpha', 'Write song lyrics'),
        tool('bravo', 'Song lyrics analyzer'),
        tool('charlie', 'Tax filing'),
    ];

    it('lists only tools with similar text, even within one category', () => {
        const related = computeRelated({ tools: [{ title: 'Music', category: 'music', content }] }, {}, {});
        expect(related).toEqual({ alpha: ['bravo'], bravo: ['alpha'], charlie: [] });
    });
});
