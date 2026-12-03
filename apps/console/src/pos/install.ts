import { useSyncExternalStore } from 'react';

/**
 * "Install this till" (the owner, 2026-12-03, on F13 part one). A manager installs the till once, when
 * setting it up, so the till's setup screen offers one button that opens the browser's own install prompt.
 * Nothing in the back office: Chrome offers its own install there.
 *
 * Chrome fires `beforeinstallprompt` once, early, usually before the setup screen (loaded on demand) has
 * mounted, so the till document listens from its first line (`pos/main.tsx`) and keeps the event here. A
 * kept event can prompt once; after the person answers, the browser decides whether to offer it again.
 */

/** Chrome's event; not in the DOM's types. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallState =
  /** The browser offers to install: the button can open its prompt. */
  | 'available'
  /** The till runs installed, or was installed just now. */
  | 'installed'
  /** This browser has offered nothing (Safari, Firefox, or a prompt already answered). */
  | 'unavailable';

let kept: InstallPromptEvent | null = null;
let installed = false;
let state: InstallState = 'unavailable';
const listeners = new Set<() => void>();

function emit() {
  state = installed ? 'installed' : kept !== null ? 'available' : 'unavailable';
  listeners.forEach((listener) => listener());
}

/** Listens for the browser's offer and for the install itself. Called once, by the till document. */
export function listenForInstall(target: Window = window): void {
  installed = target.matchMedia?.('(display-mode: standalone)').matches ?? false;
  target.addEventListener('beforeinstallprompt', (event) => {
    // Keep the browser's own offer for the button, rather than its banner over the till.
    event.preventDefault();
    kept = event as InstallPromptEvent;
    emit();
  });
  target.addEventListener('appinstalled', () => {
    installed = true;
    kept = null;
    emit();
  });
  emit();
}

/**
 * Opens the browser's install prompt. Answers whether the person installed it; the prompt is spent either
 * way, so the button goes until the browser offers again.
 */
export async function install(): Promise<boolean> {
  const event = kept;
  if (event === null) return false;
  kept = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome === 'accepted') installed = true;
  emit();
  return outcome === 'accepted';
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function useInstall(): InstallState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}

/** For tests: forget everything. */
export function resetInstall(): void {
  kept = null;
  installed = false;
  emit();
}
