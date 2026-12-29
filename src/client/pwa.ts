// Application installable et notifications push.

import { useEffect, useState } from 'react';
import { api, navigate, roomHeaders } from './api';

// ───── Service worker ─────

let registration: Promise<ServiceWorkerRegistration | null> = Promise.resolve(null);

export function setupPwa() {
  if (!('serviceWorker' in navigator)) return;
  registration = navigator.serviceWorker.register('/sw.js').catch((e) => {
    console.warn('service worker', e);
    return null;
  });
  // Clic sur une notification alors que l'app est déjà ouverte : on va à la partie.
  navigator.serviceWorker.addEventListener('message', (e) => {
    const d = e.data as { type?: string; url?: string };
    if (d?.type === 'open' && d.url) navigate(new URL(d.url).pathname);
  });
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    emit();
  });
}

// ───── Installation ─────

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** iPhone / iPad dans Safari : pas d'invite, il faut passer par le menu Partager. */
export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const DISMISS = 'tanca.installDismissed';

export function useInstall() {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    listeners.add(f);
    return () => void listeners.delete(f);
  }, []);
  const dismissed = Number(localStorage.getItem(DISMISS) ?? 0) > Date.now() - 14 * 24 * 3600_000;
  const mode: 'prompt' | 'ios' | null = isStandalone() || dismissed ? null : deferred ? 'prompt' : isIos() ? 'ios' : null;
  return {
    mode,
    async install() {
      if (!deferred) return;
      await deferred.prompt();
      await deferred.userChoice.catch(() => null);
      deferred = null;
      emit();
    },
    dismiss() {
      localStorage.setItem(DISMISS, String(Date.now()));
      emit();
    },
  };
}

// ───── Notifications push ─────

/** Sur iPhone, le push n'existe que dans l'app installée sur l'écran d'accueil. */
export function pushSupport(): 'ok' | 'install' | 'no' {
  const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (ok) return 'ok';
  if (isIos() && !isStandalone()) return 'install';
  return 'no';
}

function keyBytes(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function subscription(create: boolean): Promise<PushSubscription | null> {
  const reg = await registration;
  if (!reg) return null;
  await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  if (existing || !create) return existing;
  const { key } = await api<{ key: string }>('GET', '/api/push/key');
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
}

/** Choix de cet appareil, partie par partie : `false` = coupées, et ouvrir la partie ne les rallume pas. */
const PUSH = 'tanca.push';
function choices(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(PUSH) ?? '{}');
  } catch {
    return {};
  }
}
function choose(roomId: string, on: boolean) {
  localStorage.setItem(PUSH, JSON.stringify({ ...choices(), [roomId]: on }));
  emit();
}

const granted = () => 'Notification' in window && Notification.permission === 'granted';
/** Le joueur a déjà choisi, dans un sens ou dans l'autre. */
export const pushSettled = (roomId: string) => choices()[roomId] !== undefined || ('Notification' in window && Notification.permission === 'denied');
export const pushOn = (roomId: string) => pushSupport() === 'ok' && granted() && choices()[roomId] === true;

/** Abonne cet appareil à ce salon. */
async function subscribe(roomId: string): Promise<boolean> {
  try {
    const sub = await subscription(true);
    if (!sub) return false;
    await api('POST', `/api/rooms/${roomId}/push`, sub.toJSON(), roomHeaders(roomId));
    choose(roomId, true);
    return true;
  } catch (e) {
    console.warn('push', e);
    return false;
  }
}

/** Une partie rejouée garde le choix de la précédente : coupées, elles le restent. */
export function followPush(from: string, to: string) {
  if (choices()[from] === false && choices()[to] === undefined) choose(to, false);
}

/** Si l'autorisation est déjà donnée, (ré)enregistre l'abonnement pour ce salon, sans rien demander. */
export async function syncPush(roomId: string): Promise<boolean> {
  if (pushSupport() !== 'ok' || !granted() || choices()[roomId] === false) return false;
  return subscribe(roomId);
}

/** Les parties que cet appareil n'a pas encore réglées suivent l'autorisation déjà donnée. */
export async function syncNewPush(roomIds: string[]) {
  for (const id of roomIds) if (choices()[id] === undefined) await syncPush(id);
}

/** Allume ou coupe les notifications d'une partie (à appeler sur un clic). Rend ce qu'il faut dire au joueur. */
export async function togglePush(room: { id: string; name: string }): Promise<string> {
  if (pushSupport() === 'install') return 'Pour les notifications sur iPhone, ajoute Tanca à l’écran d’accueil (Partager, puis « Sur l’écran d’accueil ») et ouvre-la depuis là.';
  if (pushOn(room.id)) {
    try {
      const sub = await subscription(false);
      if (sub) await api('DELETE', `/api/rooms/${room.id}/push`, { endpoint: sub.endpoint }, roomHeaders(room.id));
      choose(room.id, false);
      return `Notifications coupées pour « ${room.name} » sur cet appareil.`;
    } catch {
      return 'Impossible de couper les notifications pour le moment. Réessaie.';
    }
  }
  if ((await Notification.requestPermission()) !== 'granted') return 'Notifications refusées. Tu peux les autoriser dans les réglages du navigateur.';
  return (await subscribe(room.id)) ? `Notifications activées : dans « ${room.name} », on te préviendra pour ton tour, une offre d’échange ou un délai qui se termine.` : 'Impossible d’activer les notifications pour le moment. Réessaie.';
}

/** Se redessine quand un réglage de notification change. */
export function usePushChoices() {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    listeners.add(f);
    return () => void listeners.delete(f);
  }, []);
}

/** Notification locale (onglet ouvert mais caché), via le service worker si possible. */
export async function localNotify(title: string, body: string, roomId: string) {
  const reg = await registration;
  const opts = { body, tag: `tanca-${roomId}`, icon: '/icon-192.png', badge: '/badge-96.png', data: { url: `/r/${roomId}` } };
  if (reg) return reg.showNotification(title, opts);
  new Notification(title, opts);
}
