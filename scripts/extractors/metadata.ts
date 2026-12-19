// Page title, description, and og:image for metadata.json.
// Moved from update-metadata.ts without behavior changes.

import { parse } from 'node-html-parser';
import type { MetadataEntry, MetadataMap } from '../../src/types/index.ts';
import type { CrawlTool, Extractor, PageResult } from '../lib/homepage-crawl.ts';

export function extractMetadata(html: string, slug: string): MetadataEntry | null {
    const root = parse(html);

    const title =
        root.querySelector('title')?.text?.trim() ||
        root.querySelector('meta[property="og:title"]')?.getAttribute('content')?.trim();

    const description =
        root.querySelector('meta[name="description"]')?.getAttribute('content')?.trim() ||
        root.querySelector('meta[property="og:description"]')?.getAttribute('content')?.trim();

    const ogImage = root.querySelector('meta[property="og:image"]')?.getAttribute('content')?.trim();

    if (!title && !description && !ogImage) return null;

    return {
        slug,
        title: title || undefined,
        description: description || undefined,
        ogImage: ogImage || undefined,
    };
}

export interface MetadataExtractor extends Extractor {
    fetchedCount(): number;
    // Final map: current tools only, in the existing file's key order, new slugs appended.
    finalize(tools: CrawlTool[]): MetadataMap;
}

export function createMetadataExtractor(existing: MetadataMap): MetadataExtractor {
    const results: MetadataMap = {};
    const handled = new Set<string>();
    let fetched = 0;

    return {
        name: 'metadata',
        // Entries with a title are kept as is and never refetched.
        needs: (tool) => !existing[tool.slug]?.title,
        handle(tool: CrawlTool, page: PageResult) {
            handled.add(tool.slug);
            const res = page.ok ? extractMetadata(page.html, tool.slug) : null;
            const prev = existing[tool.slug];
            if (res && res.slug) {
                // Merge over any curated fields (featured, githubUrl, twitterHandle).
                results[res.slug] = {
                    ...prev,
                    slug: res.slug,
                    title: res.title ?? prev?.title,
                    description: res.description ?? prev?.description,
                    ogImage: res.ogImage ?? prev?.ogImage,
                };
                fetched++;
            } else if (prev) {
                // Fetch failed but the entry exists (e.g. only `featured: true`): keep it.
                results[tool.slug] = prev;
            }
        },
        fetchedCount: () => fetched,
        finalize(tools: CrawlTool[]) {
            const current = new Set(tools.map((t) => t.slug));
            for (const tool of tools) {
                if (!handled.has(tool.slug) && existing[tool.slug]) results[tool.slug] = existing[tool.slug]!;
            }
            const ordered: MetadataMap = {};
            for (const slug of Object.keys(existing)) {
                if (current.has(slug) && results[slug]) ordered[slug] = results[slug]!;
            }
            for (const tool of tools) {
                if (results[tool.slug] && !ordered[tool.slug]) ordered[tool.slug] = results[tool.slug]!;
            }
            return ordered;
        },
    };
}
