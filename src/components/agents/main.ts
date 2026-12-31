import { playCue } from '../../utils/sound';

export function initAgents(): void {
    const root = document.querySelector<HTMLElement>('.ag');
    if (!root || root.dataset.bound === '1') return;
    root.dataset.bound = '1';

    const status = document.getElementById('ag-status');

    // Copy buttons
    root.querySelectorAll<HTMLButtonElement>('[data-copy-target]').forEach((btn) => {
        let timer = 0;
        btn.addEventListener('click', async () => {
            const targetId = btn.dataset.copyTarget;
            const code = btn.dataset.copyText ?? (targetId ? document.getElementById(targetId)?.textContent : null);
            if (!code) return;
            try {
                await navigator.clipboard.writeText(code);
                btn.classList.add('is-copied');
                playCue('success');
                if (status) status.textContent = `${btn.getAttribute('aria-label') || 'Snippet'} copied.`;
                window.clearTimeout(timer);
                timer = window.setTimeout(() => {
                    btn.classList.remove('is-copied');
                }, 1600);
            } catch {
                playCue('error');
                if (status) status.textContent = 'Copy failed.';
            }
        });
    });

    // Copy a fetched URL (the Markdown twin). ClipboardItem with a promise keeps Safari's user-gesture check happy.
    root.querySelectorAll<HTMLButtonElement>('[data-copy-url]').forEach((btn) => {
        let timer = 0;
        btn.addEventListener('click', async () => {
            const url = btn.dataset.copyUrl;
            if (!url) return;
            const text = fetch(url).then((r) => {
                if (!r.ok) throw new Error(String(r.status));
                return r.text();
            });
            try {
                if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
                    const blob = text.then((t) => new Blob([t], { type: 'text/plain' }));
                    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
                } else {
                    await navigator.clipboard.writeText(await text);
                }
                if (status) status.textContent = 'Page copied as Markdown.';
                btn.classList.add('is-copied');
                playCue('success');
                window.clearTimeout(timer);
                timer = window.setTimeout(() => btn.classList.remove('is-copied'), 1600);
            } catch {
                playCue('error');
                if (status) status.textContent = 'Copy failed.';
            }
        });
    });

    // Tabs (progressive enhancement: without JS every panel is visible)
    root.querySelectorAll<HTMLElement>('[role="tablist"]').forEach(initTablist);

    initScrollSpy(root);
}

function readStored(key: string): string | null {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

function writeStored(key: string, value: string): void {
    try {
        localStorage.setItem(key, value);
    } catch {
        // Storage can be blocked; the choice just won't persist.
    }
}

function initTablist(tablist: HTMLElement): void {
    const tabs = Array.from(tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    if (tabs.length === 0) return;
    const persistKey = tablist.dataset.persist;
    const hashKey = tablist.dataset.hashKey;

    const activate = (next: HTMLButtonElement, focusTab: boolean) => {
        tabs.forEach((tab) => {
            const selected = tab === next;
            tab.setAttribute('aria-selected', selected ? 'true' : 'false');
            tab.tabIndex = selected ? 0 : -1;
            const panelId = tab.getAttribute('aria-controls');
            const panel = panelId ? document.getElementById(panelId) : null;
            if (panel) panel.hidden = !selected;
        });
        if (focusTab) next.focus();
    };

    const byId = (id: string | null | undefined) => (id ? tabs.find((t) => t.dataset.tabId === id) : undefined);
    const hashMatch = hashKey ? new RegExp(`^#${hashKey}=([\\w-]+)$`).exec(location.hash) : null;
    const fromHash = byId(hashMatch?.[1]);
    const initial = fromHash ?? byId(persistKey ? readStored(persistKey) : null) ?? tabs[0]!;
    activate(initial, false);
    if (fromHash) tablist.closest('section')?.scrollIntoView();

    const select = (tab: HTMLButtonElement, focusTab: boolean) => {
        activate(tab, focusTab);
        if (persistKey && tab.dataset.tabId) writeStored(persistKey, tab.dataset.tabId);
    };

    tabs.forEach((tab, idx) => {
        tab.addEventListener('click', () => {
            playCue('select');
            select(tab, false);
        });
        tab.addEventListener('keydown', (e) => {
            let nextIdx = -1;
            if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
            else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
            else if (e.key === 'Home') nextIdx = 0;
            else if (e.key === 'End') nextIdx = tabs.length - 1;
            if (nextIdx >= 0) {
                e.preventDefault();
                playCue('select');
                select(tabs[nextIdx]!, true);
            }
        });
    });
}

function initScrollSpy(root: HTMLElement): void {
    if (!('IntersectionObserver' in window)) return;
    const links = new Map<string, HTMLAnchorElement>();
    root.querySelectorAll<HTMLAnchorElement>('[data-spy]').forEach((a) => links.set(a.dataset.spy!, a));
    const sections = Array.from(links.keys())
        .map((id) => document.getElementById(id))
        .filter((el): el is HTMLElement => el !== null);
    if (sections.length === 0) return;

    const visible = new Set<string>();
    const observer = new IntersectionObserver(
        (entries) => {
            for (const entry of entries) {
                if (entry.isIntersecting) visible.add(entry.target.id);
                else visible.delete(entry.target.id);
            }
            const current = sections.find((s) => visible.has(s.id));
            links.forEach((a, id) => {
                if (current && id === current.id) a.setAttribute('aria-current', 'location');
                else a.removeAttribute('aria-current');
            });
        },
        { rootMargin: '0px 0px -60% 0px' },
    );
    sections.forEach((s) => observer.observe(s));
    document.addEventListener('astro:before-swap', () => observer.disconnect(), { once: true });
}
