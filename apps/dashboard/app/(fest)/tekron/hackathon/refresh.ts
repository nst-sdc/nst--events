import { API_BASE_URL } from '@/lib/api';

// Only call public routes here. Keep team details and writes on tekronFetch.
export function publicRead(path: string, signal: AbortSignal) {
  return fetch(API_BASE_URL + path, {
    credentials: 'omit',
    headers: { 'X-App-Version': '1.0.0', 'X-Client-Platform': 'web' },
    signal,
    cache: 'no-store',
  });
}

// Keep deadlines responsive without making every open tab hit the API at once.
export function watchSchedule(refresh: () => void, nextChange?: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  function schedule() {
    clearTimeout(timer);
    if (document.hidden) return;
    const remaining = (nextChange ?? 0) - Date.now();
    const regular = 55000 + Math.random() * 10000;
    const delay =
      remaining > 0 ? Math.min(regular, remaining + 500 + Math.random() * 3000) : regular;
    timer = setTimeout(wake, delay);
  }
  function wake() {
    if (!document.hidden) refresh();
    schedule();
  }
  schedule();
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', wake);
    window.removeEventListener('online', wake);
  };
}
