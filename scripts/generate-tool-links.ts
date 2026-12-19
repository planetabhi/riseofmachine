// Publishes one public/tool-links/{slug}.json per tool, holding only gate-checked links.
// Runs in prepare-data. Writes only changed files and prunes files for removed tools.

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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const toolsPath = path.join(__dirname, '../src/data/tools.json');

try {
    const data: ToolsConfig = JSON.parse(fs.readFileSync(toolsPath, 'utf-8'));
    const published = new Set<string>();
    let withLinks = 0;
    let written = 0;

    for (const category of data.tools) {
        for (const tool of category.content) {
            if (!tool.slug || !tool.url || !SLUG_RE.test(tool.slug) || published.has(tool.slug)) continue;
            const links = sortedLinks(validateLinks(readRecord(tool.slug)?.links, tool.url));
            if (Object.keys(links).length) withLinks++;
            if (writeIfChanged(publicPath(tool.slug), JSON.stringify(links))) written++;
            published.add(tool.slug);
        }
    }

    const pruned = pruneDir(LINKS_PUBLIC_DIR, published);
    console.log(`🔗 Tool links: ${published.size} files (${withLinks} with links), ${written} written, ${pruned} pruned`);
} catch (error: any) {
    console.error('❌ Error generating tool links:', error.message);
    process.exit(1);
}
