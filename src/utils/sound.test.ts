import { describe, it, expect, beforeEach, vi } from 'vitest';

const engine = {
    bind: vi.fn(),
    play: vi.fn(),
    setEnabled: vi.fn(),
    setTheme: vi.fn(),
    setVolume: vi.fn(),
    plastic: {},
    unlock: vi.fn(() => Promise.resolve(true)),
};
vi.mock('./sound-engine', () => engine);

// Preference and engine are module state, so each test needs a fresh copy.
const fresh = () => {
    vi.resetModules();
    return import('./sound');
};

describe('sound', () => {
    beforeEach(() => {
        localStorage.clear();
        vi.restoreAllMocks();
        vi.clearAllMocks();
    });

    it('is on by default', async () => {
        const { isSoundOn } = await fresh();
        expect(isSoundOn()).toBe(true);
    });

    it('persists muting', async () => {
        const first = await fresh();
        await first.setSoundOn(false);
        expect(localStorage.getItem(first.SOUND_KEY)).toBe('off');

        const next = await fresh();
        expect(next.isSoundOn()).toBe(false);
    });

    it('plays once loaded and stays silent when muted', async () => {
        const { setSoundOn, playCue } = await fresh();
        await setSoundOn(true);
        engine.play.mockClear();

        playCue('open');
        expect(engine.play).toHaveBeenCalledWith('open', { emphasis: 'subtle' });

        await setSoundOn(false);
        engine.play.mockClear();
        playCue('open');
        expect(engine.play).not.toHaveBeenCalled();
    });

    it('does not throw when storage is blocked', async () => {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        const { isSoundOn, setSoundOn } = await fresh();
        expect(isSoundOn()).toBe(true);
        await setSoundOn(false);
        expect(isSoundOn()).toBe(false);
    });
});
