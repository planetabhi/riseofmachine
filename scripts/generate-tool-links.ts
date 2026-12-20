// Publishes one public/tool-links/{slug}.json per tool: gate-checked links plus the domain
// registration year. Runs in prepare-data. Writes only changed files and prunes removed tools.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { ToolsConfig } from '../src/types/index.ts';
import {
    LINKS_PUBLIC_DIR,
    publicPath,
    pruneDir,
    readRecord,
    SLUG_RE,
    sortedLinks,
    validateLinks,
    writeIfChanged,
} from './lib/tool-links.ts';
import { publishedYear } from './lib/tool-domain.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const toolsPath = path.join(__dirname, '../src/data/tools.json');
// Domain years are published only if enough tools have one (decision gate in plans/next-phase.md).
const MIN_YEAR_COVERAGE = 0.2;

try {
    const data: ToolsConfig = JSON.parse(fs.readFileSync(toolsPath, 'utf-8'));
    const tools = data.tools
        .flatMap((category) => category.content)
        .filter((tool) => tool.slug && tool.url && SLUG_RE.test(tool.slug));
    const unique = [...new Map(tools.map((tool) => [tool.slug!, tool])).values()];

    const years = new Map(unique.map((tool) => [tool.slug!, publishedYear(tool.slug!)]));
    const yearCount = [...years.values()].filter((y) => y !== null).length;
    const publishYears = unique.length > 0 && yearCount / unique.length >= MIN_YEAR_COVERAGE;

    const published = new Set<string>();
    let withLinks = 0;
    let written = 0;
    for (const tool of unique) {
        const slug = tool.slug!;
        const links = sortedLinks(validateLinks(readRecord(slug)?.links, tool.url));
        if (Object.keys(links).length) withLinks++;
        const year = publishYears ? years.get(slug) : null;
        const payload = year ? { ...links, registeredYear: year } : links;
        if (writeIfChanged(publicPath(slug), JSON.stringify(payload))) written++;
        published.add(slug);
    }

    const pruned = pruneDir(LINKS_PUBLIC_DIR, published);
    console.log(`🔗 Tool links: ${published.size} files (${withLinks} with links), ${written} written, ${pruned} pruned`);
    console.log(`🗓️  Domain years: ${yearCount}/${unique.length} known; ${publishYears ? 'published' : 'not published (below 20%)'}`);
} catch (error: any) {
    console.error('❌ Error generating tool links:', error.message);
    process.exit(1);
}
