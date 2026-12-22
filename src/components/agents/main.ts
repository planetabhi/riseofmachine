export function initAgents(): void {
    const root = document.getElementById('agents');
    if (!root || root.dataset.bound === '1') return;
    root.dataset.bound = '1';

    const status = document.getElementById('ag-status');

    // Copy buttons
    root.querySelectorAll<HTMLButtonElement>('[data-copy-target]').forEach((btn) => {
        let timer = 0;
        btn.addEventListener('click', async () => {
            const targetId = btn.dataset.copyTarget;
            const code = targetId ? document.getElementById(targetId)?.textContent : null;
            if (!code) return;
            try {
                await navigator.clipboard.writeText(code);
                btn.classList.add('is-copied');
                if (status) status.textContent = `${btn.getAttribute('aria-label') || 'Snippet'} copied.`;
                window.clearTimeout(timer);
                timer = window.setTimeout(() => {
                    btn.classList.remove('is-copied');
                }, 1600);
            } catch {
                if (status) status.textContent = 'Copy failed.';
            }
        });
    });

    // Client config tabs (progressive enhancement: without JS both panels are visible)
    const tablist = root.querySelector<HTMLElement>('[role="tablist"]');
    if (!tablist) return;
    const tabs = Array.from(tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    if (tabs.length === 0) return;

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

    activate(tabs[0]!, false);

    tabs.forEach((tab, idx) => {
        tab.addEventListener('click', () => activate(tab, false));
        tab.addEventListener('keydown', (e) => {
            let nextIdx = -1;
            if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
            else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
            else if (e.key === 'Home') nextIdx = 0;
            else if (e.key === 'End') nextIdx = tabs.length - 1;
            if (nextIdx >= 0) {
                e.preventDefault();
                activate(tabs[nextIdx]!, true);
            }
        });
    });
}
