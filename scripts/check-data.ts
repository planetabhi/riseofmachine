import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { ToolsConfig, Category, Tool } from '../src/types/index.ts';
import { toolPageTitle } from '../src/utils/seo.ts';
import { isValidBody } from './agent/taxonomy.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface ValidationIssues {
    missing_url: string[];
    missing_protocol: string[];
    missing_ref: string[];
    missing_slug: string[];
    invalid_slug: string[];
    out_of_order: string[];
    invalid_structure: string[];
    seo: string[];
}

const issues: ValidationIssues = {
    missing_url: [],
    missing_protocol: [],
    missing_ref: [],
    missing_slug: [],
    invalid_slug: [],
    out_of_order: [],
    invalid_structure: [],
    seo: []
};

// Non-blocking: older bodies predate the 5-6 word rule and are tidied up gradually.
const warnings = {
    title_falls_back: [] as string[],
    body_format: [] as string[],
};

let totalTools = 0;
let totalSplitTools = 0;

const toolsPath = path.join(__dirname, '../src/data/tools.json');
const splitDataDir = path.join(__dirname, '../src/data/tools');

// API routes embed the slug in the path, so it must stay free of '/', '.', and traversal.
const SLUG_RE = /^[a-z0-9-]+$/;

function validateTool(tool: Tool, source: string) {
    const identifier = `${tool.title} (${source})`;

    if (!tool.url) {
        issues.missing_url.push(identifier);
    } else {
        if (!tool.url.startsWith('http://') && !tool.url.startsWith('https://')) {
            issues.missing_protocol.push(identifier);
        }
        try {
            const url = new URL(tool.url);
            if (url.searchParams.get('ref') !== 'riseofmachine.com') {
                issues.missing_ref.push(identifier);
            }
        } catch (e) {
            // If URL is invalid, it will already be caught by protocol check or be flagged here
            issues.missing_ref.push(`${identifier} (Invalid URL)`);
        }
    }

    if (!tool.slug) {
        issues.missing_slug.push(identifier);
    } else if (!SLUG_RE.test(tool.slug)) {
        issues.invalid_slug.push(`${identifier} → "${tool.slug}"`);
    }
}

function warnBody(tool: Tool) {
    if (tool.body && toolPageTitle(tool.title, tool.body) === tool.title) {
        warnings.title_falls_back.push(`${tool.title}: ${tool.body}`);
    }
    if (!isValidBody(tool.body)) {
        warnings.body_format.push(`${tool.title}: ${tool.body}`);
    }
}

