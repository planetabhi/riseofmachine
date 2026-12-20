// Builds public/insights.json for /insights. Run manually (bun run update-insights), not on every build.
// Sources: tools.json (category, pricing tag, URL) and src/data/tool-domain (registration year).

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { ToolsConfig } from '../src/types/index.ts';
import { publishedYear } from './lib/tool-domain.ts';
import {
    endingOf,
    pricingOf,
    SLUG_RE,
    type InsightsData,
    type ToolRow,
} from '../src/components/insights/aggregate.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const toolsPath = path.join(__dirname, '../src/data/tools.json');
const outputPath = path.join(__dirname, '../public/insights.json');

try {
    const config: ToolsConfig = JSON.parse(fs.readFileSync(toolsPath, 'utf-8'));
    const categories: Record<string, string> = {};
    const tools: ToolRow[] = [];
    const seen = new Set<string>();

    for (const category of config.tools) {
        if (!SLUG_RE.test(category.category)) continue;
        categories[category.category] = category.title;
        for (const tool of category.content) {
            if (!tool.slug || !SLUG_RE.test(tool.slug) || !tool.url || seen.has(tool.slug)) continue;
            seen.add(tool.slug);
            tools.push({
                s: tool.slug,
                t: tool.title,
                c: category.category,
                p: pricingOf(tool.tag),
                y: publishedYear(tool.slug),
                d: endingOf(tool.url),
            });
        }
    }

    const data: InsightsData = { snapshot: new Date().toISOString().slice(0, 10), categories, tools };
    fs.writeFileSync(outputPath, JSON.stringify(data));

    const years = tools.filter((t) => t.y !== null).length;
    const kb = (fs.statSync(outputPath).size / 1024).toFixed(1);
    console.log(`📈 Insights: ${tools.length} tools, ${Object.keys(categories).length} categories, domain year for ${years} -> public/insights.json (${kb} KB)`);
} catch (error: any) {
    console.error('❌ Error generating insights:', error.message);
    process.exit(1);
}
