import { loadIcons } from '../../utils/svg-icons';
import { icon as sidebarIcon } from '../sidebar-icons';

const icons = loadIcons(
    import.meta.glob<string>('../../assets/agent-icons/*.svg', { query: '?raw', import: 'default', eager: true }),
    'ag-svg',
);

// Wraps either set in one span so every icon on the page sizes and aligns the same way.
export function agIcon(name: string, className = ''): string {
    const svg = icons[name] ?? sidebarIcon(name);
    return `<span class="ag-icon${className ? ` ${className}` : ''}" aria-hidden="true">${svg}</span>`;
}

export const SECTION_ICONS: Record<string, string> = {
    start: 'flash',
    connect: 'plug',
    surfaces: 'stacks',
    examples: 'chat',
    'mcp-server': 'chip',
    'agent-skills': 'book-open',
    'claude-plugin': 'wrench',
    api: 'code',
    discovery: 'globe',
    data: 'shield',
};
