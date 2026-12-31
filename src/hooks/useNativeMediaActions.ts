import { useEffect } from 'react';

type NativeMediaActions = {
  play: () => void | Promise<void>;
  pause: () => void | Promise<void>;
  toggle: () => void | Promise<void>;
  next: () => void | Promise<void>;
  seek: (seconds: number) => void;
  previous: () => void | Promise<void>;
};

export const useNativeMediaActions = (actions: NativeMediaActions) => {
  useEffect(() => {
    const listener = (event: Event) => {
      const { action, seconds } = (event as CustomEvent<{ action?: string; seconds?: number }>).detail ?? {};
      if (action === 'seek' && typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0) {
        actions.seek(seconds);
        return;
      }
      if (action === 'play') void actions.play();
      else if (action === 'pause' || action === 'stop') void actions.pause();
      else if (action === 'toggle') void actions.toggle();
      else if (action === 'next') void actions.next();
      else if (action === 'previous') void actions.previous();
    };
    window.addEventListener('folia-native-media-action', listener);
    return () => window.removeEventListener('folia-native-media-action', listener);
  }, [actions.seek, actions.next, actions.pause, actions.play, actions.previous, actions.toggle]);
};
