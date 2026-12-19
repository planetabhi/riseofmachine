import { describe, it, expect } from 'vitest';
import { createMetadataExtractor, extractMetadata } from '../../scripts/extractors/metadata.ts';
import type { MetadataMap } from '../../src/types/index.ts';

const page = (head: string) => `<html><head>${head}</head><body></body></html>`;

describe('extractMetadata (parity with the previous update-metadata.ts)', () => {
    it('prefers <title>, meta description, and og:image', () => {
        expect(extractMetadata(page(`
            <title>  Acme AI  </title>
            <meta property="og:title" content="OG Acme">
            <meta name="description" content=" Desc ">
            <meta property="og:description" content="OG desc">
            <meta property="og:image" content="https://acme.ai/og.png">`), 'acme')).toEqual({
            slug: 'acme', title: 'Acme AI', description: 'Desc', ogImage: 'https://acme.ai/og.png',
        });
    });

    it('falls back to og:title and og:description', () => {
        expect(extractMetadata(page(`
            <meta property="og:title" content="OG Acme">
            <meta property="og:description" content="OG desc">`), 'acme')).toEqual({
            slug: 'acme', title: 'OG Acme', description: 'OG desc', ogImage: undefined,
        });
    });

    it('returns null when nothing useful is present', () => {
        expect(extractMetadata(page('<title>   </title>'), 'acme')).toBeNull();
    });
});

describe('createMetadataExtractor', () => {
    const tools = [
        { slug: 'kept', title: 'Kept', url: 'https://kept.ai' },
        { slug: 'curated', title: 'Curated', url: 'https://curated.ai' },
        { slug: 'new', title: 'New', url: 'https://new.ai' },
        { slug: 'lost', title: 'Lost', url: 'https://lost.ai' },
    ];
    const existing: MetadataMap = {
        removed: { slug: 'removed', title: 'Gone' },
        curated: { slug: 'curated', featured: true },
        kept: { slug: 'kept', title: 'Kept title' },
    };

    it('fetches only entries without a title', () => {
        const m = createMetadataExtractor(existing);
        expect(tools.filter((t) => m.needs(t)).map((t) => t.slug)).toEqual(['curated', 'new', 'lost']);
    });

    it('merges curated fields, keeps entries on failure, prunes removed tools, and keeps key order', () => {
        const m = createMetadataExtractor(existing);
        m.handle(tools[1]!, { ok: true, finalUrl: 'https://curated.ai/', insecure: false, html: page('<title>Curated AI</title>') });
        m.handle(tools[2]!, { ok: true, finalUrl: 'https://new.ai/', insecure: false, html: page('<title>New AI</title>') });
        m.handle(tools[3]!, { ok: false, reason: 'ETIMEDOUT' });
        const out = m.finalize(tools);
        expect(Object.keys(out)).toEqual(['curated', 'kept', 'new']);
        expect(out.curated).toEqual({ slug: 'curated', featured: true, title: 'Curated AI', description: undefined, ogImage: undefined });
        expect(out.kept).toBe(existing.kept);
        expect(out.new?.title).toBe('New AI');
    });
});
