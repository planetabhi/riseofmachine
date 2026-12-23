// Refine icons in place here; plans/sidebar-icons/raw/ holds the untouched originals.
const files = import.meta.glob('../assets/sidebar-icons/*.svg', {
    query: '?raw',
    import: 'default',
    eager: true,
}) as Record<string, string>;

const SHAPE = /<(path|circle|ellipse|line|polyline|polygon|rect)\b([^>]*?)(\/?)>/g;

// Strips Illustrator cruft and makes the icon inherit `currentColor`.
function clean(svg: string): string {
    const viewBox = svg.match(/viewBox="([^"]+)"/)?.[1] ?? '0 0 48 48';
    const inner = (svg.match(/<svg\b[^>]*>([\s\S]*)<\/svg>/)?.[1] ?? '')
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<title>[\s\S]*?<\/title>/g, '')
        .replace(/<defs>[\s\S]*?<\/defs>/g, '')
        .replace(/<style[\s\S]*?<\/style>/g, '')
        .replace(/\s(id|data-name)="[^"]*"/g, '')
        // Source shapes are either outlines (class or inline `fill:none`) or solid dots; normalize both to currentColor.
        .replace(SHAPE, (_m, tag: string, attrs: string, self: string) => {
            const outline = /\sclass="|fill:\s*none|\sfill="none"/.test(attrs);
            const rest = attrs.replace(/\s(class|style|fill|stroke|stroke-width|stroke-miterlimit)="[^"]*"/g, '');
            return outline
                ? `<${tag}${rest}${self}>`
                : `<${tag}${rest} fill="currentColor" stroke="none"${self}>`;
        })
        .replace(/\s+/g, ' ')
        .trim();
    return `<svg class="sidebar-item-icon" viewBox="${viewBox}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`;
}

const icons: Record<string, string> = {};
for (const [path, svg] of Object.entries(files)) {
    icons[path.split('/').pop()!.replace(/\.svg$/, '')] = clean(svg);
}

// Category slug → icon file. Slugs shared across verticals map to the same icon.
const CATEGORY_ICONS: Record<string, string> = {
    // Tools
    art: 'paint-brush',
    audio: 'headphones',
    code: 'code',
    copywriting: 'quill',
    design: 'pen',
    developer: 'laptop',
    education: 'mortar-board',
    enterprise: 'technology',
    fashion: 'tshirt',
    gaming: 'gamepad',
    health: 'stethoscope',
    llm: 'brain',
    legal: 'file-checked',
    music: 'music-note',
    nocode: 'layout',
    photos: 'camera',
    productivity: 'check-all',
    prompts: 'chat',
    research: 'microscope',
    seo: 'target',
    social: 'users',
    video: 'movie',
    xtras: 'gift',
    // MCPs
    databases: 'stacks',
    'dev-tools': 'wrench',
    'cloud-devops': 'cloud',
    'ai-llm': 'brain',
    'ai-agents': 'chip',
    search: 'loupe',
    'payments-finance': 'credit-card',
    communication: 'message',
    'crm-sales': 'contacts',
    'data-analytics': 'line-chart',
    monitoring: 'dashboard',
    security: 'shield',
    storage: 'disk',
    ecommerce: 'shopping-cart',
    marketing: 'loudspeaker',
    'maps-location': 'pin',
    media: 'image',
    'web-scraping': 'globe',
    automation: 'flow-branch',
    'docs-knowledge': 'book-open',
    other: 'more',
    // Skills
    'agent-workflows': 'flow-tree',
    react: 'planet',
    nextjs: 'window',
    testing: 'flask',
    mobile: 'smart-phone',
};

export function icon(name: string): string {
    return icons[name] ?? icons.more ?? '';
}

export function categoryIcon(slug: string): string {
    return icon(CATEGORY_ICONS[slug] ?? 'more');
}
