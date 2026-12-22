export type PlatformMode = 'ios-standalone' | 'ios-safari' | 'ios-other-browser' | 'android' | 'desktop';

export interface PlatformInfo {
  mode: PlatformMode;
  desktopOs: 'Windows' | 'macOS' | 'Linux' | 'Desktop';
  isStandalone: boolean;
}

export function detectPlatform(): PlatformInfo {
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const maxTouch = navigator.maxTouchPoints || 0;

  // Localhost-only developer preview flag (?preview=ios, persisted in sessionStorage across OAuth redirects)
  const isLocal =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  const params = new URLSearchParams(window.location.search);
  if (isLocal) {
    if (params.get('preview') === 'ios') {
      sessionStorage.setItem('loom_preview_ios', '1');
    } else if (params.get('preview') === 'off') {
      sessionStorage.removeItem('loom_preview_ios');
    }
    if (sessionStorage.getItem('loom_preview_ios') === '1') {
      return { mode: 'ios-standalone', desktopOs: 'Desktop', isStandalone: true };
    }
  }

  const isStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches;

  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (platform === 'MacIntel' && maxTouch > 1) ||
    (/Macintosh/i.test(ua) && maxTouch > 1);

  if (isIOS) {
    if (isStandalone) {
      return { mode: 'ios-standalone', desktopOs: 'Desktop', isStandalone: true };
    }
    // Detect non-Safari browsers on iOS (Chrome CriOS, Firefox FxiOS, Edge EdgiOS, Opera OPiOS)
    const isOtherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);
    return {
      mode: isOtherIosBrowser ? 'ios-other-browser' : 'ios-safari',
      desktopOs: 'Desktop',
      isStandalone: false,
    };
  }

  if (/Android/i.test(ua)) {
    if (isStandalone) {
      return { mode: 'ios-standalone', desktopOs: 'Desktop', isStandalone: true };
    }
    return { mode: 'android', desktopOs: 'Desktop', isStandalone: false };
  }

  let desktopOs: PlatformInfo['desktopOs'] = 'Desktop';
  if (/Win/i.test(ua) || /Win/i.test(platform)) desktopOs = 'Windows';
  else if (/Mac/i.test(ua) || /Mac/i.test(platform)) desktopOs = 'macOS';
  else if (/Linux/i.test(ua) || /X11/i.test(ua)) desktopOs = 'Linux';

  return { mode: 'desktop', desktopOs, isStandalone };
}

export const DESKTOP_RELEASES_URL = 'https://github.com/loommusic/desktop/releases/latest';
export const ANDROID_RELEASES_URL = 'https://github.com/loommusic/android/releases/latest';