try {
    // 1. Check monolithic tools.json
    console.log("Checking tools.json...");
    const data: ToolsConfig = JSON.parse(fs.readFileSync(toolsPath, 'utf-8'));
    data.tools.forEach((category: Category) => {
        let lastTool: Tool | null = null;
        category.content.forEach((tool: Tool) => {
            totalTools++;
            validateTool(tool, "tools.json");
            warnBody(tool);

            if (lastTool && tool.title.localeCompare(lastTool.title) < 0) {
                issues.out_of_order.push(`${tool.title} (should be before ${lastTool.title}) in category ${category.category}`);
            }
            lastTool = tool;
        });
    });

    // 2. Check split files
    if (fs.existsSync(splitDataDir)) {
        console.log("Checking split category files...");
        const files = fs.readdirSync(splitDataDir).filter(f => f.endsWith('.json'));

        files.forEach(file => {
            const filePath = path.join(splitDataDir, file);
            const content = JSON.parse(fs.readFileSync(filePath, 'utf-8'));

            if (!Array.isArray(content)) {
                issues.invalid_structure.push(`File: ${file} - Expected Array, got ${typeof content}`);
                return;
            }

            const tools: Tool[] = content;
            let lastTool: Tool | null = null;
            tools.forEach(tool => {
                totalSplitTools++;
                validateTool(tool, file);

                if (lastTool && tool.title.localeCompare(lastTool.title) < 0) {
                    issues.out_of_order.push(`${tool.title} (should be before ${lastTool.title}) in split file ${file}`);
                }
                lastTool = tool;
            });
        });
    }

    // 3. Every category needs keyword-targeted SEO copy within search-snippet limits.
    console.log("Checking category SEO copy...");
    const seoPath = path.join(__dirname, '../src/data/category-seo.json');
    const seo: Record<string, Record<string, string>> = JSON.parse(fs.readFileSync(seoPath, 'utf-8'));
    data.tools.forEach((category: Category) => {
        const entry = seo[category.category];
        if (!entry) {
            issues.seo.push(`${category.category}: missing entry in category-seo.json`);
            return;
        }
        for (const field of ['title', 'h1', 'keyword', 'description', 'intro']) {
            if (!entry[field]) issues.seo.push(`${category.category}: missing "${field}"`);
        }
        if (entry.title && entry.title.length > 42) {
            issues.seo.push(`${category.category}: title is ${entry.title.length} chars (max 42 before the site suffix)`);
        }
        if (entry.description && (entry.description.length < 120 || entry.description.length > 160)) {
            issues.seo.push(`${category.category}: description is ${entry.description.length} chars (120–160)`);
        }
    });

    // --- Reporting ---
    console.log(`\nReport Summary:`);
    console.log(`Total tools processed: ${totalTools} (+ ${totalSplitTools} split)`);
    console.log(`Issues found: ${Object.values(issues).flat().length}`);

    if (issues.missing_url.length > 0) {
        console.log("\n❌ Missing URLs:");
        issues.missing_url.forEach(i => console.log(`   - ${i}`));
    }

    if (issues.missing_protocol.length > 0) {
        console.log("\n❌ Missing Protocol (http/https):");
        issues.missing_protocol.forEach(i => console.log(`   - ${i}`));
    }

    if (issues.missing_ref.length > 0) {
        console.log("\n❌ Missing ref parameter (?ref=riseofmachine.com):");
        issues.missing_ref.forEach(i => console.log(`   - ${i}`));
    }

    if (issues.missing_slug.length > 0) {
        console.log("\n❌ Missing Slugs:");
        issues.missing_slug.forEach(i => console.log(`   - ${i}`));
    }

    if (issues.invalid_slug.length > 0) {
        console.log("\n❌ Invalid Slugs (must match ^[a-z0-9-]+$):");
        issues.invalid_slug.forEach(i => console.log(`   - ${i}`));
    }

    if (issues.out_of_order.length > 0) {
        console.log("\n❌ Alphabetical Order Issues:");
        issues.out_of_order.forEach(i => console.log(`   - ${i}`));
    }

    if (issues.invalid_structure.length > 0) {
        console.log("\n❌ Invalid JSON Structure (Split Files):");
        issues.invalid_structure.forEach(i => console.log(`   - ${i}`));
    }

    if (issues.seo.length > 0) {
        console.log("\n❌ Category SEO copy (src/data/category-seo.json):");
        issues.seo.forEach(i => console.log(`   - ${i}`));
    }

    const printWarnings = (heading: string, list: string[]) => {
        if (!list.length) return;
        console.log(`\n⚠️  ${heading} (${list.length}):`);
        list.slice(0, 10).forEach(i => console.log(`   - ${i}`));
        if (list.length > 10) console.log(`   …and ${list.length - 10} more`);
    };
    printWarnings("Body too long for the page title, so the title is just the name", warnings.title_falls_back);
    printWarnings("Body is not 5-6 words ending with a period", warnings.body_format);

    const issueCount = Object.values(issues).flat().length;
    if (issueCount === 0) {
        console.log("\n✅ Data check passed! No issues found.");
    } else {
        process.exit(1);
    }

} catch (error: any) {
    console.error('❌ Error checking data:', error.message);
    process.exit(1);
}
