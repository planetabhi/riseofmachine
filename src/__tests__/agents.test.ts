import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DISCOVERY_RESOURCES, MCP_CONFIGS, loadAgentSkills } from '../components/agents/data';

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

    it('uses valid JSON for every MCP client config snippet', () => {
        for (const cfg of MCP_CONFIGS) {
            expect(() => JSON.parse(cfg.code)).not.toThrow();
        }
    });

    it('points static public discovery links to files that exist', () => {
        const generatedAtBuild = new Set(['/rss.xml', '/sitemap-index.xml']);
        for (const res of DISCOVERY_RESOURCES) {
            if (generatedAtBuild.has(res.href)) continue;
            const filePath = path.join(process.cwd(), 'public', res.href.replace(/^\//, ''));
            expect(fs.existsSync(filePath), `Missing public file for ${res.href}`).toBe(true);
        }
    });
});
