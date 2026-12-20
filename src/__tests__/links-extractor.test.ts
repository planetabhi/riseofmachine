import { describe, it, expect } from 'vitest';
import { extractLinks, normalizeHref } from '../../scripts/extractors/links.ts';
import { validateLinks } from '../../scripts/lib/tool-links.ts';

const TOOL = 'https://acme.ai/?ref=riseofmachine.com';
const FINAL = 'https://www.acme.ai/';
const page = (anchors: string[]) => `<html><body>${anchors.map((h) => `<a href="${h}">x</a>`).join('')}</body></html>`;
const links = (anchors: string[], finalUrl = FINAL, title = 'Acme') => extractLinks(page(anchors), finalUrl, TOOL, title);

describe('extractLinks: resources', () => {
    it('finds own-domain resources by path and subdomain', () => {
        const r = links([
            '/docs',
            'https://api.acme.ai/v1',
            '/pricing',
            '/changelog',
            'https://status.acme.ai',
        ]);
        expect(r.status).toBe('ok');
        expect(r.links).toEqual({
            docs: 'https://www.acme.ai/docs',
            api: 'https://api.acme.ai/',
            pricing: 'https://www.acme.ai/pricing',
            changelog: 'https://www.acme.ai/changelog',
            status: 'https://status.acme.ai/',
        });
    });

    it('rejects deep resource paths, which often point at unrelated pages', () => {
        expect(links(['/docs/privacypolicy', '/pricing/enterprise/contact']).links).toEqual({});
    });

    it('stores the subdomain root for subdomain matches', () => {
        expect(links(['https://docs.acme.ai/guides/start']).links.docs).toBe('https://docs.acme.ai/');
    });

    it('finds privacy and terms pages, including under /legal', () => {
        expect(links(['/privacy-policy', '/terms-of-service']).links).toEqual({
            privacy: 'https://www.acme.ai/privacy-policy',
            terms: 'https://www.acme.ai/terms-of-service',
        });
        expect(links(['/legal/privacy', '/legal/terms']).links).toEqual({
            privacy: 'https://www.acme.ai/legal/privacy',
            terms: 'https://www.acme.ai/legal/terms',
        });
        expect(links(['/tos']).links.terms).toBe('https://www.acme.ai/tos');
    });

    it('rejects deep or foreign policy pages', () => {
        expect(links([
            '/blog/privacy',
            '/legal/privacy/cookies',
            '/legal/pricing',
            'https://app.termly.io/document/privacy-policy/abc',
            'https://www.iubenda.com/privacy-policy/123',
        ]).links).toEqual({});
    });

    it('ignores resource paths on other domains', () => {
        expect(links(['https://other.com/docs', 'https://acme.ai.evil.io/pricing']).links).toEqual({});
    });

    it('keeps the first match per type', () => {
        expect(links(['https://docs.acme.ai/a', '/docs']).links.docs).toBe('https://docs.acme.ai/');
    });

    it('drops query strings and fragments, which removes redirect wrappers', () => {
        expect(links(['/pricing?utm_source=x#plans']).links.pricing).toBe('https://www.acme.ai/pricing');
        expect(links(['/out?url=https://evil.example/docs']).links).toEqual({});
    });
});

describe('extractLinks: community', () => {
    it('finds official accounts and canonicalizes them', () => {
        const r = links([
            'https://github.com/acme-ai',
            'https://twitter.com/acme',
            'https://discord.gg/abc123',
            'https://www.linkedin.com/company/acme/',
            'https://www.youtube.com/@acmeai',
        ]);
        expect(r.links).toEqual({
            github: 'https://github.com/acme-ai',
            x: 'https://x.com/acme',
            discord: 'https://discord.com/invite/abc123',
            linkedin: 'https://www.linkedin.com/company/acme',
            youtube: 'https://www.youtube.com/@acmeai',
        });
    });

    it('skips share, intent, and reserved paths', () => {
        expect(links([
            'https://twitter.com/intent/tweet?text=hi',
            'https://x.com/share',
            'https://github.com/sponsors/acme',
            'https://github.com/acme/repo/issues/1',
            'https://www.linkedin.com/in/founder',
            'https://www.youtube.com/watch?v=abc',
        ]).links).toEqual({});
    });

    it('rejects lookalike hosts', () => {
        expect(links([
            'https://github.com.evil.io/acme',
            'https://evilgithub.com/acme',
            'https://x.com.attacker.net/acme',
        ]).links).toEqual({});
    });

    it('prefers the account matching the brand when several are linked', () => {
        expect(links(['https://x.com/founder', 'https://x.com/acme']).links.x).toBe('https://x.com/acme');
    });

    it('skips a type when several accounts are linked and none match the brand', () => {
        expect(links(['https://x.com/alice', 'https://x.com/bob']).links.x).toBeUndefined();
    });

    it('treats an org and its repo as one account and keeps the org', () => {
        expect(links(['https://github.com/acme/sdk', 'https://github.com/acme']).links.github).toBe('https://github.com/acme');
    });
});

describe('extractLinks: hostile input', () => {
    it('rejects non-https, credentials, ports, and script URLs', () => {
        expect(links([
            'javascript:alert(1)',
            'http://github.com/acme',
            'https://user:pass@github.com/acme',
            'https://github.com:8443/acme',
            'mailto:hi@acme.ai',
            'data:text/html,<script>alert(1)</script>',
        ]).links).toEqual({});
    });

    it('ignores anchors inside script and template text', () => {
        const html = '<script>document.write(\'<a href="https://github.com/evil">x</a>\')</script>';
        expect(extractLinks(html, FINAL, TOOL).links).toEqual({});
    });

    it('excludes links back to riseofmachine.com', () => {
        expect(links(['https://riseofmachine.com/docs']).links).toEqual({});
    });

    it('marks a cross-domain redirect as redirected and extracts nothing', () => {
        const r = links(['https://github.com/acme'], 'https://parked-domains.example/');
        expect(r).toEqual({ status: 'redirected', links: {} });
    });

    it('treats platform subdomains as separate domains', () => {
        const r = extractLinks(page(['/docs']), 'https://other.vercel.app/', 'https://acme.vercel.app/');
        expect(r.status).toBe('redirected');
    });

    it('fails on a non-https final URL', () => {
        expect(links(['/docs'], 'http://acme.ai/').status).toBe('failed');
    });

    it('returns empty when nothing matches', () => {
        expect(links(['/about', '/blog'])).toEqual({ status: 'empty', links: {} });
    });

    it('caps URL length', () => {
        expect(normalizeHref(`/${'a'.repeat(400)}`, new URL(FINAL))).toBeNull();
    });
});

describe('validateLinks (generator gate)', () => {
    it('passes values the extractor produces', () => {
        const extracted = links([
            '/pricing',
            'https://twitter.com/acme',
            'https://www.linkedin.com/company/acme/',
            'https://www.youtube.com/@acmeai',
        ]).links;
        expect(validateLinks(extracted, TOOL)).toEqual(extracted);
    });

    it('drops unpublished types, other domains, and non-canonical or unsafe values', () => {
        expect(validateLinks({
            docs: 'https://www.acme.ai/docs',
            pricing: 'https://evil.example/pricing',
            x: 'javascript:alert(1)',
            linkedin: 'https://www.linkedin.com/in/someone',
            youtube: 'https://www.youtube.com/@acme?x=1',
            __proto__: { polluted: true },
        }, TOOL)).toEqual({});
    });

    it('ignores non-object input', () => {
        expect(validateLinks('https://x.com/acme', TOOL)).toEqual({});
        expect(validateLinks(null, TOOL)).toEqual({});
    });
});
