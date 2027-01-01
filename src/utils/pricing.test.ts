import { describe, expect, it } from 'vitest';
import { priceGroup } from './pricing';

describe('priceGroup', () => {
    it.each([
        ['Free', 'Free'],
        ['Freemium', 'Freemium'],
        ['Open-source', 'Open-source'],
        ['Paid', 'Paid'],
        ['Freemium, Extension', 'Freemium'],
        ['From $0/mo', 'Freemium'],
        ['From €0/mo', 'Freemium'],
        ['Starting from ¥0', 'Freemium'],
        ['From €0,50/mo', 'Paid'],
        ['From $0.50/mo', 'Paid'],
        ['From $19/mo', 'Paid'],
        ['From $119/yr', 'Paid'],
        ['From €32/mo', 'Paid'],
        ['Starting from ¥0.06', 'Paid'],
        ['$1.00/1,000 lines', 'Paid'],
        ['Pay-as-you-go', 'Paid'],
        ['Pay as you go', 'Paid'],
        ['Free credits', null],
        ['Beta', null],
        [undefined, null],
    ])('%s -> %s', (tag, expected) => {
        expect(priceGroup(tag)).toBe(expected);
    });
});
