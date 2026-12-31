import type { CueName } from '@anaarsonist/ruido';

export const SOUND_KEY = 'rom_sound';
const GESTURES = ['pointerdown', 'keydown', 'touchend'] as const;

type Engine = typeof import('./sound-engine');

let engine: Engine | null = null;
let loading: Promise<Engine | null> | null = null;
let on: boolean | undefined;
let initialized = false;

/** Sound is on unless the visitor muted it. */
export function isSoundOn(): boolean {
    if (on === undefined) {
        try {
            on = localStorage.getItem(SOUND_KEY) !== 'off';
        } catch {
            on = true;
        }
    }
    return on;
}

function load(): Promise<Engine | null> {
    loading ??= import('./sound-engine')
        .then((mod) => {
            mod.setTheme(mod.plastic);
            mod.setVolume(0.5);
            mod.setEnabled(isSoundOn());
            mod.bind();
            engine = mod;
            return mod;
        })
        .catch(() => {
            loading = null;
            return null;
        });
    return loading;
}

// Cues from `data-ruido` get the same emphasis from <body> in Layout.
export function playCue(cue: CueName): void {
    if (isSoundOn()) engine?.play(cue, { emphasis: 'subtle' });
}

export async function setSoundOn(next: boolean): Promise<void> {
    on = next;
    try {
        localStorage.setItem(SOUND_KEY, next ? 'on' : 'off');
    } catch {
        // Storage can be blocked; the choice just won't persist.
    }
    if (!next) {
        engine?.setEnabled(false);
        return;
    }
    const mod = await load();
    if (!mod || !isSoundOn()) return;
    mod.setEnabled(true);
    void mod.unlock();
    mod.play('toggle', { emphasis: 'subtle' });
}

function syncToggle(): void {
    document.getElementById('sound-toggle')?.setAttribute('aria-pressed', String(isSoundOn()));
}

function syncFromStorage(e: StorageEvent): void {
    // A null key means another tab cleared storage.
    if (e.key !== null && e.key !== SOUND_KEY) return;
    on = undefined;
    const next = isSoundOn();
    syncToggle();
    engine?.setEnabled(next);
    if (next) void load();
}

// Browsers keep audio blocked until a gesture; unlocking early lets cues after an await play.
function wake(): void {
    if (!engine || !isSoundOn()) return;
    void engine.unlock().then((running) => {
        if (running) GESTURES.forEach((type) => window.removeEventListener(type, wake, true));
    });
}

export function initSound(): void {
    if (initialized) return;
    initialized = true;

    GESTURES.forEach((type) => window.addEventListener(type, wake, { capture: true, passive: true }));
    document.addEventListener('click', (e) => {
        if (!(e.target as Element).closest('#sound-toggle')) return;
        void setSoundOn(!isSoundOn());
        syncToggle();
    });
    document.addEventListener('astro:after-swap', syncToggle);
    window.addEventListener('storage', syncFromStorage);
    syncToggle();
    if (isSoundOn()) void load();
}
