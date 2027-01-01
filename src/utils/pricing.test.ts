import { describe, expect, it } from 'vitest';
import { priceGroup } from './pricing';

describe('priceGroup', () => {
    it.each([
        ['Free', 'Free'],
        ['Freemium', 'Freemium'],
        ['Open-source', 'Open-source'],
        ['Paid', 'Paid'],
        ['From $0/mo', 'Freemium'],
        ['From $0.50/mo', 'Paid'],
        ['From $19/mo', 'Paid'],
        ['From $119/yr', 'Paid'],
        ['Pay-as-you-go', 'Paid'],
        ['Pay as you go', 'Paid'],
        ['Free credits', null],
        ['Beta', null],
        [undefined, null],
    ])('%s -> %s', (tag, expected) => {
        expect(priceGroup(tag)).toBe(expected);
    });
});
