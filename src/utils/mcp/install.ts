// Precompute the primary install CTA for a server (§5.8). Pure & deterministic.
// Config values are NEVER emitted — env-var/header names become placeholders only.
import type { McpServer, McpPackage, McpRemote, McpInstallKind, McpRegistryType } from '../../types/mcp';

// Registry-type ordering when choosing the primary package.
const REGISTRY_ORDER: McpRegistryType[] = ['npm', 'pypi', 'oci', 'nuget', 'mcpb'];

// Pick the primary package: prefer stdio transport, then by registry order.
export function selectPrimaryPackage(packages: McpPackage[]): McpPackage | undefined {
    if (packages.length === 0) return undefined;
    const ranked = packages.toSorted((a, b) => {
        const aStdio = a.transport === 'stdio' ? 0 : 1;
        const bStdio = b.transport === 'stdio' ? 0 : 1;
        if (aStdio !== bStdio) return aStdio - bStdio;
        const ai = REGISTRY_ORDER.indexOf(a.registryType);
        const bi = REGISTRY_ORDER.indexOf(b.registryType);
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    });
    return ranked[0];
}

export interface EnvNeed {
    name: string;
    description: string;
    required: boolean; // every package requires it
    requiredFor: McpRegistryType[]; // the packages that do, when only some require it
}

// Variables across a server's packages, required ones first. The primary package's description wins.
export function envNeeds(packages: McpPackage[]): EnvNeed[] {
    const primary = selectPrimaryPackage(packages);
    const ordered = primary ? [primary, ...packages.filter((p) => p !== primary)] : [];
    const vars = ordered.flatMap((p) => p.environmentVariables ?? []).filter((e) => e.name);
    const needs = [...new Set(vars.map((e) => e.name))].map((name): EnvNeed => {
        const requiring = ordered.filter((p) => p.environmentVariables?.some((e) => e.name === name && e.required));
        const required = requiring.length === ordered.length;
        return {
            name,
            description: vars.find((e) => e.name === name && e.description)?.description ?? '',
            required,
            requiredFor: required ? [] : [...new Set(requiring.map((p) => p.registryType))],
        };
    });
    const rank = (n: EnvNeed) => (n.required ? 0 : n.requiredFor.length ? 1 : 2);
    return needs.sort((a, b) => rank(a) - rank(b));
}

// The registry treats a variable as optional unless it is marked required.
const requiredEnv = (pkg: McpPackage) => (pkg.environmentVariables ?? []).filter((e) => e.required).map((e) => e.name);

// Env-var names rendered as `KEY=<value>` placeholders — never real secrets.
function envPrefix(pkg: McpPackage): string {
    return requiredEnv(pkg).map((name) => `${name}=<value> `).join('');
}

function versionSuffix(pkg: McpPackage): string {
    return pkg.version ? `@${pkg.version}` : '';
}

// Options that take no value, so the next token isn't theirs.
export const FLAG_OPTIONS = new Set([
    '--stdio',
    '-y', '--yes', '-q', '--quiet', '--offline', '--prefer-offline', '--isolated', '--no-cache', '--refresh',
    '-i', '--interactive', '-t', '--tty', '-it', '--rm', '--init', '--read-only',
]);

// Split runtime arguments into runner options and the positionals that follow them.
function splitRuntime(tokens: string[]): { options: string[][]; rest: string[] } {
    const options: string[][] = [];
    let i = 0;
    while (i < tokens.length && tokens[i]!.startsWith('-')) {
        const option = tokens[i++]!;
        const next = tokens[i];
        const takesNext = !option.includes('=') && !FLAG_OPTIONS.has(option) && next !== undefined && !next.startsWith('-');
        options.push(takesNext ? [option, tokens[i++]!] : [option]);
    }
    return { options, rest: tokens.slice(i) };
}

// `npx|uvx [options] package [args]`, or `[options] command [args]` when an option names the package.
function runnerCommand(pkg: McpPackage, runner: string): string {
    const { options, rest } = splitRuntime(pkg.runtimeArguments ?? []);
    const own = pkg.packageArguments ?? [];
    const id = pkg.identifier;
    const isPypi = pkg.registryType === 'pypi';
    // `-m module` is for python itself; uvx can't run it.
    if (isPypi && options.some(([o]) => o === '-m')) return '';
    const selects = isPypi ? /^--from(=|$)/ : /^(--package|-p)(=|$)/;
    const selected = options.some(([o, value]) => selects.test(o!) && (o!.includes('=') || value));

    let tail: string[];
    if (selected) {
        // Hyphenated names are executables ("foo-mcp"); single words are subcommands ("serve").
        const named = rest.length > 0 || /^\w+(-\w+)+$/.test(own[0] ?? '');
        tail = [...(named ? [] : [id.split('/').pop()!]), ...rest, ...own];
    } else {
        tail = [`${id}${versionSuffix(pkg)}`, ...(rest[0] === id ? rest.slice(1) : rest), ...own];
    }
    return joinTokens([runner, ...options.flat(), ...tail]);
}

