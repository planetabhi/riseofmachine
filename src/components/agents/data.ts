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

export interface McpToolRow extends NamedRow {
    args: string;
}

export interface Snippet {
    caption: string;
    lang: 'json' | 'toml' | 'shell' | 'text';
    code: string;
}

export interface ClientSetup {
    id: string;
    label: string;
    summary?: string;
    snippets: Snippet[];
}

export interface Surface {
    id: string;
    title: string;
    description: string;
    bestFor: string;
    needs: string;
    updates: string;
}

export interface DiscoveryRow {
    href: string;
    standard: string;
    description: string;
}

// Prose fields accept `code`, **bold**, and [text](href) markup. Inline.astro renders it; the Markdown twin passes it through.
export interface DataNote {
    title: string;
    body: string;
}

export const SITE_URL = 'https://riseofmachine.com';
export const API_BASE = `${SITE_URL}/api/v1`;
export const REPO_URL = 'https://github.com/planetabhi/riseofmachine';
export const SUBMIT_URL = `${REPO_URL}/issues/new?template=suggest-a-new-tool.md`;

export const AGENT_PROMPT = `Help me find the right AI tool for my task.
Fetch and follow the instructions at:
${SITE_URL}/SKILL.md`;

const ASSISTANT_PROMPT = `Read ${SITE_URL}/agents.md and help me connect my agent to Rise of Machine.`;
export const OPEN_IN = [
    { label: 'Open in ChatGPT', href: `https://chatgpt.com/?q=${encodeURIComponent(ASSISTANT_PROMPT)}` },
    { label: 'Open in Claude', href: `https://claude.ai/new?q=${encodeURIComponent(ASSISTANT_PROMPT)}` },
];

// Single source for every client snippet and install link below.
export const MCP_SERVER = {
    name: 'ai-tool-radar',
    command: 'bunx',
    args: ['ai-tool-radar-mcp'],
} as const;

const stdio = { command: MCP_SERVER.command, args: [...MCP_SERVER.args] };
const shellArgs = [MCP_SERVER.command, ...MCP_SERVER.args].join(' ');
export const mcpServersJson = JSON.stringify({ mcpServers: { [MCP_SERVER.name]: stdio } }, null, 2);

export const PLUGIN_MARKETPLACE = '/plugin marketplace add planetabhi/riseofmachine';
export const PLUGIN_INSTALL = '/plugin install ai-tool-radar@riseofmachine';
export const PLUGIN_COMMANDS_BLOCK = `${PLUGIN_MARKETPLACE}\n${PLUGIN_INSTALL}`;

export const SKILLS_INSTALL = 'npx skills add planetabhi/riseofmachine';

export const CLIENTS: ClientSetup[] = [
    {
        id: 'claude-code',
        label: 'Claude Code',
        summary: 'The plugin adds two slash commands and a discovery skill, and updates itself.',
        snippets: [
            { caption: 'Run these commands in Claude Code:', lang: 'text', code: PLUGIN_COMMANDS_BLOCK },
            {
                caption: 'Or add only the MCP server from your terminal:',
                lang: 'shell',
                code: `claude mcp add ${MCP_SERVER.name} -- ${shellArgs}`,
            },
        ],
    },
    {
        id: 'cursor',
        label: 'Cursor',
        snippets: [{ caption: 'Add to `~/.cursor/mcp.json`:', lang: 'json', code: mcpServersJson }],
    },
    {
        id: 'vscode',
        label: 'VS Code',
        snippets: [
            {
                caption: 'Add to `.vscode/mcp.json` in your workspace:',
                lang: 'json',
                code: JSON.stringify({ servers: { [MCP_SERVER.name]: stdio } }, null, 2),
            },
        ],
    },
    {
        id: 'codex',
        label: 'Codex',
        snippets: [
            { caption: 'Run in your terminal:', lang: 'shell', code: `codex mcp add ${MCP_SERVER.name} -- ${shellArgs}` },
            {
                caption: 'Or add to `~/.codex/config.toml`:',
                lang: 'toml',
                code: `[mcp_servers.${MCP_SERVER.name}]\ncommand = "${MCP_SERVER.command}"\nargs = [${MCP_SERVER.args.map((a) => `"${a}"`).join(', ')}]`,
            },
        ],
    },
    {
        id: 'gemini',
        label: 'Gemini CLI',
        summary: 'Restart Gemini CLI to load the server.',
        snippets: [{ caption: 'Add to `~/.gemini/settings.json`:', lang: 'json', code: mcpServersJson }],
    },
    {
        id: 'other',
        label: 'Other',
        summary: 'Neither option needs an API key.',
        snippets: [
            { caption: 'Without MCP, install the agent skills:', lang: 'shell', code: SKILLS_INSTALL },
            { caption: 'Or call the JSON API directly:', lang: 'text', code: API_BASE },
        ],
    },
];

export const SURFACES: Surface[] = [
    {
        id: 'agent-skills',
        title: 'Agent skills',
        description: 'Teaches coding agents to use the catalog.',
        bestFor: 'Agents without MCP support',
        needs: '`npx`',
        updates: 'Manual, with `npx skills update`',
    },
    {
        id: 'mcp-server',
        title: 'MCP server',
        description: 'Six read-only tools for any MCP client.',
        bestFor: 'Claude, Cursor, VS Code, Codex, and Gemini CLI',
        needs: 'Bun 1.2 or newer',
        updates: 'Automatic on each `bunx` run',
    },
    {
        id: 'claude-plugin',
        title: 'Claude Code plugin',
        description: 'Two slash commands and a discovery skill for Claude Code.',
        bestFor: 'Claude Code users',
        needs: 'Claude Code',
        updates: 'Automatic',
    },
    {
        id: 'api',
        title: 'JSON API',
        description: 'Static, versioned JSON with an OpenAPI 3.1 specification.',
        bestFor: 'Your own agent or app',
        needs: 'None',
        updates: 'Automatic',
    },
];

