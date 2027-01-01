import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { ToolsConfig, Category, Tool } from '../src/types/index.ts';
import { computeRelated, readDescriptions } from './lib/related.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log('🔎 Generating client search index...\n');

// Short keys keep the lazily-fetched index small; the client mirrors them.
// (u/d let /saved resolve bookmarks from this one file.)
interface SearchRecord {
    s: string; // slug
    t: string; // title
    g: string; // tag
    c: string; // category
    b: string; // body
    u: string; // url
    d: string; // date-added
}

// Panel-open payload, keyed by slug: fuller description (d) + related slugs (r)
// + FAQs (f) as [question, answer] pairs.
interface PanelEntry {
    d?: string;
    r?: string[];
    f?: [string, string][];
}

interface ToolDetails {
    about?: string;
    faqs?: { q?: string; a?: string }[];
}

const toolsPath = path.join(__dirname, '../src/data/tools.json');
const metadataPath = path.join(__dirname, '../src/data/metadata.json');
const slugMapPath = path.join(__dirname, '../src/data/slug-map.json');
// Hand-reviewed About text and FAQs, one file per tool (written by the enrich-tool-detail skill).
const toolDetailsDir = path.join(__dirname, '../src/data/tool-details');
const outputPath = path.join(__dirname, '../public/search-index.json');
// Fuller descriptions + related slugs live in a separate file, fetched only when
// a tool panel opens — keeps the search index (loaded on search) lean.
const descOutputPath = path.join(__dirname, '../public/tool-descriptions.json');

try {
    const data: ToolsConfig = JSON.parse(fs.readFileSync(toolsPath, 'utf-8'));
    const metadata: Record<string, { description?: string }> = fs.existsSync(metadataPath)
        ? JSON.parse(fs.readFileSync(metadataPath, 'utf-8'))
        : {};
    const slugMap: Record<string, string[]> = fs.existsSync(slugMapPath)
        ? JSON.parse(fs.readFileSync(slugMapPath, 'utf-8'))
        : {};
    const relatedMap = computeRelated(data, slugMap, readDescriptions(path.dirname(toolsPath)));
    const details: Record<string, ToolDetails> = {};
    if (fs.existsSync(toolDetailsDir)) {
        for (const file of fs.readdirSync(toolDetailsDir)) {
            if (!file.endsWith('.json')) continue;
            details[file.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(toolDetailsDir, file), 'utf-8'));
        }
    }

    const records: SearchRecord[] = [];
    const panel: Record<string, PanelEntry> = {};
    data.tools.forEach((category: Category) => {
        category.content.forEach((tool: Tool) => {
            if (!tool.slug) return;
            const body = tool.body ?? '';
            records.push({
                s: tool.slug,
                t: tool.title,
                g: tool.tag ?? '',
                c: category.category,
                b: body,
                u: tool.url ?? '',
                d: tool['date-added'] ?? '',
            });
            const detail = details[tool.slug];
            const desc = detail?.about || metadata[tool.slug]?.description;
            const related = relatedMap[tool.slug];
            const faqs = (detail?.faqs ?? [])
                .filter((x) => typeof x.q === 'string' && typeof x.a === 'string' && x.q && x.a)
                .map((x) => [x.q!, x.a!] as [string, string]);
            const entry: PanelEntry = {};
            if (desc && desc !== body) entry.d = desc;
            if (related && related.length) entry.r = related;
            if (faqs.length) entry.f = faqs;
            if (entry.d || entry.r || entry.f) panel[tool.slug] = entry;
        });
    });

    fs.writeFileSync(descOutputPath, JSON.stringify(panel));

    // Records only — the client builds the Fuse index lazily on first search.
    // Indexing ~1.1k records is <50ms; shipping a pre-built index only bloats
    // this lazily-fetched payload (~+16KB gz) for no meaningful benefit.
    fs.writeFileSync(outputPath, JSON.stringify(records));

    const bytes = fs.statSync(outputPath).size;
    const descBytes = fs.statSync(descOutputPath).size;
    console.log(
        `✅ Wrote ${records.length} records -> public/search-index.json (${(bytes / 1024).toFixed(1)} KB)`,
    );
    console.log(
        `✅ Wrote ${Object.keys(panel).length} panel entries -> public/tool-descriptions.json (${(descBytes / 1024).toFixed(1)} KB)`,
    );
} catch (error: any) {
    console.error('❌ Error generating search index:', error.message);
    process.exit(1);
}
