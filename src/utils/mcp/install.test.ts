import { describe, it, expect } from 'vitest';
import { buildInstallCommand, catalogInstallCommand, envNeeds, packagePageUrl, selectPrimaryPackage } from './install';
import type { McpPackage, McpRemote } from '../../types/mcp';

const pkg = (over: Partial<McpPackage>): McpPackage => ({
    registryType: 'npm',
    identifier: 'demo',
    transport: 'stdio',
    ...over,
});

describe('packagePageUrl', () => {
    it.each([
        ['npm', '@scope/mcp', 'https://www.npmjs.com/package/@scope/mcp'],
        ['pypi', 'agami-core', 'https://pypi.org/project/agami-core/'],
        ['nuget', 'Devart.Mcp', 'https://www.nuget.org/packages/Devart.Mcp'],
        ['oci', 'docker.io/acme/server:0.1.1', 'https://hub.docker.com/r/acme/server'],
        ['oci', 'ghcr.io/acme/server:1.0', 'https://ghcr.io/acme/server'],
        ['mcpb', 'https://github.com/a/b/releases/download/v1/b.mcpb', 'https://github.com/a/b/releases/download/v1/b.mcpb'],
    ] as const)('links %s %s', (registryType, identifier, url) => {
        expect(packagePageUrl(pkg({ registryType, identifier }))).toBe(url);
    });

    it.each([
        ['npm', '../../evil'],
        ['npm', 'a b?x=1'],
        ['oci', 'registry.example.com/acme/server:1.0'],
        ['mcpb', 'javascript:alert(1)'],
    ] as const)('returns nothing for %s %s', (registryType, identifier) => {
        expect(packagePageUrl(pkg({ registryType, identifier }))).toBe('');
    });
});

describe('envNeeds', () => {
    it('marks a variable required only when every package requires it', () => {
        const needs = envNeeds([
            pkg({
                registryType: 'oci',
                environmentVariables: [
                    { name: 'TZ', description: 'Set it.', required: true },
                    { name: 'KEY', required: true },
                    { name: 'IMAGE_ONLY', required: true },
                ],
            }),
            pkg({
                environmentVariables: [
                    { name: 'DEBUG', required: false },
                    { name: 'TZ', description: 'Defaults to yours.' },
                    { name: 'KEY', required: true },
                ],
            }),
        ]);
        expect(needs).toEqual([
            { name: 'KEY', description: '', required: true, requiredFor: [] },
            { name: 'TZ', description: 'Defaults to yours.', required: false, requiredFor: ['oci'] },
            { name: 'IMAGE_ONLY', description: '', required: false, requiredFor: ['oci'] },
            { name: 'DEBUG', description: '', required: false, requiredFor: [] },
        ]);
    });

    it('returns nothing without packages', () => {
        expect(envNeeds([])).toEqual([]);
    });
});

describe('selectPrimaryPackage', () => {
    it('prefers stdio transport, then registry order npm→pypi→oci→nuget→mcpb', () => {
        const chosen = selectPrimaryPackage([
            pkg({ registryType: 'pypi', identifier: 'a', transport: 'stdio' }),
            pkg({ registryType: 'npm', identifier: 'b', transport: 'stdio' }),
        ]);
        expect(chosen?.identifier).toBe('b');
    });

    it('prefers a stdio package over a non-stdio one of higher registry order', () => {
        const chosen = selectPrimaryPackage([
            pkg({ registryType: 'npm', identifier: 'a', transport: 'streamable-http' }),
            pkg({ registryType: 'pypi', identifier: 'b', transport: 'stdio' }),
        ]);
        expect(chosen?.identifier).toBe('b');
    });
});

