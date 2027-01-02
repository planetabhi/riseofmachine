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

// Env-var names rendered as `KEY=<value>` placeholders — never real secrets.
function envPrefix(pkg: McpPackage): string {
    const required = (pkg.environmentVariables ?? []).filter((e) => e.required !== false);
    if (required.length === 0) return '';
    return required.map((e) => `${e.name}=<value>`).join(' ') + ' ';
}

function versionSuffix(pkg: McpPackage): string {
    return pkg.version ? `@${pkg.version}` : '';
}

function args(pkg: McpPackage): string {
    const all = [...(pkg.runtimeArguments ?? []), ...(pkg.packageArguments ?? [])].filter(Boolean);
    return all.length ? ' ' + all.join(' ') : '';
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
    const env = envPrefix(pkg);
    const id = pkg.identifier;
    const v = versionSuffix(pkg);
    const extra = args(pkg);
    switch (pkg.registryType) {
        case 'npm': {
            const runner = pkg.runtimeHint || 'npx -y';
            return `${env}${runner} ${id}${v}${extra}`.trim();
        }
        case 'pypi': {
            const runner = pkg.runtimeHint || 'uvx';
            return `${env}${runner} ${id}${v}${extra}`.trim();
        }
        case 'oci': {
            const required = (pkg.environmentVariables ?? []).filter((e) => e.required !== false);
            // Docker receives these names as CLI arguments; reject invalid names
            // instead of allowing them to become additional Docker options.
            if (required.some((e) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(e.name))) return '';
            const envArgs = required.map((e) => ` -e ${e.name}`).join('');
            const ver = pkg.version ? `:${pkg.version}` : '';
            return `${env}docker run -i --rm${envArgs} ${id}${ver}${extra}`.trim();
        }
        case 'nuget': {
            const runner = pkg.runtimeHint || 'dnx';
            return `${env}${runner} ${id}${v}${extra}`.trim();
        }
        case 'mcpb':
            return `${env}mcpb install ${id}`.trim();
        default:
            return `${env}${id}${v}${extra}`.trim();
    }
}

// Regenerate OCI commands for catalog entries made by older crawler versions.
export function catalogInstallCommand(server: Pick<McpServer, 'installCommand' | 'installKind' | 'packages'>): string {
    if (server.installKind !== 'package') return server.installCommand;
    const pkg = selectPrimaryPackage(server.packages);
    return pkg?.registryType === 'oci' ? commandForPackage(pkg) : server.installCommand;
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
