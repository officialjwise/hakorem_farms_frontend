import { afterEach, describe, expect, it, vi } from 'vitest';
import { install, listenForInstall, resetInstall, useInstall } from './install';
import { act, renderHook } from '@testing-library/react';

/** A window as the browser hands it over, driven by the test. */
function browser({ standalone = false }: { standalone?: boolean } = {}) {
  const target = new EventTarget() as EventTarget & {
    matchMedia: (query: string) => MediaQueryList;
  };
  target.matchMedia = (query) =>
    ({ matches: standalone && query.includes('standalone') }) as MediaQueryList;
  listenForInstall(target as unknown as Window);
  /** The browser offers to install, and the person will answer `outcome`. */
  const offer = (outcome: 'accepted' | 'dismissed') => {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: vi.fn(() => Promise.resolve()),
      userChoice: Promise.resolve({ outcome }),
    });
    target.dispatchEvent(event);
    return event;
  };
  return { target, offer };
}

afterEach(() => resetInstall());

describe('installing the till', () => {
  it('offers nothing until the browser does', () => {
    browser();
    const { result } = renderHook(() => useInstall());
    expect(result.current).toBe('unavailable');
  });

  it("keeps the browser's offer for the button instead of its banner", () => {
    const b = browser();
    const { result } = renderHook(() => useInstall());
    let event: ReturnType<typeof b.offer> | undefined;
    act(() => {
      event = b.offer('accepted');
    });
    expect(event?.defaultPrevented).toBe(true);
    expect(result.current).toBe('available');
  });

  it("opens the browser's prompt once, and says installed when the person accepts", async () => {
    const b = browser();
    const { result } = renderHook(() => useInstall());
    const event = b.offer('accepted');
    let answer: boolean | undefined;
    await act(async () => {
      answer = await install();
    });
    expect(event.prompt).toHaveBeenCalledOnce();
    expect(answer).toBe(true);
    expect(result.current).toBe('installed');
  });

  it('spends the prompt when the person declines, so the button goes', async () => {
    const b = browser();
    const { result } = renderHook(() => useInstall());
    b.offer('dismissed');
    await act(async () => {
      expect(await install()).toBe(false);
    });
    expect(result.current).toBe('unavailable');
    await act(async () => {
      expect(await install()).toBe(false);
    });
  });

  it('knows a till opened from its installed icon', () => {
    browser({ standalone: true });
    const { result } = renderHook(() => useInstall());
    expect(result.current).toBe('installed');
  });

  it('says installed when the browser reports the install', () => {
    const b = browser();
    const { result } = renderHook(() => useInstall());
    act(() => {
      b.offer('accepted');
      b.target.dispatchEvent(new Event('appinstalled'));
    });
    expect(result.current).toBe('installed');
  });
});
