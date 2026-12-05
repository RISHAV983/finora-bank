import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useFetch } from './useFetch';

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('useFetch', () => {
  it('reports loading, then the data', async () => {
    const fetcher = vi.fn().mockResolvedValue([1, 2]);
    const { result } = renderHook(() => useFetch(fetcher, []));
    expect(result.current).toMatchObject({ loading: true, loaded: false, data: [] });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current).toMatchObject({ loading: false, error: '', data: [1, 2] });
  });

  it('does not loop when the fallback is an inline literal', async () => {
    const fetcher = vi.fn().mockResolvedValue([]);
    const { result } = renderHook(() => useFetch(fetcher, []));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('exposes the error message and recovers on retry', async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(['ok']);
    const { result } = renderHook(() => useFetch(fetcher, []));
    await waitFor(() => expect(result.current.error).toBe('boom'));
    expect(result.current).toMatchObject({ loading: false, loaded: false });
    await act(async () => result.current.retry());
    expect(result.current).toMatchObject({ data: ['ok'], error: '', loaded: true });
  });

  it('keeps the data on screen when a later refresh fails', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(['first']).mockRejectedValue(new Error('later'));
    const { result } = renderHook(() => useFetch(fetcher, []));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await act(async () => result.current.retry());
    expect(result.current).toMatchObject({ data: ['first'], error: 'later', loaded: true });
  });

  it('ignores a slow response that arrives after a newer request', async () => {
    const slow = deferred();
    const fetcher = vi.fn().mockReturnValueOnce(slow.promise).mockResolvedValue(['new']);
    const { result } = renderHook(() => useFetch(fetcher, []));
    await act(async () => result.current.retry());
    expect(result.current.data).toEqual(['new']);
    await act(async () => slow.resolve(['stale']));
    expect(result.current.data).toEqual(['new']);
  });

  it('ignores a response that arrives after unmount', async () => {
    const pending = deferred();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { unmount } = renderHook(() => useFetch(() => pending.promise, []));
    unmount();
    await act(async () => pending.resolve(['late']));
    expect(spy).not.toHaveBeenCalled();
  });

  it('does not fetch while disabled and clears data when disabled again', async () => {
    const fetcher = vi.fn().mockResolvedValue(['mine']);
    const { result, rerender } = renderHook(({ on }) => useFetch(fetcher, [], { enabled: on }), {
      initialProps: { on: false },
    });
    expect(fetcher).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ loading: false, loaded: false });
    rerender({ on: true });
    await waitFor(() => expect(result.current.data).toEqual(['mine']));
    rerender({ on: false });
    await waitFor(() => expect(result.current).toMatchObject({ data: [], loaded: false }));
  });

  it('clears and reloads when the reset key changes (a different user signed in)', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(['user-1']).mockResolvedValue(['user-2']);
    const { result, rerender } = renderHook(({ key }) => useFetch(fetcher, [], { resetKey: key }), {
      initialProps: { key: 1 },
    });
    await waitFor(() => expect(result.current.data).toEqual(['user-1']));
    rerender({ key: 2 });
    expect(result.current.data).toEqual([]);
    await waitFor(() => expect(result.current.data).toEqual(['user-2']));
  });

  it('setData supports a value and an updater', async () => {
    const { result } = renderHook(() => useFetch(() => Promise.resolve([1]), []));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    act(() => result.current.setData((items) => [...items, 2]));
    expect(result.current.data).toEqual([1, 2]);
    act(() => result.current.setData([9]));
    expect(result.current.data).toEqual([9]);
  });
});
