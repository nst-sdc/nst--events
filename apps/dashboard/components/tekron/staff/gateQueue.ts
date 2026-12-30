'use client';

import { useSyncExternalStore } from 'react';
import type { Workspace } from './workspace';

type Queue = { gate: string; tickets: string[] };
const empty: Queue = { gate: '', tickets: [] };
// Never put raw ticket tokens into persistent storage, the URL or a query cache.
// A document-scoped store survives App Router back/forward and provider remounts.
const queues = new Map<string, Queue>();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function warn(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true;
}
function publish() {
  if (queues.size) window.addEventListener('beforeunload', warn);
  else window.removeEventListener('beforeunload', warn);
  listeners.forEach((listener) => listener());
}
function scope(access: Workspace, event: string) {
  return JSON.stringify([access.userId, access.id, event]);
}
export function pruneGateQueues(access: Workspace | null) {
  const allowed = new Set(access?.events.filter((e) => e.scan).map((e) => scope(access, e.id)));
  let changed = false;
  for (const key of queues.keys())
    if (!allowed.has(key)) {
      queues.delete(key);
      changed = true;
    }
  if (changed) publish();
}
export function useGateQueue(access: Workspace, event: string) {
  const key = scope(access, event);
  const current = useSyncExternalStore(
    subscribe,
    () => queues.get(key) ?? empty,
    () => empty,
  );
  function update(gate: string, change: (tickets: string[]) => string[]) {
    const previous = queues.get(key);
    const tickets = change(previous?.tickets ?? []);
    if (tickets.length) queues.set(key, { gate: previous?.gate ?? gate, tickets });
    else queues.delete(key);
    publish();
  }
  return { current, update };
}
