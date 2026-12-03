import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyUpdate, holdUpdate, resetUpdates, watchForUpdates } from './update';

/** A registration and a container as the browser would hand them over, driven by the test. */
function browser({ controlled = true }: { controlled?: boolean } = {}) {
  const registration = new EventTarget() as EventTarget & {
    waiting: ServiceWorker | null;
    installing: ServiceWorker | null;
    update: () => Promise<void>;
  };
  registration.waiting = null;
  registration.installing = null;
  registration.update = () => Promise.resolve();
  const container = new EventTarget() as EventTarget & { controller: object | null };
  container.controller = controlled ? {} : null;
  const posted: unknown[] = [];
  const worker = Object.assign(new EventTarget(), {
    state: 'installing',
    postMessage: (message: unknown) => void posted.push(message),
  });
  const reload = vi.fn();
  watchForUpdates(
    registration as unknown as ServiceWorkerRegistration,
    container as unknown as ServiceWorkerContainer,
    reload,
  );
  /** A new version arrives and finishes installing. */
  const arrive = () => {
    registration.installing = worker as unknown as ServiceWorker;
    registration.dispatchEvent(new Event('updatefound'));
    worker.state = 'installed';
    worker.dispatchEvent(new Event('statechange'));
  };
  const takeOver = () => container.dispatchEvent(new Event('controllerchange'));
  return { arrive, takeOver, posted, reload };
}

afterEach(() => resetUpdates());

describe('the update flow (ADR 0061)', () => {
  it('waits for the person: nothing is sent and nothing reloads until they ask', () => {
    const b = browser();
    b.arrive();
    b.takeOver();
    expect(b.posted).toEqual([]);
    expect(b.reload).not.toHaveBeenCalled();
    applyUpdate();
    expect(b.posted).toEqual([{ type: 'SKIP_WAITING' }]);
    b.takeOver();
    expect(b.reload).toHaveBeenCalledOnce();
  });

  it('does not offer an update while a sale holds it, and does once the sale ends', () => {
    const b = browser();
    b.arrive();
    const release = holdUpdate();
    applyUpdate();
    expect(b.posted).toEqual([]);
    release();
    release();
    applyUpdate();
    expect(b.posted).toEqual([{ type: 'SKIP_WAITING' }]);
  });

  it('treats the first install as no update at all', () => {
    const b = browser({ controlled: false });
    b.arrive();
    applyUpdate();
    expect(b.posted).toEqual([]);
  });
});
