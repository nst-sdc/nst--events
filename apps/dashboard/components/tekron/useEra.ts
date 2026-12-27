'use client';

import { useSyncExternalStore } from 'react';

export const eras = [
  { id: 'arabian-nights', name: 'Arabian Nights', year: '0850' },
  { id: 'retro', name: 'Retro Theme', year: '1989' },
  { id: 'future-era', name: 'The Future Era', year: '2199' },
] as const;

const key = 'tekron:era';
// Hydrate with the same era as the server. React then reads the saved browser preference.
const serverSnapshot = () => 0;
let memory = 0;
function snapshot() {
  try {
    const id = localStorage.getItem(key);
    return id === null
      ? memory
      : Math.max(
          0,
          eras.findIndex((era) => era.id === id),
        );
  } catch {
    return memory;
  }
}
function subscribe(update: () => void) {
  window.addEventListener(key, update);
  window.addEventListener('storage', update);
  return () => {
    window.removeEventListener(key, update);
    window.removeEventListener('storage', update);
  };
}
function select(index: number) {
  if (!eras[index]) return;
  memory = index;
  try {
    localStorage.setItem(key, eras[index].id);
  } catch {
    /* Private browsing can disable storage. */
  }
  window.dispatchEvent(new Event(key));
}
export function useEra() {
  return [useSyncExternalStore(subscribe, snapshot, serverSnapshot), select] as const;
}
