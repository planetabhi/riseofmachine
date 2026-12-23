import { loadIcons } from '../utils/svg-icons';

// Kept apart from the sidebar set so each can be refined independently.
const icons = loadIcons(
    import.meta.glob<string>('../assets/detail-icons/*.svg', { query: '?raw', import: 'default', eager: true }),
    'detail-fact-icon',
);

export function detailIcon(name: string): string {
    return `<span class="detail-fact-tile" aria-hidden="true">${icons[name] ?? ''}</span>`;
}
