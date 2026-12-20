// Shared helpers for /insights charts: formatting, tooltip, keyboard navigation, chart contract.

import { format } from 'd3-format';
import type { InsightsData, Selection, ToolRow } from './aggregate.ts';

export const fmtPct = format('.0%');
export const fmtInt = format(',');

export const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const duration = (): number => (reducedMotion() ? 0 : 250);

export interface ChartState {
    data: InsightsData;
    rows: ToolRow[]; // filters applied
    year: number; // snapshot year
}

export interface Handlers {
    open: (sel: Selection, label: string) => void;
}

export interface Chart {
    draw: (state: ChartState) => void;
}

// One floating tooltip per chart. Marks carry their own aria-label, so this stays aria-hidden.
export class Tooltip {
    private el: HTMLDivElement;
    constructor(private host: HTMLElement) {
        this.el = document.createElement('div');
        this.el.className = 'ins-tooltip nu-u-bg nu-u-text--secondary nu-u-shadow-dialog nu-u-radius-sm nu-c-fs-small';
        this.el.setAttribute('aria-hidden', 'true');
        this.el.hidden = true;
        host.appendChild(this.el);
    }

    private fill(title: string, lines: string[]) {
        const strong = document.createElement('strong');
        strong.className = 'nu-u-text--primary';
        strong.textContent = title;
        this.el.replaceChildren(strong, ...lines.map((line) => {
            const span = document.createElement('span');
            span.textContent = line;
            return span;
        }));
        this.el.hidden = false;
    }

    private place(x: number, y: number) {
        const hostW = this.host.clientWidth;
        const w = this.el.offsetWidth;
        const h = this.el.offsetHeight;
        const left = Math.max(4, Math.min(hostW - w - 4, x - w / 2));
        const top = y - h - 12 < 0 ? y + 16 : y - h - 12;
        this.el.style.transform = `translate(${left}px, ${top}px)`;
    }

    showAtPointer(event: PointerEvent, title: string, lines: string[]) {
        this.fill(title, lines);
        const r = this.host.getBoundingClientRect();
        this.place(event.clientX - r.left, event.clientY - r.top);
    }

    showAtElement(target: Element, title: string, lines: string[]) {
        this.fill(title, lines);
        const r = this.host.getBoundingClientRect();
        const b = target.getBoundingClientRect();
        this.place(b.left - r.left + b.width / 2, b.top - r.top);
    }

    hide() {
        this.el.hidden = true;
    }
}

// Single tab stop per chart; arrows move between marks, Enter/Space activates.
export function roving(root: HTMLElement, selector: string, onActivate: (el: Element) => void) {
    root.addEventListener('keydown', (e) => {
        const items = [...root.querySelectorAll<HTMLElement | SVGElement>(selector)];
        const i = items.indexOf(document.activeElement as HTMLElement);
        if (i < 0) return;
        let next: number;
        switch (e.key) {
            case 'ArrowRight':
            case 'ArrowDown': next = i + 1; break;
            case 'ArrowLeft':
            case 'ArrowUp': next = i - 1; break;
            case 'Home': next = 0; break;
            case 'End': next = items.length - 1; break;
            case 'Enter':
            case ' ':
                e.preventDefault();
                onActivate(items[i]!);
                return;
            default:
                return;
        }
        e.preventDefault();
        next = Math.max(0, Math.min(items.length - 1, next));
        items[i]!.setAttribute('tabindex', '-1');
        items[next]!.setAttribute('tabindex', '0');
        (items[next] as HTMLElement).focus();
    });
}

// Keeps exactly one tab stop after a redraw.
export function ensureTabStop(root: Element, selector: string) {
    const items = [...root.querySelectorAll(selector)];
    if (!items.length) return;
    const current = items.filter((el) => el.getAttribute('tabindex') === '0');
    if (current.length === 1) return;
    items.forEach((el, i) => el.setAttribute('tabindex', i === 0 ? '0' : '-1'));
}
