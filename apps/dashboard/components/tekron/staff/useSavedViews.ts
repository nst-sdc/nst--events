'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';

export interface SavedView<T> {
  id: string;
  name: string;
  filters: T;
}

const MAX_SAVED_VIEWS = 8;
const EMPTY_VIEWS: SavedView<never>[] = [];
const listeners = new Set<() => void>();

function storageKey(scopeKey: string, pageKey: string): string {
  return `tekron.staff.views.v1.${scopeKey}.${pageKey}`;
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  const onStorage = (event: StorageEvent) => {
    if (event.key?.startsWith('tekron.staff.views.v1.')) callback();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }
  return () => {
    listeners.delete(callback);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

function emitChange(): void {
  for (const listener of listeners) listener();
}

function readRaw(key: string | null): string | null {
  if (!key || typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function useSavedViews<T extends Record<string, string | boolean>>(
  scopeKey: string | undefined,
  pageKey: string,
) {
  const key = scopeKey ? storageKey(scopeKey, pageKey) : null;
  const raw = useSyncExternalStore(
    subscribe,
    () => readRaw(key),
    () => null,
  );

  const views = useMemo<SavedView<T>[]>(() => {
    if (!raw) return EMPTY_VIEWS as SavedView<T>[];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? (parsed
            .filter(
              (item) =>
                item &&
                typeof item.id === 'string' &&
                typeof item.name === 'string' &&
                item.filters &&
                typeof item.filters === 'object' &&
                !Array.isArray(item.filters) &&
                Object.values(item.filters).every(
                  (v) => typeof v === 'boolean' || typeof v === 'string',
                ),
            )
            .slice(0, MAX_SAVED_VIEWS) as SavedView<T>[])
        : (EMPTY_VIEWS as SavedView<T>[]);
    } catch {
      return EMPTY_VIEWS as SavedView<T>[];
    }
  }, [raw]);

  const persist = useCallback(
    (next: SavedView<T>[]) => {
      if (!key || typeof window === 'undefined') return false;
      try {
        window.localStorage.setItem(key, JSON.stringify(next));
        emitChange();
        return true;
      } catch {
        return false;
      }
    },
    [key],
  );

  const saveView = useCallback(
    (name: string, filters: T) => {
      const clean = name.trim().slice(0, 40);
      if (!clean) return;
      const entry: SavedView<T> = {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: clean,
        filters,
      };
      const deduped = views.filter((v) => v.name.toLowerCase() !== clean.toLowerCase());
      return persist([entry, ...deduped].slice(0, MAX_SAVED_VIEWS));
    },
    [views, persist],
  );

  const removeView = useCallback(
    (id: string) => {
      return persist(views.filter((v) => v.id !== id));
    },
    [views, persist],
  );

  return { views, saveView, removeView };
}
