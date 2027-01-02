import { describe, it, expect } from 'vitest';
import { slugify, decodeAndSanitize, mapServer, dedupeByName, assignSlugs, sortStable, type RawEntry } from './map';

describe('slugify', () => {
    it('converts reverse-DNS names to hyphenated slugs', () => {
        expect(slugify('ac.inference.sh/mcp')).toBe('ac-inference-sh-mcp');
    });
    it('strips unsafe chars and collapses hyphens', () => {
        expect(slugify('Foo Bar!! Baz')).toBe('foo-bar-baz');
    });
});

describe('decodeAndSanitize', () => {
    it('decodes entities and strips tags', () => {
        expect(decodeAndSanitize('Tom &amp; Jerry &lt;b&gt;bold&lt;/b&gt;')).toBe('Tom & Jerry bold');
    });
    it('returns empty for undefined', () => {
        expect(decodeAndSanitize(undefined)).toBe('');
    });
});

const entry = (over: Partial<RawEntry['server']> = {}, meta: Record<string, unknown> = {}): RawEntry => ({
    server: { name: 'io.example/thing', description: 'desc', version: '1.0.0', ...over },
    _meta: { 'io.modelcontextprotocol.registry/official': { status: 'active', isLatest: true, publishedAt: '2026-01-01T00:00:00Z', ...meta } },
});