describe('buildInstallCommand', () => {
    it('npm → npx -y with version', () => {
        const r = buildInstallCommand({ packages: [pkg({ identifier: 'foo', version: '1.2.3' })], remotes: [] });
        expect(r.installKind).toBe('package');
        expect(r.installCommand).toBe('npx -y foo@1.2.3');
    });

    it('omits @version when absent', () => {
        const r = buildInstallCommand({ packages: [pkg({ identifier: 'foo' })], remotes: [] });
        expect(r.installCommand).toBe('npx -y foo');
    });

    it('pypi → uvx', () => {
        const r = buildInstallCommand({ packages: [pkg({ registryType: 'pypi', identifier: 'bar' })], remotes: [] });
        expect(r.installCommand).toBe('uvx bar');
    });

    it('oci → docker run with :version', () => {
        const r = buildInstallCommand({ packages: [pkg({ registryType: 'oci', identifier: 'img', version: '2' })], remotes: [] });
        expect(r.installCommand).toBe('docker run -i --rm img:2');
    });

    it('forwards every declared OCI environment variable to the container by name', () => {
        const p = pkg({
            registryType: 'oci', identifier: 'img', version: '2',
            environmentVariables: [
                { name: 'API_KEY', required: true },
                { name: 'CONFIG', required: true },
                { name: 'OPTIONAL', required: false },
            ],
            packageArguments: ['serve'],
        });
        const result = buildInstallCommand({ packages: [p], remotes: [] });
        expect(result.installCommand).toBe('API_KEY=<value> CONFIG=<value> docker run -i --rm -e API_KEY -e CONFIG -e OPTIONAL img:2 serve');
        expect(catalogInstallCommand({ ...result, installCommand: 'old', packages: [p] })).toBe(result.installCommand);
    });

    it.each([
        [['--volume', '/:/host']],
        [['--volume=/:/host']],
        [['-v', '/var/run/docker.sock:/var/run/docker.sock']],
        [['-v/:/host']],
        [['-v', '~/.ssh:/keys:ro']],
        [['-v', '../..:/host']],
        [['-v', '$HOME:/host']],
        [['-v', 'C:\\Users:/host']],
        [['--mount', 'type=bind,src=/,dst=/host']],
        [['--mount', 'type=bind,src=<dir>,src=/etc,dst=/host']],
        [['--mount', 'type=volume,src=x,dst=/host,volume-opt=type=none,volume-opt=o=bind,volume-opt=device=/']],
        [['--mount']],
        [['--privileged']],
        [['--privileged=true']],
        [['--cap-add', 'SYS_ADMIN']],
        [['--device', '/dev/sda']],
        [['--pid', 'host']],
        [['--network', 'container:db']],
        [['--security-opt', 'seccomp=unconfined']],
        [['--volumes-from', 'db']],
        [['--env-file', '/etc/environment']],
    ])('rejects unsafe Docker options %j', (runtimeArguments) => {
        const p = pkg({ registryType: 'oci', identifier: 'demo/image', runtimeArguments });
        expect(buildInstallCommand({ packages: [p], remotes: [] }).installCommand).toBe('');
    });

    it.each([
        [['-v', 'app-data:/data']],
        [['--volume', '<project_dir>:/project:ro']],
        [['--mount', 'type=volume,src=app-data,dst=/data']],
        [['--mount', 'type=bind,source=<dir>,target=/work,readonly']],
        [['--cap-drop=ALL', '--read-only', '--security-opt=no-new-privileges:true']],
        [['-p', '127.0.0.1:9222:9222', '--network', 'none', '--user', '<uid_gid>']],
    ])('keeps safe Docker options %j', (runtimeArguments) => {
        const p = pkg({ registryType: 'oci', identifier: 'demo/image', runtimeArguments });
        expect(buildInstallCommand({ packages: [p], remotes: [] }).installCommand).toBe(
            `docker run -i --rm ${runtimeArguments.join(' ')} demo/image`,
        );
    });

    it('rejects a Docker image name that would be read as an option', () => {
        const p = pkg({ registryType: 'oci', identifier: '--privileged', packageArguments: ['demo/image'] });
        expect(buildInstallCommand({ packages: [p], remotes: [] }).installCommand).toBe('');
    });

    it('does not turn invalid OCI environment names into Docker arguments', () => {
        const p = pkg({ registryType: 'oci', environmentVariables: [{ name: 'TOKEN --privileged' }] });
        expect(buildInstallCommand({ packages: [p], remotes: [] }).installCommand).toBe('');
    });

    it('includes one sign-in option for servers that accept several', () => {
        const packages = [pkg({ environmentVariables: [{ name: 'JSM_CLOUD_ID', required: true }, { name: 'JSM_EMAIL' }, { name: 'JSM_API_TOKEN' }, { name: 'JSM_OAUTH_TOKEN' }] })];
        const server = { installKind: 'package' as const, installCommand: 'old', packages };
        expect(catalogInstallCommand({ ...server, name: 'io.github.rrvrs/jira-alerts-mcp' })).toBe(
            'JSM_CLOUD_ID=<value> JSM_EMAIL=<value> JSM_API_TOKEN=<value> npx -y demo',
        );
        expect(catalogInstallCommand({ ...server, name: 'io.example/other' })).toBe('JSM_CLOUD_ID=<value> npx -y demo');
    });

    it('rebuilds cached package commands but leaves remote ones alone', () => {
        expect(catalogInstallCommand({ installKind: 'package', installCommand: 'old', packages: [pkg({})] })).toBe('npx -y demo');
        expect(catalogInstallCommand({ installKind: 'remote', installCommand: 'https://example.test', packages: [pkg({ registryType: 'oci' })] })).toBe('https://example.test');
    });

    it('nuget → dnx, mcpb → mcpb install', () => {
        expect(buildInstallCommand({ packages: [pkg({ registryType: 'nuget', identifier: 'n' })], remotes: [] }).installCommand).toBe('dnx n');
        expect(buildInstallCommand({ packages: [pkg({ registryType: 'mcpb', identifier: 'm' })], remotes: [] }).installCommand).toBe('mcpb install m');
    });

    it.each([
        ['npm', 'KEY=<value> npx -y foo'],
        ['oci', 'KEY=<value> docker run -i --rm -e KEY -e UNMARKED -e OPTIONAL foo'],
    ] as const)('%s commands ask only for variables marked required', (registryType, command) => {
        const p = pkg({
            registryType, identifier: 'foo',
            environmentVariables: [{ name: 'KEY', required: true }, { name: 'UNMARKED' }, { name: 'OPTIONAL', required: false }],
        });
        expect(buildInstallCommand({ packages: [p], remotes: [] }).installCommand).toBe(command);
    });

    it('env vars appear as KEY=<value> placeholders, never values', () => {
        const r = buildInstallCommand({
            packages: [pkg({ identifier: 'foo', environmentVariables: [{ name: 'API_KEY', required: true }] })],
            remotes: [],
        });
        expect(r.installCommand).toBe('API_KEY=<value> npx -y foo');
        expect(r.installCommand).not.toContain('secret');
    });

    it('puts runtime arguments before the package and package arguments after it', () => {
        const r = buildInstallCommand({
            packages: [pkg({ identifier: 'foo', runtimeArguments: ['--flag'], packageArguments: ['--port', '3000'] })],
            remotes: [],
        });
        expect(r.installCommand).toBe('npx -y --flag foo --port 3000');
    });

    it.each([
        ['a python version', 'pypi', ['--python', '3.12'], ['mcp'], 'uvx --python 3.12 foo@1.0 mcp'],
        ['an extra requirement', 'pypi', ['--with', 'mcp>=1.10,<2'], ['mcp'], 'uvx --with mcp>=1.10,<2 foo@1.0 mcp'],
        ['--from with a command', 'pypi', ['--from', 'foo[mcp]', 'foo-mcp'], [], 'uvx --from foo[mcp] foo-mcp'],
        ['--from with a subcommand', 'pypi', ['--from', 'foo[mcp]'], ['serve'], 'uvx --from foo[mcp] foo serve'],
        ['--from with the command in package arguments', 'pypi', ['--from', 'foo[mcp]'], ['foo-mcp'], 'uvx --from foo[mcp] foo-mcp'],
        ['python -m, which uvx cannot run', 'pypi', ['-m', 'foo.server'], [], ''],
        ['an npm option', 'npm', ['--allow-remote=all'], [], 'npx -y --allow-remote=all foo@1.0'],
        ['--package with a command', 'npm', ['--yes', '--package', 'foo', 'foo-mcp'], [], 'npx -y --yes --package foo foo-mcp'],
        ['--package without a value', 'npm', ['--package'], ['foo-mcp'], 'npx -y --package foo@1.0 foo-mcp'],
        ['a subcommand listed as a runtime argument', 'npm', ['mcp'], [], 'npx -y foo@1.0 mcp'],
        ['the package repeated', 'npm', ['-y', 'foo', '--ide=x'], [], 'npx -y -y foo@1.0 --ide=x'],
        ['an argument with a space', 'npm', [], ['a b'], ''],
        ['docker options', 'oci', ['run', '-i', '--rm', '--mount', 'type=bind,src=<dir>,dst=/work', 'foo'], ['mcp'], 'docker run -i --rm --mount type=bind,src=<dir>,dst=/work foo:1.0 mcp'],
        ['privileged docker options', 'oci', ['--privileged'], [], ''],
    ] as const)('handles %s', (_, registryType, runtimeArguments, packageArguments, command) => {
        const p = pkg({
            registryType, identifier: 'foo', version: '1.0',
            runtimeArguments: [...runtimeArguments], packageArguments: [...packageArguments],
        });
        expect(buildInstallCommand({ packages: [p], remotes: [] }).installCommand).toBe(command);
    });

    it('falls back to remote endpoint when no packages', () => {
        const remotes: McpRemote[] = [{ type: 'streamable-http', url: 'https://x/mcp' }];
        const r = buildInstallCommand({ packages: [], remotes });
        expect(r.installKind).toBe('remote');
        expect(r.installCommand).toBe('https://x/mcp');
    });

    it('none when neither packages nor remotes', () => {
        const r = buildInstallCommand({ packages: [], remotes: [] });
        expect(r.installKind).toBe('none');
        expect(r.installCommand).toBe('');
    });
});
