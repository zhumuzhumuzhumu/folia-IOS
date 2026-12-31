// src/platform/runtime.ts
// Lightweight runtime checks shared by platform-only features.

export const isCapacitorMobile = (): boolean => {
    if (typeof window === 'undefined') return false;
    const capacitor = (window as unknown as {
        Capacitor?: { getPlatform?: () => string; isNativePlatform?: () => boolean };
    }).Capacitor;
    const platform = capacitor?.getPlatform?.();
    return platform === 'ios' || platform === 'android' || capacitor?.isNativePlatform?.() === true;
};

const platform = () => typeof window === 'undefined' ? undefined :
    (window as Window & { Capacitor?: { getPlatform?: () => string } }).Capacitor?.getPlatform?.();

export const isCapacitorAndroid = () => platform() === 'android';
export const isCapacitorIos = () => platform() === 'ios';
