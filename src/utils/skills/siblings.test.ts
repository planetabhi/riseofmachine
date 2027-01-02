import { describe, expect, it } from 'vitest';
import { repoSiblings } from './siblings';

describe('repoSiblings', () => {
    it('starts after the current skill, wraps, and leaves it out', () => {
        expect(repoSiblings(['a', 'b', 'c', 'd'], 'c')).toEqual(['d', 'a', 'b']);
    });

    it('returns nothing for the only skill in a repo', () => {
        expect(repoSiblings(['a'], 'a')).toEqual([]);
    });

    it('returns every skill when the current one is not listed', () => {
        expect(repoSiblings(['a', 'b'], 'x')).toEqual(['a', 'b']);
    });
});
