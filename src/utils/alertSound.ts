/**
 * Mobile-Safari-safe Web Audio alert engine + iOS PWA & browser Notification helpers.
 * Unlocks a shared AudioContext on the user's first tap/click so real-time Firestore
 * onSnapshot alerts can reliably play an urgent chime on iPhone/iPad Safari & Chrome.
 */

export type DeviceNotificationStatus =
  | 'granted'
  | 'denied'
  | 'default'
  | 'ios_needs_install'
  | 'unsupported';

let sharedAudioCtx: AudioContext | null = null;
let audioUnlocked = false;
let listenersAttached = false;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext ||
    null
  );
}

function getOrCreateAudioContext(): AudioContext | null {
  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/**
 * Must be called inside a user gesture (tap/click/keydown) to unlock iOS Safari Web Audio.
 * Plays a 1-sample silent buffer and resumes the shared AudioContext.
 */
export function unlockAudioContext(): boolean {
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    // Play a 1-sample silent buffer — required by iOS Safari to permanently unlock playback
    const silentBuffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = silentBuffer;
    source.connect(ctx.destination);
    source.start(0);

    audioUnlocked = true;
    return true;
  } catch {
    return false;
  }
}

export function isAudioUnlocked(): boolean {
  return Boolean(
    audioUnlocked || (sharedAudioCtx && sharedAudioCtx.state === 'running')
  );
}

/**
 * Attaches passive capture listeners once so the user's very first tap, click, or key press
 * unlocks mobile Safari Web Audio automatically.
 */
export function initAudioUnlockListeners(): void {
  if (typeof window === 'undefined' || listenersAttached) return;
  listenersAttached = true;

  const events: Array<keyof WindowEventMap> = [
    'touchstart',
    'touchend',
    'pointerdown',
    'click',
    'keydown',
  ];

  const handleFirstGesture = () => {
    const unlocked = unlockAudioContext();
    if (unlocked && sharedAudioCtx?.state === 'running') {
      events.forEach((evt) => {
        window.removeEventListener(evt, handleFirstGesture, true);
      });
    }
  };

  events.forEach((evt) => {
    window.addEventListener(evt, handleFirstGesture, {
      capture: true,
      passive: true,
    });
  });
}

// Auto-register listeners as soon as the module loads in a browser context
if (typeof window !== 'undefined') {
  initAudioUnlockListeners();
}

/**
 * Plays a clear, unmistakable alert chime using the unlocked shared AudioContext.
 * - 'emergency': urgent double-pulse ascending hospital/HSE siren chime (for Medical Cases & critical alerts)
 * - 'standard': clean ascending two-note notification chime
 */
export function playMedicalAlertChime(
  mode: 'emergency' | 'standard' = 'emergency'
): boolean {
  try {
    if (typeof window === 'undefined') return false;
    const ctx = getOrCreateAudioContext();
    if (!ctx) return false;

    const scheduleNotes = () => {
      const now = ctx.currentTime + 0.01;
      const playTone = (
        freq: number,
        startOffset: number,
        duration: number,
        peakGain: number,
        wave: OscillatorType = 'triangle'
      ) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now + startOffset);

        gain.gain.setValueAtTime(0.0001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(
          peakGain,
          now + startOffset + 0.02
        );
        gain.gain.exponentialRampToValueAtTime(
          0.0001,
          now + startOffset + duration
        );

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + duration + 0.02);
      };

      if (mode === 'emergency') {
        // Urgent 2-cycle ascending triad (A5 -> D6 -> F#6, repeated cleanly)
        playTone(880, 0, 0.16, 0.22, 'triangle');
        playTone(1174.66, 0.14, 0.16, 0.24, 'triangle');
        playTone(1479.98, 0.28, 0.24, 0.22, 'sine');

        playTone(880, 0.62, 0.16, 0.22, 'triangle');
        playTone(1174.66, 0.76, 0.16, 0.24, 'triangle');
        playTone(1479.98, 0.9, 0.3, 0.24, 'sine');
      } else {
        // Clean ascending two-note chime (C6 -> E6)
        playTone(1046.5, 0, 0.18, 0.16, 'sine');
        playTone(1318.5, 0.14, 0.26, 0.18, 'sine');
      }
    };

    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          audioUnlocked = true;
          scheduleNotes();
        })
        .catch(() => {});
    } else {
      audioUnlocked = true;
      scheduleNotes();
    }

    // Gentle tactile alert on Android / mobile devices that support vibration
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      navigator.vibrate(
        mode === 'emergency' ? [220, 90, 220, 90, 260] : [140, 70, 140]
      );
    }

    return true;
  } catch {
    return false;
  }
}

export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isClassicIOS = /iPad|iPhone|iPod/i.test(ua);
  const isIPadOS =
    navigator.platform === 'MacIntel' &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1;
  return isClassicIOS || isIPadOS;
}

export function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  const matchStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const navStandalone =
    (navigator as unknown as { standalone?: boolean }).standalone === true;
  return Boolean(matchStandalone || navStandalone);
}

/**
 * Inspects browser & iOS PWA notification availability accurately:
 * On iPhone/iPad Safari, Web Notifications require the app to be installed to the Home Screen first.
 */
export function getDeviceNotificationStatus(): DeviceNotificationStatus {
  if (typeof window === 'undefined') return 'unsupported';
  if (isIOSDevice() && !isStandalonePWA()) {
    return 'ios_needs_install';
  }
  if (typeof Notification === 'undefined') {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  return 'default';
}

/**
 * Unlocks mobile audio and prompts the user for OS/PWA notification permission.
 */
export async function requestDeviceNotificationPermission(): Promise<DeviceNotificationStatus> {
  unlockAudioContext();
  const current = getDeviceNotificationStatus();
  if (current === 'ios_needs_install' || current === 'unsupported') {
    return current;
  }
  try {
    await Notification.requestPermission();
  } catch {
    // Ignore permission request errors on restricted contexts
  }
  return getDeviceNotificationStatus();
}

/**
 * Dispatches a native OS / PWA notification when permission is granted.
 * Prefers ServiceWorkerRegistration.showNotification (required on iOS PWA & Android Chrome),
 * falling back to window.Notification where supported.
 */
export async function showDeviceNotification(
  title: string,
  body: string,
  tag?: string
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  const options: NotificationOptions = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    dir: 'rtl',
    lang: 'ar',
    tag: tag || `pullman-hse-${Date.now()}`,
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200)),
      ]);
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // Fall through to direct Notification constructor
  }

  try {
    const notif = new Notification(title, options);
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore
      }
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}
