import { isCapacitorIos } from '../platform/runtime';
import { PlayerState } from '../types';
import { currentTime } from '../stores/motionSignals';
import { getPlaybackSongKey } from '../utils/appPlaybackGuards';
import {
  selectDisplayDuration,
  selectDisplayCoverUrl,
  selectDisplayPlayerState,
  selectDisplaySong,
  usePlaybackStore,
} from '../stores/usePlaybackStore';

type NativePlaybackPlugin = {
  updatePlaybackState: (state: Record<string, unknown>) => Promise<unknown>;
  clearPlaybackState: () => Promise<unknown>;
  addListener: (
    eventName: string,
    listener: (event: { action?: string; seconds?: number }) => void,
  ) => Promise<{ remove: () => Promise<void> }> | { remove: () => Promise<void> };
};

let installed = false;

type NativePlaybackPayload = {
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
  songKey: string;
  playing: boolean;
  position: number;
  duration: number;
  rate?: number;
};

let displayAudio: (() => HTMLAudioElement | null) | undefined;
export const bindNativeDisplayAudio = (read: () => HTMLAudioElement | null) => {
  displayAudio = read;
  return () => { if (displayAudio === read) displayAudio = undefined; };
};

const readPayload = (): NativePlaybackPayload | null => {
  const state = usePlaybackStore.getState();
  const song = selectDisplaySong(state);
  if (!song || (isCapacitorIos() && selectDisplayPlayerState(state) === PlayerState.IDLE)) return null;
  return {
    title: song.name || 'Unknown Song',
    artist: song.artists?.map((artist) => artist.name).filter(Boolean).join(' / ') || '',
    album: song.album?.name || '',
    coverUrl: (isCapacitorIos() && selectDisplayCoverUrl(state)) || song.album?.coverUrl || (song as unknown as { coverUrl?: string }).coverUrl || '',
    songKey: getPlaybackSongKey(song),
    playing: selectDisplayPlayerState(state) === PlayerState.PLAYING,
    rate: displayAudio?.()?.playbackRate ?? 1,
    position: Math.max(0, Math.round(currentTime.get() * 1000)),
    duration: Math.max(0, Math.round(selectDisplayDuration(state) * 1000)),
  };
};

/**
 * 锁屏元数据里真正会变的东西。
 *
 * store 的订阅回调对任何一次写入都会跑，而每次推送都会让原生侧重走一遍前台服务启动
 * （构建通知 + `startForeground` + 写诊断）——现场报告里 4 秒内攒了 20 次 `service-start`，
 * 就是这个订阅在没有去重的情况下被播放中的状态写入反复触发。
 *
 * 位置不在 store 里（走 motionSignals），所以这里按内容去重：只有这些字段变化才立刻重发，
 * 播放进度交给每秒的心跳带上。
 */
export const buildNativePlaybackIdentity = (payload: NativePlaybackPayload): string => JSON.stringify([
  payload.title,
  payload.artist,
  payload.album,
  payload.coverUrl,
  payload.songKey,
  payload.playing,
  payload.duration,
  payload.rate,
]);

// URLSession cannot dereference a WebView blob. Convert once per displayed cover.
let previewSource = '';
let preview = '';
let sentPreview = '';
const prepareCover = (source: string, refresh: () => void) => {
  if (previewSource !== source) {
    previewSource = source;
    preview = '';
    if (/^(blob:|data:image|\/__folia_cover\/)/.test(source)) {
      const image = new Image();
      image.onload = () => {
        if (previewSource !== source) return;
        try {
          const canvas = document.createElement('canvas');
          const scale = Math.min(1, 480 / Math.max(image.naturalWidth, image.naturalHeight));
          canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Artwork canvas unavailable');
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          preview = canvas.toDataURL('image/jpeg', 0.85);
          refresh();
        } catch (error) {
          console.warn('[FoliaNativePlayback] Artwork conversion failed', error);
        }
      };
      image.onerror = () => console.warn('[FoliaNativePlayback] Artwork unavailable');
      image.src = source;
    }
  }
  return /^https?:/i.test(source) ? source : preview;
};

let stopped = false;
let lastPushedIdentity = '';

const pushState = (plugin: NativePlaybackPlugin, options: { force?: boolean } = {}) => {
  const payload = readPayload();
  if (payload?.playing) stopped = false;
  if (!payload || stopped) {
    previewSource = preview = sentPreview = '';
    if (lastPushedIdentity === 'cleared') return;
    lastPushedIdentity = 'cleared';
    void plugin.clearPlaybackState().catch(error => {
      lastPushedIdentity = '';
      console.warn('[FoliaNativePlayback] clear failed', error);
    });
    return;
  }
  const identity = buildNativePlaybackIdentity(payload);
  if (!options.force && identity === lastPushedIdentity) return;
  lastPushedIdentity = identity;
  if (isCapacitorIos()) {
    payload.coverUrl = prepareCover(payload.coverUrl, () => pushState(plugin, { force: true }));
  }
  const reuseCover = isCapacitorIos() && !!preview && sentPreview === preview;
  sentPreview = preview;
  void plugin.updatePlaybackState({
    ...payload,
    ...(reuseCover ? { coverUrl: undefined } : {}),
  }).catch(error => {
    lastPushedIdentity = '';
    sentPreview = '';
    console.warn('[FoliaNativePlayback] update failed', error);
  });
};

export const installNativePlaybackBridge = async (
  plugin: NativePlaybackPlugin,
): Promise<void> => {
  if (installed) return;
  installed = true;

  try {
    await plugin.addListener('mediaAction', ({ action, seconds }) => {
      if (!action) return;
      // iOS 的 AVAudioSession 中断结束/回前台时，原生会发这个 action。
      // 它不属于媒体按钮，单独转成一个事件，让播放 transport 恢复 AudioContext。
      if (action === 'audio-session-resumed') {
        window.dispatchEvent(new CustomEvent('folia-native-audio-session-resumed'));
        return;
      }
      if (action === 'stop') stopped = true;
      window.dispatchEvent(new CustomEvent('folia-native-media-action', {
        detail: { action, seconds },
      }));
    });
  } catch (error) {
    console.warn('[FoliaNativePlayback] Failed to listen for media actions', error);
  }

  if (isCapacitorIos()) {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) pushState(plugin, { force: true });
    });
    document.addEventListener('seeked', event => {
      if (event.target === displayAudio?.()) pushState(plugin, { force: true });
    }, true);
  }
  usePlaybackStore.subscribe(() => pushState(plugin));
  window.setInterval(() => {
    const state = usePlaybackStore.getState();
    if (selectDisplayPlayerState(state) === PlayerState.PLAYING) {
      pushState(plugin, { force: true });
    }
  }, 1000);
  pushState(plugin);
};
