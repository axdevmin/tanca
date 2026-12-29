/** Vue de chaque partie, gardée par l'appareil avec l'état qu'elle montre : l’accueil affiche l'île telle qu'elle est maintenant. */
const KEY = 'tanca.vue.';
const KEEP = 24;

interface Shot {
  at: number;
  url: string;
  /** `updatedAt` du salon au moment de la vue. */
  state?: number;
}

const read = (room: string): Shot | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY + room) ?? 'null') as Shot | null;
  } catch {
    return null;
  }
};

export const boardShot = (room: string): string | null => read(room)?.url ?? null;
export const shotState = (room: string): number => read(room)?.state ?? 0;

export function keepShot(room: string, url: string, state: number) {
  try {
    localStorage.setItem(KEY + room, JSON.stringify({ at: Date.now(), url, state } satisfies Shot));
    const all = Object.keys(localStorage)
      .filter((k) => k.startsWith(KEY))
      .map((k) => [k, (JSON.parse(localStorage.getItem(k)!) as Shot).at] as const)
      .sort((a, b) => b[1] - a[1]);
    for (const [k] of all.slice(KEEP)) localStorage.removeItem(k);
  } catch {
    // Stockage plein ou refusé : l’accueil garde l'île générique.
  }
}

/** La grande vue de la fenêtre d'accueil : une seule partie à la fois l'occupe, on garde les dernières. */
export type Shape = 'tall' | 'wide';
interface Vista extends Shot {
  shape: Shape;
}
const WINDOW = 'tanca.fenetre.';
const WINDOWS = 3;
/** Aussi en mémoire : une grande image peut ne pas tenir dans le stockage. */
const vistas = new Map<string, Vista>();

const vistaOf = (room: string, shape: Shape): Vista | null => {
  let v = vistas.get(room);
  if (!v) {
    try {
      v = (JSON.parse(localStorage.getItem(WINDOW + room) ?? 'null') as Vista | null) ?? undefined;
    } catch {
      return null;
    }
    if (v) vistas.set(room, v);
  }
  return v?.shape === shape ? v : null;
};
export const vistaShot = (room: string, shape: Shape): string | null => vistaOf(room, shape)?.url ?? null;
export const vistaState = (room: string, shape: Shape): number => vistaOf(room, shape)?.state ?? 0;

export function keepVista(room: string, shape: Shape, url: string, state: number) {
  const v: Vista = { at: Date.now(), url, state, shape };
  vistas.set(room, v);
  for (const [k] of [...vistas].sort((a, b) => b[1].at - a[1].at).slice(WINDOWS)) vistas.delete(k);
  try {
    // La place d'abord : une image de plus pourrait ne pas tenir à côté des anciennes.
    const old = Object.keys(localStorage)
      .filter((k) => k.startsWith(WINDOW) && k !== WINDOW + room)
      .map((k) => [k, (JSON.parse(localStorage.getItem(k)!) as Vista).at] as const)
      .sort((a, b) => b[1] - a[1]);
    for (const [k] of old.slice(WINDOWS - 1)) localStorage.removeItem(k);
    localStorage.setItem(WINDOW + room, JSON.stringify(v));
  } catch {
    // Stockage plein : la vue reste en mémoire jusqu'à la fermeture de la page.
    localStorage.removeItem(WINDOW + room);
  }
}
