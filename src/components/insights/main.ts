// Client controller for /insights: loads data and draws charts as they scroll into view.

import { parseData, SLUG_RE, snapshotYear, toolsFor, type InsightsData, type Selection } from './aggregate.ts';
import { fmtInt, type Chart, type ChartState, type Handlers } from './shared.ts';
import { createPricing } from './pricing.ts';
import { createEndings } from './endings.ts';
import { playCue } from '../../utils/sound.ts';

const FACTORIES: Record<string, (host: HTMLElement, h: Handlers) => Chart> = {
    pricing: createPricing,
    endings: createEndings,
};

let teardown: (() => void) | null = null;

export function initInsights() {
    teardown?.();
    teardown = null;
    const root = document.getElementById('insights');
    if (!root) return;

    const ac = new AbortController();
    const observers: { disconnect(): void }[] = [];
    teardown = () => {
        ac.abort();
        observers.forEach((o) => o.disconnect());
    };

    const error = () => {
        if (!ac.signal.aborted) document.getElementById('ins-error')?.removeAttribute('hidden');
    };
    fetch('/insights.json', { signal: ac.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((raw) => {
            const data = parseData(raw);
            if (data) start(root, data, ac.signal, observers);
            else error();
        })
        .catch(error);
}

function start(root: HTMLElement, data: InsightsData, signal: AbortSignal, observers: { disconnect(): void }[]) {
    const state: ChartState = { data, rows: data.tools, year: snapshotYear(data) };
    const categoryTitle = (id: string) => data.categories[id] ?? id;

    const dialog = document.getElementById('ins-drawer') as HTMLDialogElement | null;
    const drawerTitle = dialog?.querySelector('#ins-drawer-title');
    const drawerCount = dialog?.querySelector('#ins-drawer-count');
    const drawerList = dialog?.querySelector('#ins-drawer-list');

    const handlers: Handlers = {
        open(sel: Selection, label: string) {
            if (!dialog || !drawerTitle || !drawerCount || !drawerList) return;
            const list = toolsFor(state.rows, sel);
            drawerTitle.textContent = label;
            drawerCount.textContent = `${fmtInt(list.length)} ${list.length === 1 ? 'tool' : 'tools'}`;
            drawerList.replaceChildren(...list.filter((r) => SLUG_RE.test(r.s)).map((r) => {
                const li = document.createElement('li');
                li.className = 'nu-u-py-xs';
                const a = document.createElement('a');
                a.className = 'nu-u-link';
                a.href = `/tools/${r.s}`;
                a.textContent = r.t;
                const meta = document.createElement('span');
                meta.className = 'nu-c-fs-small nu-u-text--secondary nu-u-ms-s';
                meta.textContent = sel.cat ? r.p : `${categoryTitle(r.c)} · ${r.p}`;
                li.append(a, meta);
                return li;
            }));
            dialog.showModal();
            playCue('open');
        },
    };

    dialog?.addEventListener('click', (e) => {
        // Backdrop click, or following a tool link.
        if (e.target === dialog || (e.target as Element).closest('a')) dialog.close();
    }, { signal });
    dialog?.querySelector('#ins-drawer-close')?.addEventListener('click', () => dialog.close(), { signal });
    dialog?.addEventListener('close', () => playCue('close'), { signal });

    const charts = new Map<HTMLElement, Chart>();
    const widths = new WeakMap<HTMLElement, number>();
    const resize = new ResizeObserver((entries) => {
        for (const entry of entries) {
            const host = entry.target as HTMLElement;
            const w = Math.round(entry.contentRect.width);
            if (widths.get(host) === w) continue;
            widths.set(host, w);
            charts.get(host)?.draw(state);
        }
    });
    const lazy = new IntersectionObserver((entries) => {
        for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const host = entry.target as HTMLElement;
            lazy.unobserve(host);
            const factory = FACTORIES[host.dataset.chart ?? ''];
            if (!factory) continue;
            const chart = factory(host, handlers);
            charts.set(host, chart);
            widths.set(host, Math.round(host.clientWidth));
            chart.draw(state);
            resize.observe(host);
        }
    }, { rootMargin: '200px' });
    observers.push(resize, lazy);

    for (const host of root.querySelectorAll<HTMLElement>('[data-chart]')) lazy.observe(host);
}