describe('mapServer', () => {
    it('falls back title→name when title absent', () => {
        const s = mapServer(entry())!;
        expect(s.title).toBe('io.example/thing');
    });

    it('uses title when present', () => {
        const s = mapServer(entry({ title: 'Thing' }))!;
        expect(s.title).toBe('Thing');
    });

    it('url precedence websiteUrl → repository → remote → detail page', () => {
        expect(mapServer(entry({ websiteUrl: 'https://site' }))!.url).toBe('https://site');
        expect(mapServer(entry({ repository: { url: 'https://repo' } }))!.url).toBe('https://repo');
        expect(mapServer(entry({ remotes: [{ type: 'sse', url: 'https://r/mcp' }] }))!.url).toBe('https://r/mcp');
        expect(mapServer(entry())!.url).toBe('/mcp/servers/io-example-thing');
    });

    it('decodes description entities', () => {
        expect(mapServer(entry({ description: 'A &amp; B' }))!.description).toBe('A & B');
    });

    it('drops non-http(s) link URLs so they can never reach an href', () => {
        const js = mapServer(entry({ websiteUrl: 'javascript:alert(1)', repository: { url: 'javascript:alert(2)' } }))!;
        expect(js.websiteUrl).toBeUndefined();
        expect(js.repository).toBeUndefined();
        expect(js.url).toBe('/mcp/servers/io-example-thing');
        expect(mapServer(entry({ websiteUrl: 'http://ok' }))!.websiteUrl).toBe('http://ok');
    });

    it('never emits env-var values — names only', () => {
        const s = mapServer(
            entry({ packages: [{ registryType: 'npm', identifier: 'x', environmentVariables: [{ name: 'TOKEN', isRequired: true }] }] }),
        )!;
        const env = s.packages[0]!.environmentVariables!;
        expect(env[0]).toEqual({ name: 'TOKEN', required: true });
        expect(Object.keys(env[0]!)).not.toContain('value');
    });

    it('keeps option names and turns user input into placeholders', () => {
        const s = mapServer(
            entry({
                packages: [{
                    registryType: 'pypi', identifier: 'x', runtimeHint: 'uvx',
                    runtimeArguments: [{ name: '--python', value: '3.13' }, { name: '--with', value: 'x[{db}]', variables: { db: {} } }],
                    packageArguments: [
                        { value: 'serve' },
                        { name: '--root', isRequired: true },
                        { name: '--token', value: 'hunter2', isSecret: true, isRequired: true },
                        { name: '--config' },
                        { name: '--stdio', isRequired: true },
                        { valueHint: 'vault path', isRequired: true },
                    ],
                }],
            }),
        )!;
        expect(s.installCommand).toBe('uvx --python 3.13 --with x[<db>] x serve --root <root> --token <token> --stdio <vault_path>');
    });

    it('adds a missing Docker mount, unless the publisher sets their own options', () => {
        const command = (runtimeArguments?: { name: string; value: string }[]) =>
            mapServer(
                entry({
                    name: 'io.github.bimwarp/bimwarp-mcp',
                    packages: [{
                        registryType: 'oci', identifier: 'bwarp:1',
                        packageArguments: [{ value: 'mcp-serve' }, { value: '/workspace' }],
                        ...(runtimeArguments && { runtimeArguments }),
                    }],
                }),
            )!.installCommand;
        expect(command()).toBe('docker run -i --rm --mount type=bind,src=<workspace_dir>,dst=/workspace bwarp:1 mcp-serve /workspace');
        expect(command([{ name: '-v', value: 'models:/workspace' }])).toBe('docker run -i --rm -v models:/workspace bwarp:1 mcp-serve /workspace');
    });

    it.each([
        ['omits an optional option without a value', 'pypi', [{ name: '--python', format: 'string', isRequired: false }], 'uvx demo@1.0'],
        ['omits it before a command too', 'pypi', [{ name: '--from', value: 'demo[mcp]' }, { name: '--python' }, { value: 'demo-mcp' }], 'uvx --from demo[mcp] demo-mcp'],
        ['uses the default', 'pypi', [{ name: '--python', default: '3.12' }], 'uvx --python 3.12 demo@1.0'],
        ['asks for a required value', 'pypi', [{ name: '--python', isRequired: true }], 'uvx --python <python> demo@1.0'],
        ['keeps options that take no value', 'npm', [{ name: '--yes' }, { name: '--verbose', format: 'boolean' }], 'npx -y --yes --verbose demo@1.0'],
        ['keeps a Docker option listed apart from its value', 'oci', [{ name: '-e' }, { value: 'TOKEN' }], 'docker run -i --rm -e TOKEN demo:1.0'],
        ['omits a Docker option without a value', 'oci', [{ name: '--network' }, { name: '--init' }], 'docker run -i --rm --init demo:1.0'],
    ])('%s', (_, registryType, runtimeArguments, command) => {
        const s = mapServer(entry({ packages: [{ registryType, identifier: 'demo', version: '1.0', runtimeArguments }] }))!;
        expect(s.installCommand).toBe(command);
    });

    it('resolves first HTTPS icon as iconUrl', () => {
        const s = mapServer(entry({ icons: ['http://insecure/a.png', 'https://safe/b.png'] }))!;
        expect(s.iconUrl).toBe('https://safe/b.png');
    });

    it('flags deprecated status', () => {
        expect(mapServer(entry({}, { status: 'deprecated' }))!.status).toBe('deprecated');
    });

    it('returns null when name missing', () => {
        expect(mapServer({ server: { description: 'x' } })).toBeNull();
    });
});

describe('dedupeByName / assignSlugs / sortStable', () => {
    it('dedupes by name keeping first', () => {
        const out = dedupeByName([{ name: 'a' }, { name: 'a' }, { name: 'b' }]);
        expect(out).toHaveLength(2);
    });

    it('assigns collision-safe slugs', () => {
        const base = mapServer(entry())!;
        const out = assignSlugs([base, { ...base, name: 'io.example.thing' }]);
        expect(out[0]!.slug).toBe('io-example-thing');
        expect(out[1]!.slug).toBe('io-example-thing-2');
    });

    it('sorts A–Z by name', () => {
        const s = (name: string) => ({ ...mapServer(entry())!, name });
        const out = sortStable([s('zebra'), s('alpha'), s('mango')]);
        expect(out.map((x) => x.name)).toEqual(['alpha', 'mango', 'zebra']);
    });
});
