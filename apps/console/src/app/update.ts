import { useSyncExternalStore } from 'react';

/**
 * The update flow (ADR 0061). A new service worker installs beside the running one and waits. This module
 * notices it, and takes it over only when the person asks (`applyUpdate`) and nothing holds it back: the
 * till holds it while a sale is open, so a reload never loses a cart. Then the page reloads once the new
 * worker is in charge. Nothing here reloads on its own.
 */
export interface UpdateState {
  /** A new version is installed and waiting. */
  ready: boolean;
  /** Something open on this page (a sale) must end first. */
  held: boolean;
}

/** How often a page that is never reloaded (a till open all day) asks for a new version. */
const CHECK_EVERY_MS = 60 * 60 * 1000;

let waiting: ServiceWorker | null = null;
let holds = 0;
let applying = false;
let state: UpdateState = { ready: false, held: false };
const listeners = new Set<() => void>();

function emit() {
  state = { ready: waiting !== null, held: holds > 0 };
  listeners.forEach((listener) => listener());
}

/** Watches one registration for a version that waits. Called once, by `boot()`. */
export function watchForUpdates(
  registration: ServiceWorkerRegistration,
  container: ServiceWorkerContainer = navigator.serviceWorker,
  reload: () => void = () => window.location.reload(),
): void {
  // With no worker in charge yet this is the first install, not an update.
  const seen = (worker: ServiceWorker | null) => {
    if (worker !== null && container.controller !== null) {
      waiting = worker;
      emit();
    }
  };
  seen(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const installing = registration.installing;
    installing?.addEventListener('statechange', () => {
      if (installing.state === 'installed') seen(installing);
    });
  });
  container.addEventListener('controllerchange', () => {
    if (applying) reload();
  });
  setInterval(() => void registration.update().catch(() => undefined), CHECK_EVERY_MS);
}

/** Holds the update back until the returned function is called. */
export function holdUpdate(): () => void {
  holds += 1;
  emit();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds -= 1;
    emit();
  };
}

/** Lets the waiting version take over, then reloads. Does nothing while held or with nothing waiting. */
export function applyUpdate(): void {
  if (waiting === null || holds > 0) return;
  applying = true;
  waiting.postMessage({ type: 'SKIP_WAITING' });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function useUpdate(): UpdateState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}

/** For tests: forget everything. */
export function resetUpdates(): void {
  waiting = null;
  holds = 0;
  applying = false;
  emit();
}
