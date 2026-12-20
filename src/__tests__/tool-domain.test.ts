import { describe, it, expect } from 'vitest';
import { isValidYear, parseBootstrap, parseRegistrationYear } from '../../scripts/lib/tool-domain.ts';

const NOW = new Date('2026-12-20T00:00:00Z');

describe('parseRegistrationYear', () => {
    it('reads the registration event year', () => {
        expect(parseRegistrationYear({
            events: [
                { eventAction: 'last changed', eventDate: '2026-01-02T00:00:00Z' },
                { eventAction: 'registration', eventDate: '2021-05-14T10:00:00Z' },
            ],
        }, NOW)).toBe(2021);
    });

    it('returns null without a registration event or with bad data', () => {
        expect(parseRegistrationYear({ events: [{ eventAction: 'expiration', eventDate: '2030-01-01' }] }, NOW)).toBeNull();
        expect(parseRegistrationYear({ events: 'nope' }, NOW)).toBeNull();
        expect(parseRegistrationYear(null, NOW)).toBeNull();
        expect(parseRegistrationYear({ events: [{ eventAction: 'registration', eventDate: 'not a date' }] }, NOW)).toBeNull();
    });

    it('rejects implausible years', () => {
        expect(parseRegistrationYear({ events: [{ eventAction: 'registration', eventDate: '1970-01-01' }] }, NOW)).toBeNull();
        expect(parseRegistrationYear({ events: [{ eventAction: 'registration', eventDate: '2031-01-01' }] }, NOW)).toBeNull();
    });
});

describe('parseBootstrap', () => {
    it('maps TLDs to https RDAP bases only', () => {
        const map = parseBootstrap({
            services: [
                [['com', 'NET'], ['https://rdap.verisign.com/com/v1/']],
                [['ai'], ['http://insecure.example/', 'https://rdap.example/ai']],
                [['xyz'], ['http://only-http.example/']],
                'garbage',
            ],
        });
        expect(map.get('com')).toBe('https://rdap.verisign.com/com/v1/');
        expect(map.get('net')).toBe('https://rdap.verisign.com/com/v1/');
        expect(map.get('ai')).toBe('https://rdap.example/ai/');
        expect(map.has('xyz')).toBe(false);
        expect(parseBootstrap(null).size).toBe(0);
    });
});

describe('isValidYear', () => {
    it('accepts integers between 1985 and the current year', () => {
        expect(isValidYear(1985, NOW)).toBe(true);
        expect(isValidYear(2026, NOW)).toBe(true);
        expect(isValidYear(2027, NOW)).toBe(false);
        expect(isValidYear('2020', NOW)).toBe(false);
        expect(isValidYear(2020.5, NOW)).toBe(false);
    });
});
