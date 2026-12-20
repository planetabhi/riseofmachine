// Reads a tool's official Resources and Community links from its homepage HTML.
// Pure function: no I/O. The HTML is untrusted; only <a href> values are read.

import { parse } from 'node-html-parser';
import { getDomain } from 'tldts';
import type { CommunityLinkType, LinkType, ResourceLinkType, ToolLinks } from '../../src/types/index.ts';

export const RESOURCE_TYPES: readonly ResourceLinkType[] = ['docs', 'api', 'pricing', 'changelog', 'status', 'privacy', 'terms'];
export const COMMUNITY_TYPES: readonly CommunityLinkType[] = ['github', 'x', 'discord', 'linkedin', 'youtube'];
export const LINK_TYPES: readonly LinkType[] = [...RESOURCE_TYPES, ...COMMUNITY_TYPES];

export type LinksStatus = 'ok' | 'empty' | 'redirected' | 'failed';

export interface LinksResult {
    status: LinksStatus;
    links: ToolLinks;
}

const MAX_ANCHORS = 5000;
const MAX_HREF_LENGTH = 2048;
const MAX_URL_LENGTH = 300;
const HANDLE_RE = /^[A-Za-z0-9_.-]{1,64}$/;
const X_HANDLE_RE = /^[A-Za-z0-9_]{1,15}$/;
const EXCLUDED_DOMAINS = new Set(['riseofmachine.com']);

const GITHUB_RESERVED = new Set([
    'sponsors', 'login', 'features', 'topics', 'orgs', 'marketplace', 'explore', 'pricing',
    'about', 'settings', 'signup', 'join', 'enterprise', 'apps', 'collections', 'trending',
]);
const X_RESERVED = new Set([
    'intent', 'share', 'home', 'search', 'i', 'hashtag', 'explore', 'settings', 'login',
    'signup', 'messages', 'notifications', 'compose', 'privacy', 'tos', 'about',
]);

interface Candidate {
    url: string;
    // Account name used to pick one candidate when a page links several.
    handle: string;
}

export function registrableDomain(hostname: string): string | null {
    return getDomain(hostname, { allowPrivateDomains: true })?.toLowerCase() ?? null;
}

function bareHost(hostname: string): string {
    return hostname.toLowerCase().replace(/^www\./, '');
}

function pathSegments(pathname: string): string[] {
    return pathname.split('/').filter(Boolean);
}

export function normalizeHref(href: string, base: URL): URL | null {
    const raw = href.trim();
    if (!raw || raw.length > MAX_HREF_LENGTH) return null;
    let url: URL;
    try {
        url = new URL(raw, base);
    } catch {
        return null;
    }
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    url.search = '';
    url.hash = '';
    if (url.pathname.length > 1 && url.pathname.endsWith('/')) url.pathname = url.pathname.replace(/\/+$/, '');
    if (url.href.length > MAX_URL_LENGTH) return null;
    const domain = registrableDomain(url.hostname);
    if (!domain || EXCLUDED_DOMAINS.has(domain)) return null;
    return url;
}

const PRIVACY_SEGMENTS = new Set(['privacy', 'privacy-policy', 'privacypolicy']);
const TERMS_SEGMENTS = new Set(['terms', 'tos', 'terms-of-service', 'terms-of-use', 'terms-and-conditions']);

function legalType(segment: string): ResourceLinkType | null {
    if (PRIVACY_SEGMENTS.has(segment)) return 'privacy';
    if (TERMS_SEGMENTS.has(segment)) return 'terms';
    return null;
}

// Returns the type and the URL to store: the subdomain root, or a one-segment path.
// Deeper paths are rejected because they often point at unrelated pages (e.g. /docs/privacy).
// Exception: /legal/{privacy|terms}, a common layout for policy pages.
export function matchResource(url: URL, toolDomain: string): [ResourceLinkType, string] | null {
    const host = bareHost(url.hostname);
    if (registrableDomain(host) !== toolDomain) return null;
    const sub = host === toolDomain ? '' : host.slice(0, -(toolDomain.length + 1));
    const segs = pathSegments(url.pathname);

    const subType: ResourceLinkType | null =
        sub === 'docs' ? 'docs'
        : sub === 'api' || sub === 'developers' ? 'api'
        : sub === 'status' ? 'status'
        : null;
    if (subType) return [subType, url.origin + '/'];

    if (segs.length === 2 && segs[0]!.toLowerCase() === 'legal') {
        const type = legalType(segs[1]!.toLowerCase());
        return type ? [type, url.href] : null;
    }
    if (segs.length !== 1) return null;
    const first = segs[0]!.toLowerCase();
    const pathType: ResourceLinkType | null =
        first === 'docs' ? 'docs'
        : first === 'api' || first === 'developers' ? 'api'
        : first === 'pricing' ? 'pricing'
        : first === 'changelog' || first === 'releases' ? 'changelog'
        : legalType(first);
    return pathType ? [pathType, url.href] : null;
}