export const MCP_TOOLS: McpToolRow[] = [
    { name: 'list_tools', args: 'page?', description: '24 tools per page, newest first.' },
    { name: 'get_all_tools', args: 'None', description: 'Every tool with full records, in one large response.' },
    { name: 'get_tool', args: 'slug', description: 'One tool with its full description and related tools.' },
    { name: 'list_categories', args: 'None', description: 'Every category with its ID and tool count.' },
    { name: 'list_tools_by_category', args: 'id, page?', description: '24 tools per page from one category, newest first.' },
    { name: 'search_tools', args: 'query, limit?', description: 'Matches by name or feature, 10 by default and up to 50.' },
];

export const PLUGIN_COMMANDS: NamedRow[] = [
    {
        name: '/ai-tool-radar:new [days] [category]',
        description: 'Recent tools by category, with optional day and category filters.',
    },
    {
        name: '/ai-tool-radar:find <need> [free] [open-source]',
        description: 'Three to five matching tools, each with a one-line reason.',
    },
    {
        name: 'tool-discovery (skill)',
        description: 'Loads when you ask which AI tool to use or what is new.',
    },
];

export const API_ENDPOINTS: EndpointRow[] = [
    { path: '/index.json', href: '/api/v1/index.json', description: 'Version, newest tool date, and main links.' },
    { path: '/tools.json', href: '/api/v1/tools.json', description: 'First page, 24 newest tools.' },
    { path: '/tools-all.json', href: '/api/v1/tools-all.json', description: 'Full catalog in one request.' },
    { path: '/categories.json', href: '/api/v1/categories.json', description: 'Every category with its ID, title, and count.' },
    { path: '/search-index.json', href: '/api/v1/search-index.json', description: 'Compact records for search.' },
    { path: '/openapi.json', href: '/api/v1/openapi.json', description: 'OpenAPI 3.1 specification in JSON.' },
    { path: '/openapi.yaml', href: '/api/v1/openapi.yaml', description: 'OpenAPI 3.1 specification in YAML.' },
    { path: '/tools/page/{n}.json', description: 'Later pages of tools.' },
    { path: '/tools/{slug}.json', description: 'One tool with its full description and related tools.' },
    { path: '/tools/category/{id}.json', description: 'First page of a category.' },
    { path: '/tools/category/{id}/page/{n}.json', description: 'Later pages of a category.' },
];

export const API_CURL = `curl -s ${API_BASE}/tools.json`;

export const DATA_NOTES: DataNote[] = [
    {
        title: 'Supported agents',
        body: 'Any MCP client works, such as Claude Code, Cursor, VS Code, Codex, and Gemini CLI. Other agents can use the skills or the JSON API.',
    },
    {
        title: 'Authentication',
        body: 'You do not need an API key or an account. Every integration is read-only.',
    },
    {
        title: 'Data freshness',
        body: 'The API rebuilds with every new tool. The `updated` field in `/api/v1/index.json` shows the newest date.',
    },
    {
        title: 'Rate limits',
        body: 'There is no fixed limit. A content delivery network (CDN) serves every response as a cached static file. Cache responses, and use `/api/v1/tools-all.json` instead of paging through the catalog.',
    },
    {
        title: 'Privacy',
        body: 'The MCP server runs locally. It and the plugin only call riseofmachine.com and collect no usage data.',
    },
    {
        title: 'Versioning',
        body: 'Every endpoint lives under `/api/v1`. The OpenAPI 3.1 specification documents each one.',
    },
    {
        title: 'Data use',
        body: 'The project is MIT-licensed, and `robots.txt` allows search, AI input, and AI training. Link to the tool pages when you show catalog data.',
    },
    {
        title: 'Add a tool to the catalog',
        body: `Create an issue with the [tool suggestion template](${SUBMIT_URL}). Submit one tool per issue.`,
    },
    {
        title: 'Source code and security',
        body: `The code is in the [Rise of Machine GitHub repository](${REPO_URL}). Report vulnerabilities through the [security policy](${REPO_URL}/blob/main/SECURITY.md).`,
    },
];

export const DISCOVERY_RESOURCES: DiscoveryRow[] = [
    {
        href: '/SKILL.md',
        standard: 'SKILL.md',
        description: 'Instructions an agent follows to search the catalog.',
    },
    {
        href: '/agents.md',
        standard: 'Markdown',
        description: 'This page as Markdown.',
    },
    {
        href: '/llms.txt',
        standard: 'llms.txt',
        description: 'Compact site overview for language models.',
    },
    {
        href: '/.well-known/api-catalog',
        standard: 'RFC 9727',
        description: 'Linkset of every directory, category, and OpenAPI specification.',
    },
    {
        href: '/.well-known/mcp/server-card.json',
        standard: 'SEP-1649',
        description: 'MCP Server Card with site resources and capabilities.',
    },
    {
        href: '/.well-known/agent-skills/index.json',
        standard: 'agentskills.io',
        description: 'Agent Skills index with SHA-256 digests.',
    },
    {
        href: '/robots.txt',
        standard: 'Content Signals',
        description: 'Allows search, AI input, and AI training.',
    },
    {
        href: '/rss.xml',
        standard: 'RSS 2.0',
        description: 'Latest 50 tools added.',
    },
    {
        href: '/sitemap-index.xml',
        standard: 'Sitemap',
        description: 'Every page, including tool pages.',
    },
    {
        href: '/insights.json',
        standard: 'JSON',
        description: 'Data behind the `/insights` charts.',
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
