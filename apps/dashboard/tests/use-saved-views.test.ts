import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSavedViews } from '@/components/tekron/staff/useSavedViews';

type Filters = { scope: string; statusFilter: string; overdueOnly: boolean };

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => store.get(key) ?? null,
    key: (index) => Array.from(store.keys())[index] ?? null,
    removeItem: (key) => {
      store.delete(key);
    },
    setItem: (key, value) => {
      store.set(key, String(value));
    },
  };
}

describe('useSavedViews', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  it('saves, deduplicates case-insensitively, removes, and isolates by scopeKey', () => {
    const { result: userA } = renderHook(() => useSavedViews<Filters>('userA.fest1', 'tasks'));
    const { result: userB } = renderHook(() => useSavedViews<Filters>('userB.fest1', 'tasks'));

    act(() => {
      userA.current.saveView('Overdue', { scope: 'all', statusFilter: '', overdueOnly: true });
    });
    expect(userA.current.views).toHaveLength(1);
    expect(userA.current.views[0].name).toBe('Overdue');
    expect(userB.current.views).toHaveLength(0);

    // Duplicate name replaces existing entry instead of duplicating.
    act(() => {
      userA.current.saveView('overdue', { scope: 'mine', statusFilter: 'OPEN', overdueOnly: true });
    });
    expect(userA.current.views).toHaveLength(1);
    expect(userA.current.views[0].filters.scope).toBe('mine');

    act(() => {
      userA.current.removeView(userA.current.views[0].id);
    });
    expect(userA.current.views).toHaveLength(0);
  });

  it('caps saved views at 8 entries', () => {
    const { result } = renderHook(() => useSavedViews<Filters>('userA.fest1', 'tasks'));
    for (let i = 0; i < 12; i += 1) {
      act(() => {
        result.current.saveView(`View ${i}`, { scope: 'all', statusFilter: '', overdueOnly: false });
      });
    }
    expect(result.current.views).toHaveLength(8);
    expect(result.current.views[0].name).toBe('View 11');
  });
});
