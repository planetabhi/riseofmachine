import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { allTools } from '@api/repositories/tools';
import { buildExamples } from '../components/agents/catalog';
import {
    CLIENTS,
    DISCOVERY_RESOURCES,
    MCP_SERVER,
    loadAgentSkills,
} from '../components/agents/data';
import { renderAgentsMarkdown } from '../components/agents/markdown';

describe('agents page data', () => {
    it('loads published agent skills from .well-known/agent-skills/index.json', () => {
        const skills = loadAgentSkills();
        expect(skills.length).toBeGreaterThanOrEqual(2);
        expect(skills.map((s) => s.name)).toContain('browse-ai-tools');
        expect(skills.map((s) => s.name)).toContain('agent-ready-features');
    });

    it('returns an empty list when the skills index is missing or malformed', () => {
        expect(loadAgentSkills('/nonexistent/index.json')).toEqual([]);

        const tmp = path.join(os.tmpdir(), `rom-agents-test-${Date.now()}.json`);
        try {
            fs.writeFileSync(tmp, JSON.stringify({ skills: [{ name: 'ok' }, null, 'bad'] }));
            expect(loadAgentSkills(tmp)).toEqual([]);
        } finally {
            fs.rmSync(tmp, { force: true });
        }
    });

    it('uses valid JSON for every JSON client config snippet', () => {
        for (const client of CLIENTS) {
            for (const s of client.snippets) {
                if (s.lang === 'json') expect(() => JSON.parse(s.code), client.id).not.toThrow();
            }
        }
    });

    it('derives every client snippet from MCP_SERVER', () => {
        const toml = CLIENTS.flatMap((c) => c.snippets).find((s) => s.lang === 'toml');
        expect(toml?.code).toBe(
            `[mcp_servers.${MCP_SERVER.name}]\ncommand = "${MCP_SERVER.command}"\nargs = ["${MCP_SERVER.args[0]}"]`,
        );
    });

    it('builds examples from real catalog tools', () => {
        const examples = buildExamples();
        expect(examples.length).toBeGreaterThan(0);
        const titles = new Set(allTools().map((t) => t.title));
        const compare = examples.find((e) => e.id === 'compare');
        if (compare) expect([...titles].some((t) => compare.prompt.includes(t))).toBe(true);
    });

    it('renders a Markdown twin with every section', () => {
        const md = renderAgentsMarkdown();
        for (const heading of ['# Rise of Machine for agents', '## Connect your agent', '## MCP server tools', '## JSON API', '## Security and data use']) {
            expect(md).toContain(heading);
        }
        for (const client of CLIENTS) expect(md).toContain(`### ${client.label}`);
    });

    it('points static public discovery links to files that exist', () => {
        const generatedAtBuild = new Set(['/rss.xml', '/sitemap-index.xml', '/agents.md']);
        for (const res of DISCOVERY_RESOURCES) {
            if (generatedAtBuild.has(res.href)) continue;
            const filePath = path.join(process.cwd(), 'public', res.href.replace(/^\//, ''));
            expect(fs.existsSync(filePath), `Missing public file for ${res.href}`).toBe(true);
        }
    });
});
