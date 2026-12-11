const STORAGE_KEY = 'lexipdf-ornaments-seen';
const MAX_SEEN = 64;

function readSeen(): string[] {
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (saved === null) return [];
  const ids: unknown = JSON.parse(saved);
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) {
    throw new TypeError('Invalid ornament memory');
  }
  return ids;
}

export function hasSeen(id: string): boolean {
  try {
    return readSeen().includes(id);
  } catch {
    return true;
  }
}

export function markSeen(id: string): void {
  try {
    const ids = readSeen();
    if (ids.includes(id)) return;
    ids.push(id);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids.slice(-MAX_SEEN)));
  } catch {
    // Playback already defaults to the still frame when storage is unavailable.
  }
}
