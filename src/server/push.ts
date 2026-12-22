// Notifications push (Web Push, clés VAPID). Les clés viennent de l'environnement
// ou sont générées une fois et gardées avec les données.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import webpush from 'web-push';
import type { PushSub, Store } from './db';

export interface PushMessage {
  title: string;
  body: string;
  url: string;
  tag: string;
  /** Remplace la notification affichée sans refaire sonner. */
  quiet?: boolean;
}

/** Services de push connus : on n'envoie jamais ailleurs (pas de requête vers une adresse arbitraire). */
const PUSH_HOSTS = [/\.googleapis\.com$/, /\.push\.apple\.com$/, /\.mozilla\.com$/, /\.mozaws\.net$/, /\.notify\.windows\.com$/];

export function endpointAllowed(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && PUSH_HOSTS.some((r) => r.test(u.hostname));
  } catch {
    return false;
  }
}

export class Push {
  readonly publicKey: string;
  private subject: string | null;

  constructor(
    dataDir: string,
    private store: Store,
  ) {
    let keys: { publicKey: string; privateKey: string };
    if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
      keys = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
    } else {
      const file = path.join(dataDir, '.vapid.json');
      if (existsSync(file)) keys = JSON.parse(readFileSync(file, 'utf8'));
      else {
        keys = webpush.generateVAPIDKeys();
        writeFileSync(file, JSON.stringify(keys), { mode: 0o600 });
      }
    }
    this.publicKey = keys.publicKey;
    this.privateKey = keys.privateKey;
    this.subject = process.env.VAPID_SUBJECT ?? null;
  }

  private privateKey: string;

  /** Sans VAPID_SUBJECT, on prend l'adresse publique du site (vue à l'abonnement). */
  learnOrigin(origin: string | undefined) {
    if (this.subject || !origin) return;
    try {
      const u = new URL(origin);
      if (u.protocol === 'https:') this.subject = u.origin;
    } catch {
      /* ignoré */
    }
  }

  /** `ttl` : secondes pendant lesquelles le message garde un sens si le téléphone est éteint. */
  async send(roomId: string, seat: number, msg: PushMessage, ttl = 12 * 3600) {
    const subs = this.store.pushSubs(roomId, seat);
    if (!subs.length) return;
    const payload = JSON.stringify(msg);
    await Promise.all(subs.map((sub) => this.sendOne(roomId, sub, payload, Math.max(30, Math.min(12 * 3600, Math.round(ttl))))));
  }

  private async sendOne(roomId: string, sub: PushSub, payload: string, ttl: number) {
    try {
      await webpush.sendNotification(sub, payload, {
        TTL: ttl,
        urgency: 'high',
        topic: roomId.replace(/[^A-Za-z0-9]/g, '').slice(0, 32),
        vapidDetails: { subject: this.subject ?? 'mailto:tanca@localhost', publicKey: this.publicKey, privateKey: this.privateKey },
      });
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      // Abonnement expiré ou révoqué : on l'oublie.
      if (status === 404 || status === 410) this.store.removePush(sub.endpoint);
      else console.warn(`[tanca] push refusé (${status ?? '?'})`, (e as Error).message);
    }
  }
}
