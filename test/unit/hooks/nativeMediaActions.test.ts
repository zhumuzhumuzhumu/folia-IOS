import { afterEach, expect, it, vi } from 'vitest';
import { useNativeMediaActions } from '@/hooks/useNativeMediaActions';
import { isCapacitorAndroid, isCapacitorIos, isCapacitorMobile } from '@/platform/runtime';

// test/unit/hooks/nativeMediaActions.test.ts
vi.mock('react', () => ({ useEffect: (run: () => void) => run() }));
afterEach(() => { vi.unstubAllGlobals(); });

it('keeps iOS mobile without enabling ColorOS', () => {
    vi.stubGlobal('window', { Capacitor: { getPlatform: () => 'ios', isNativePlatform: () => true } });
    expect(isCapacitorMobile()).toBe(true);
    expect(isCapacitorIos()).toBe(true);
    expect(isCapacitorAndroid()).toBe(false);
});

it('preserves seek seconds, rejects invalid positions and pauses on stop', () => {
    const target = new EventTarget();
    vi.stubGlobal('window', target);
    const actions = { play: vi.fn(), pause: vi.fn(), next: vi.fn(), previous: vi.fn(), toggle: vi.fn(), seek: vi.fn() };
    useNativeMediaActions(actions);
    const send = (action: string, seconds?: number) =>
        target.dispatchEvent(new CustomEvent('folia-native-media-action', { detail: { action, seconds } }));
    for (const seconds of [NaN, Infinity, -1, undefined, 0, 12.75]) send('seek', seconds);
    expect(actions.seek.mock.calls).toEqual([[0], [12.75]]);
    send('stop');
    expect(actions.pause).toHaveBeenCalledOnce();
    expect(actions.play).not.toHaveBeenCalled();
    for (const key of ['play', 'toggle', 'next', 'previous'] as const) {
        send(key);
        expect(actions[key]).toHaveBeenCalledOnce();
    }
});
