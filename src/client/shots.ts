/** Dernière vue de chaque partie, prise par l'appareil : le hall montre ta vraie île. */
const KEY = 'tanca.vue.';
const KEEP = 8;

export const boardShot = (room: string): string | null => {
  try {
    return (JSON.parse(localStorage.getItem(KEY + room) ?? 'null') as { url: string } | null)?.url ?? null;
  } catch {
    return null;
  }
};

export function keepShot(room: string, url: string) {
  try {
    localStorage.setItem(KEY + room, JSON.stringify({ at: Date.now(), url }));
    const all = Object.keys(localStorage)
      .filter((k) => k.startsWith(KEY))
      .map((k) => [k, (JSON.parse(localStorage.getItem(k)!) as { at: number }).at] as const)
      .sort((a, b) => b[1] - a[1]);
    for (const [k] of all.slice(KEEP)) localStorage.removeItem(k);
  } catch {
    // Stockage plein ou refusé : le hall garde l'île générique.
  }
}
