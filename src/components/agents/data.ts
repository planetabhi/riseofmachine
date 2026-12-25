import fs from 'node:fs';
import path from 'node:path';

export interface AgentSkillEntry {
    name: string;
    description: string;
    url: string;
    digest?: string;
}

export interface EndpointRow {
    path: string;
    href?: string;
    description: string;
}

export interface NamedRow {
    name: string;
    description: string;
}

export interface ClientConfig {
    id: string;
    label: string;
    note: string;
    code: string;
}

export interface DiscoveryRow {
    path: string;
    href: string;
    standard: string;
    description: string;
}

export const SITE_URL = 'https://riseofmachine.com';
export const API_BASE = `${SITE_URL}/api/v1`;

export const MCP_CONFIGS: ClientConfig[] = [
    {
        id: 'standard',
        label: 'Claude Desktop · Cursor · Gemini CLI',
        note: 'Claude Desktop: claude_desktop_config.json · Cursor: ~/.cursor/mcp.json · Gemini CLI: ~/.gemini/settings.json',
        code: JSON.stringify(
            {
                mcpServers: {
                    'ai-tool-radar': {
                        command: 'bunx',
                        args: ['ai-tool-radar-mcp'],
                    },
                },
            },
            null,
            2,
        ),
    },
    {
        id: 'vscode',
        label: 'VS Code',
        note: 'Workspace .vscode/mcp.json or user mcp.json',
        code: JSON.stringify(
            {
                servers: {
                    'ai-tool-radar': {
                        command: 'bunx',
                        args: ['ai-tool-radar-mcp'],
                    },
                },
            },
            null,
            2,
        ),
    },
];

export const MCP_TOOLS: NamedRow[] = [
    { name: 'list_tools', description: 'Tool summaries, newest first, paginated (24 per page).' },
    { name: 'get_all_tools', description: 'Every tool with full records in one call.' },
    { name: 'get_tool', description: 'A single tool by slug, with its full description and related tools.' },
    { name: 'list_categories', description: 'All categories with tool counts.' },
    { name: 'list_tools_by_category', description: 'Tools in a category, paginated.' },
    { name: 'search_tools', description: 'Search by name or feature.' },
];

export const PLUGIN_INSTALL = `/plugin marketplace add planetabhi/riseofmachine
/plugin install ai-tool-radar@riseofmachine`;

export const SKILLS_INSTALL = 'npx skills add planetabhi/riseofmachine';

export const PLUGIN_COMMANDS: NamedRow[] = [
    {
        name: '/ai-tool-radar:new [days] [category]',
        description: 'Lists recently added tools grouped by category, with optional day window and category filter.',
    },
    {
        name: '/ai-tool-radar:find <need> [free] [open-source]',
        description: 'Returns three to five matching tools for a described need, with a one-line reason for each.',
    },
    {
        name: 'tool-discovery (skill)',
        description: 'Loaded automatically when you ask which AI tool to use or what is new.',
    },
];

export const API_ENDPOINTS: EndpointRow[] = [
    { path: '/index.json', href: '/api/v1/index.json', description: 'Version, newest tool date, and links to main endpoints.' },
    { path: '/tools.json', href: '/api/v1/tools.json', description: 'First page of tools (24 per page), newest first.' },
    { path: '/tools/page/{n}.json', description: 'Later pages of tools.' },
    { path: '/tools-all.json', href: '/api/v1/tools-all.json', description: 'The full catalog in one request.' },
    { path: '/tools/{slug}.json', description: 'Single tool with full body and related picks.' },
    { path: '/tools/category/{id}.json', description: 'First page of tools in a category.' },
    { path: '/tools/category/{id}/page/{n}.json', description: 'Later pages of tools in a category.' },
    { path: '/categories.json', href: '/api/v1/categories.json', description: 'Every category with its ID, title, and count.' },
    { path: '/search-index.json', href: '/api/v1/search-index.json', description: 'Compact records for search.' },
    { path: '/openapi.json', href: '/api/v1/openapi.json', description: 'OpenAPI 3.1 specification (JSON).' },
    { path: '/openapi.yaml', href: '/api/v1/openapi.yaml', description: 'OpenAPI 3.1 specification (YAML).' },
];

export const DISCOVERY_RESOURCES: DiscoveryRow[] = [
    {
        path: '/llms.txt',
        href: '/llms.txt',
        standard: 'llms.txt',
        description: 'Compact, token-efficient site overview across tools, MCP servers, skills, and API.',
    },
    {
        path: '/.well-known/api-catalog',
        href: '/.well-known/api-catalog',
        standard: 'RFC 9727',
        description: 'Linkset enumerating every vertical, category anchor, and OpenAPI spec.',
    },
    {
        path: '/.well-known/mcp/server-card.json',
        href: '/.well-known/mcp/server-card.json',
        standard: 'SEP-1649',
        description: 'MCP Server Card describing site resources and capabilities.',
    },
    {
        path: '/.well-known/agent-skills/index.json',
        href: '/.well-known/agent-skills/index.json',
        standard: 'agentskills.io',
        description: 'Agent Skills discovery index (v0.2.0) with SHA-256 digests.',
    },
    {
        path: '/robots.txt',
        href: '/robots.txt',
        standard: 'Content Signals',
        description: 'Crawl policy: ai-train=yes, search=yes, ai-input=yes.',
    },
    {
        path: '/rss.xml',
        href: '/rss.xml',
        standard: 'RSS 2.0',
        description: 'Latest 50 AI tools added to the directory.',
    },
    {
        path: '/sitemap-index.xml',
        href: '/sitemap-index.xml',
        standard: 'Sitemap',
        description: 'XML sitemap index for all pages and tool detail pages.',
    },
    {
        path: '/insights.json',
        href: '/insights.json',
        standard: 'JSON',
        description: 'Snapshot dataset backing the /insights charts.',
    },
];

export function loadAgentSkills(
    indexPath = path.join(process.cwd(), 'public/.well-known/agent-skills/index.json'),
): AgentSkillEntry[] {
    try {
        const raw = JSON.parse(fs.readFileSync(indexPath, 'utf-8')) as { skills?: unknown };
        if (!Array.isArray(raw.skills)) return [];
        const out: AgentSkillEntry[] = [];
        for (const item of raw.skills) {
            if (!item || typeof item !== 'object') continue;
            const rec = item as Record<string, unknown>;
            if (typeof rec.name !== 'string' || typeof rec.description !== 'string' || typeof rec.url !== 'string') {
                continue;
            }
            const entry: AgentSkillEntry = {
                name: rec.name,
                description: rec.description,
                url: rec.url,
            };
            if (typeof rec.digest === 'string') entry.digest = rec.digest;
            out.push(entry);
        }
        return out;
    } catch {
        return [];
    }
}
