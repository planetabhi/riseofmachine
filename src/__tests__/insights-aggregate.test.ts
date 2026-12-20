import { describe, it, expect } from 'vitest';
import {
    byCategory,
    endingOf,
    endingsByYear,
    parseData,
    pricingOf,
    toolsFor,
    type ToolRow,
} from '../components/insights/aggregate.ts';

const rows: ToolRow[] = [
    { s: 'a', t: 'Alpha', c: 'video', p: 'Free', y: 2024, d: 'ai' },
    { s: 'b', t: 'Beta', c: 'video', p: 'Paid', y: 2020, d: 'com' },
    { s: 'c', t: 'Gamma', c: 'audio', p: 'Freemium', y: null, d: 'io' },
    { s: 'd', t: 'Delta', c: 'audio', p: 'Other', y: 2026, d: 'uk' },
];
const categories = { video: 'Video', audio: 'Audio' };

describe('mapping', () => {
    it('reads the domain ending and groups it', () => {
        expect(endingOf('https://www.Example.AI/path')).toBe('ai');
        expect(endingOf('https://foo.co.uk')).toBe('uk');
        expect(endingOf('not a url')).toBe('');
        const years = endingsByYear(rows, 2026);
        expect(years).toHaveLength(7);
        expect(years.find((d) => d.year === 2024)!.counts.ai).toBe(1);
        const y2026 = years.find((d) => d.year === 2026)!;
        expect(y2026.total).toBe(1);
        expect(y2026.counts.other).toBe(1);
        expect(toolsFor(rows, { year: 2026, ending: 'other' }).map((r) => r.s)).toEqual(['d']);
    });
    it('maps only exact pricing tags', () => {
        expect(pricingOf('Freemium')).toBe('Freemium');
        expect(pricingOf('Open-source')).toBe('Open-source');
        expect(pricingOf('From $0/mo')).toBe('Other');
        expect(pricingOf('freemium')).toBe('Other');
        expect(pricingOf(undefined)).toBe('Other');
    });
});

describe('parseData', () => {
    it('drops malformed rows and rejects bad files', () => {
        const parsed = parseData({
            snapshot: '2026-12-20',
            categories: { video: 'Video', '../x': 'Bad' },
            tools: [
                { s: 'ok', t: 'Ok', c: 'video', p: 'Free', y: 2024, d: 'ai' },
                { s: '../evil', t: 'Evil', c: 'video', p: 'Free', y: 2024, d: 'ai' },
                { s: 'nocat', t: 'No', c: 'missing', p: 'Free', y: null, d: 'ai' },
                { s: 'proto', t: 'P', c: 'constructor', p: 'Free', y: null, d: 'ai' },
                { s: 'badyear', t: 'Y', c: 'video', p: 'Free', y: '2024', d: 'ai' },
                { s: 'badend', t: 'E', c: 'video', p: 'Free', y: null, d: '<x>' },
            ],
        });
        expect(parsed?.tools.map((t) => t.s)).toEqual(['ok', 'badend']);
        expect(parsed?.tools[1]!.d).toBe('');
        expect(Object.keys(parsed!.categories)).toEqual(['video']);
        expect(parseData({ snapshot: 'today', categories: {}, tools: [] })).toBeNull();
        expect(parseData(null)).toBeNull();
    });
});

describe('aggregations', () => {
    it('groups by category, largest first', () => {
        const stats = byCategory(rows, categories);
        expect(stats.map((s) => s.id)).toEqual(['audio', 'video']); // tie on count -> title
        const video = stats.find((s) => s.id === 'video')!;
        expect(video.pricing.Free).toBe(1);
        expect(video.pricing.Paid).toBe(1);
        expect(video.count).toBe(2);
    });

    it('drills down', () => {
        expect(toolsFor(rows, { cat: 'audio' }).map((r) => r.t)).toEqual(['Delta', 'Gamma']);
        expect(toolsFor(rows, { cat: 'video', pricing: 'Paid' }).map((r) => r.s)).toEqual(['b']);
    });
});