export function matchCommunity(url: URL): [CommunityLinkType, Candidate] | null {
    const host = bareHost(url.hostname);
    const segs = pathSegments(url.pathname);

    if (host === 'github.com') {
        if (segs.length < 1 || segs.length > 2) return null;
        if (GITHUB_RESERVED.has(segs[0]!.toLowerCase())) return null;
        if (!segs.every((s) => HANDLE_RE.test(s))) return null;
        return ['github', { url: `https://github.com/${segs.join('/')}`, handle: segs[0]!.toLowerCase() }];
    }
    if (host === 'x.com' || host === 'twitter.com') {
        if (segs.length !== 1 || X_RESERVED.has(segs[0]!.toLowerCase())) return null;
        if (!X_HANDLE_RE.test(segs[0]!)) return null;
        return ['x', { url: `https://x.com/${segs[0]}`, handle: segs[0]!.toLowerCase() }];
    }
    if (host === 'discord.gg' || host === 'discord.com') {
        const code = host === 'discord.gg'
            ? (segs.length === 1 ? segs[0] : undefined)
            : (segs.length === 2 && segs[0] === 'invite' ? segs[1] : undefined);
        if (!code || !HANDLE_RE.test(code)) return null;
        return ['discord', { url: `https://discord.com/invite/${code}`, handle: code.toLowerCase() }];
    }
    if (host === 'linkedin.com') {
        if (segs.length < 2 || segs[0] !== 'company' || !HANDLE_RE.test(segs[1]!)) return null;
        return ['linkedin', { url: `https://www.linkedin.com/company/${segs[1]}`, handle: segs[1]!.toLowerCase() }];
    }
    if (host === 'youtube.com') {
        const first = segs[0];
        if (!first) return null;
        if (first.startsWith('@') && segs.length === 1 && HANDLE_RE.test(first.slice(1))) {
            return ['youtube', { url: `https://www.youtube.com/${first}`, handle: first.slice(1).toLowerCase() }];
        }
        if ((first === 'c' || first === 'channel') && segs.length === 2 && HANDLE_RE.test(segs[1]!)) {
            return ['youtube', { url: `https://www.youtube.com/${first}/${segs[1]}`, handle: segs[1]!.toLowerCase() }];
        }
        return null;
    }
    return null;
}

const alnum = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

function brandMatches(handle: string, brands: string[]): boolean {
    const h = alnum(handle);
    if (h.length < 3) return false;
    return brands.some((b) => b.length >= 3 && (h === b || h.includes(b) || b.includes(h)));
}

// One link per type. Several distinct accounts: keep the one matching the brand, else none.
function pickCommunity(candidates: Candidate[], brands: string[]): string | null {
    const byHandle = new Map<string, string>();
    for (const c of candidates) {
        const prev = byHandle.get(c.handle);
        if (!prev || c.url.length < prev.length) byHandle.set(c.handle, c.url);
    }
    if (byHandle.size === 1) return [...byHandle.values()][0]!;
    const matching = [...byHandle.entries()].filter(([handle]) => brandMatches(handle, brands));
    return matching.length === 1 ? matching[0]![1] : null;
}

export function extractLinks(html: string, finalUrl: string, toolUrl: string, toolTitle = ''): LinksResult {
    let final: URL;
    let tool: URL;
    try {
        final = new URL(finalUrl);
        tool = new URL(toolUrl);
    } catch {
        return { status: 'failed', links: {} };
    }
    if (final.protocol !== 'https:') return { status: 'failed', links: {} };

    const toolDomain = registrableDomain(tool.hostname);
    if (!toolDomain || registrableDomain(final.hostname) !== toolDomain) {
        return { status: 'redirected', links: {} };
    }

    const root = parse(html, {
        blockTextElements: { script: false, style: false, noscript: false, pre: false },
    });
    const anchors = root.querySelectorAll('a[href]').slice(0, MAX_ANCHORS);

    const resources = new Map<ResourceLinkType, string>();
    const community = new Map<CommunityLinkType, Candidate[]>();

    for (const a of anchors) {
        const url = normalizeHref(a.getAttribute('href') ?? '', final);
        if (!url) continue;

        const resource = matchResource(url, toolDomain);
        if (resource) {
            const [type, href] = resource;
            if (!resources.has(type)) resources.set(type, href);
            continue;
        }
        const match = matchCommunity(url);
        if (match) {
            const [type, candidate] = match;
            const list = community.get(type) ?? [];
            list.push(candidate);
            community.set(type, list);
        }
    }

    const brands = [alnum(toolDomain.split('.')[0] ?? ''), alnum(toolTitle)].filter(Boolean);
    const links: ToolLinks = {};
    for (const type of RESOURCE_TYPES) {
        const url = resources.get(type);
        if (url) links[type] = url;
    }
    for (const type of COMMUNITY_TYPES) {
        const url = pickCommunity(community.get(type) ?? [], brands);
        if (url) links[type] = url;
    }

    return { status: Object.keys(links).length ? 'ok' : 'empty', links };
}