// The panel splits commands on spaces, so an argument containing one can't be represented.
function joinTokens([runner, ...tokens]: string[]): string {
    return tokens.some((t) => /\s/.test(t)) ? '' : [runner, ...tokens].join(' ');
}

const withEnv = (pkg: McpPackage, command: string) => (command ? `${envPrefix(pkg)}${command}` : '');

const imageName = (ref: string) => ref.replace(/@sha256:.*$/, '').replace(/:[\w.-]+$/, '');

// Publisher-supplied options that would give the container control of the host.
const UNSAFE_DOCKER = /^--(privileged|cap-add|device|pid)\b|docker\.sock/;

function dockerCommand(pkg: McpPackage): string {
    const required = requiredEnv(pkg);
    // Docker receives these names as CLI arguments; reject invalid names
    // instead of allowing them to become additional Docker options.
    if (required.some((name) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name))) return '';
    const runtime = pkg.runtimeArguments ?? [];
    if (runtime.some((t) => UNSAFE_DOCKER.test(t))) return '';

    const { options, rest } = splitRuntime(runtime[0] === 'run' ? runtime.slice(1) : runtime);
    const extra = options.filter(
        ([o, value]) => !['-i', '--interactive', '--rm'].includes(o!) && !(/^(-e|--env)$/.test(o!) && required.includes(value ?? '')),
    );
    // Some publishers repeat the image in their arguments.
    const isImage = (t: string | undefined) => !!t && imageName(t) === imageName(pkg.identifier);
    const own = pkg.packageArguments ?? [];
    return joinTokens([
        'docker', 'run', '-i', '--rm',
        ...required.flatMap((name) => ['-e', name]),
        ...extra.flat(),
        `${pkg.identifier}${pkg.version ? `:${pkg.version}` : ''}`,
        ...(isImage(rest[0]) ? rest.slice(1) : rest),
        ...(isImage(own[0]) ? own.slice(1) : own),
    ]);
}

// Public page for a package, or '' when there isn't one we can build safely.
export function packagePageUrl(pkg: Pick<McpPackage, 'registryType' | 'identifier'>): string {
    const id = pkg.identifier;
    if (pkg.registryType === 'mcpb') return URL.canParse(id) && new URL(id).protocol === 'https:' ? id : '';
    if (!/^@?[\w.-]+(\/[\w.-]+)*(:[\w.-]+)?(@sha256:[a-f0-9]+)?$/.test(id) || id.includes('..')) return '';
    switch (pkg.registryType) {
        case 'npm':
            return `https://www.npmjs.com/package/${id}`;
        case 'pypi':
            return `https://pypi.org/project/${id}/`;
        case 'nuget':
            return `https://www.nuget.org/packages/${id}`;
        case 'oci': {
            const image = id.replace(/@sha256:.*$/, '').replace(/:[\w.-]+$/, '');
            if (image.startsWith('ghcr.io/')) return `https://${image}`;
            const hub = image.replace(/^docker\.io\//, '');
            return /^[\w-]+\/[\w.-]+$/.test(hub) ? `https://hub.docker.com/r/${hub}` : '';
        }
        default:
            return '';
    }
}

// Build the copyable command for a single package method (used on the detail page).
export function commandForPackage(pkg: McpPackage): string {
    switch (pkg.registryType) {
        case 'npm':
            return withEnv(pkg, runnerCommand(pkg, pkg.runtimeHint || 'npx -y'));
        case 'pypi':
            return withEnv(pkg, runnerCommand(pkg, pkg.runtimeHint || 'uvx'));
        case 'oci':
            return withEnv(pkg, dockerCommand(pkg));
        case 'nuget':
            return withEnv(pkg, runnerCommand(pkg, pkg.runtimeHint || 'dnx'));
        case 'mcpb':
            return withEnv(pkg, `mcpb install ${pkg.identifier}`);
    }
}

// Rebuild from package data, so command fixes apply without a new crawl.
export function catalogInstallCommand(server: Pick<McpServer, 'installCommand' | 'installKind' | 'packages'>): string {
    if (server.installKind !== 'package') return server.installCommand;
    const pkg = selectPrimaryPackage(server.packages);
    return pkg ? commandForPackage(pkg) : server.installCommand;
}

export interface InstallResult {
    installCommand: string;
    installKind: McpInstallKind;
}

// Method precedence: packages first (stdio/registry order), else first remote, else none.
export function buildInstallCommand(
    server: Pick<McpServer, 'packages' | 'remotes'>,
): InstallResult {
    const pkg = selectPrimaryPackage(server.packages);
    if (pkg) {
        return { installCommand: commandForPackage(pkg), installKind: 'package' };
    }
    const remote: McpRemote | undefined = server.remotes[0];
    if (remote) {
        return { installCommand: remote.url, installKind: 'remote' };
    }
    return { installCommand: '', installKind: 'none' };
}
