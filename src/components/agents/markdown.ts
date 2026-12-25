import { buildExamples, catalogStats, formatStats } from './catalog';
import {
    AGENT_PROMPT,
    API_BASE,
    API_CURL,
    API_ENDPOINTS,
    CLIENTS,
    DATA_NOTES,
    DISCOVERY_RESOURCES,
    MCP_TOOLS,
    PLUGIN_COMMANDS,
    SITE_URL,
    SKILLS_INSTALL,
    SURFACES,
    loadAgentSkills,
} from './data';

const FENCE_LABELS: Record<string, string> = { shell: 'shell-session' };
const fence = (lang: string, code: string) => `\`\`\`${FENCE_LABELS[lang] ?? lang}\n${code}\n\`\`\``;
const abs = (href: string) => (href.startsWith('/') ? `${SITE_URL}${href}` : href);

export function renderAgentsMarkdown(): string {
    const out: string[] = [];
    const stats = formatStats(catalogStats());

    out.push(
        '# Rise of Machine for agents',
        '',
        'Connect Claude, Cursor, Codex, and any Model Context Protocol (MCP) client to the Rise of Machine AI tools catalog. Agents then answer from the live catalog instead of from model memory. You do not need an API key or an account, and every integration is read-only.',
        '',
        'The catalog contains the following:',
        '',
        stats.map((s) => `- ${s.label}: ${s.value}`).join('\n'),
        '',
        '## Quick start',
        '',
        'Paste the following prompt into your agent:',
        '',
        fence('text', AGENT_PROMPT),
        '',
        '## Integration options',
        '',
        'Rise of Machine offers the following integrations:',
        '',
        '| Integration | Best for | Requires | Updates |',
        '| --- | --- | --- | --- |',
        ...SURFACES.map((s) => `| ${s.title} | ${s.bestFor} | ${s.needs} | ${s.updates} |`),
        '',
        '## Connect your agent',
        '',
        'Follow the setup steps for your client.',
    );

    for (const client of CLIENTS) {
        out.push('', `### ${client.label}`);
        if (client.summary) out.push('', client.summary);
        for (const s of client.snippets) out.push('', s.caption, '', fence(s.lang, s.code));
    }

    out.push('', '## Example prompts', '', 'Paste any of the following prompts into your agent:');
    for (const ex of buildExamples()) out.push('', fence('text', ex.prompt));

    out.push('', '## Agent skills', '', 'Run the following command in your terminal to install the skills:', '', fence('shell', SKILLS_INSTALL), '', 'The following skills are available:', '');
    for (const s of loadAgentSkills()) out.push(`- [${s.name}](${abs(s.url)}): ${s.description}`);

    out.push('', '## MCP server tools', '', 'The MCP server provides the following tools:', '', '| Tool | Arguments | Description |', '| --- | --- | --- |');
    for (const t of MCP_TOOLS) out.push(`| \`${t.name}\` | ${t.args} | ${t.description} |`);

    out.push('', '## Claude Code plugin commands', '', 'The plugin provides the following commands and skill:', '', '| Command or skill | Description |', '| --- | --- |');
    for (const c of PLUGIN_COMMANDS) out.push(`| \`${c.name}\` | ${c.description} |`);

    out.push('', '## JSON API', '', `The API base URL is \`${API_BASE}\`. The following example requests the first page of tools:`, '', fence('shell', API_CURL), '', 'The API provides the following endpoints:', '', '| Endpoint | Returns |', '| --- | --- |');
    for (const ep of API_ENDPOINTS) out.push(`| \`${ep.path}\` | ${ep.description} |`);

    out.push('', '## Discovery files', '', 'Agents and crawlers can read the site through the following entry points:', '');
    for (const r of DISCOVERY_RESOURCES) out.push(`- [${r.standard}](${abs(r.href)}): ${r.description}`);

    out.push('', '## Security and data use', '', 'This section describes how the integrations handle access, data, and privacy.');
    for (const n of DATA_NOTES) out.push('', `### ${n.title}`, '', n.body);

    return `${out.join('\n')}\n`;
}
