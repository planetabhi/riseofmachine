import { loadIcons } from '../utils/svg-icons';

// Refine icons in place here; plans/sidebar-icons/raw/ holds the untouched originals.
const icons = loadIcons(
    import.meta.glob<string>('../assets/sidebar-icons/*.svg', { query: '?raw', import: 'default', eager: true }),
    'sidebar-item-icon',
);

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

// rom-icons "Chevron - Right", split into two arms for the t-learn hover spread.
export const chevron = `<span class="t-learn-chevron" aria-hidden="true"><svg class="sidebar-item-chevron" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path class="t-learn-arm t-learn-arm-top" d="M16 8L32 24" /><path class="t-learn-arm t-learn-arm-bot" d="M32 24L16 40" /></svg></span>`;

export function categoryIcon(slug: string): string {
    return icon(CATEGORY_ICONS[slug] ?? 'more');
}
