import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button, ErrorState } from '@hakorem/ui';
import { PlainErrorState } from './PlainErrorState';

const COPY = { copy: 'Copy the full reference', copied: 'Copied', failed: 'Could not copy.' };

describe('the error boundary without ErrorState and Button (F13)', () => {
  it('draws exactly what ErrorState draws, with a reference', () => {
    const plain = renderToStaticMarkup(
      <PlainErrorState
        title="Something went wrong"
        description="This page stopped working. Try again."
        reference="01JD9ZK8Q4M3T2R1X0WVU9S8R7"
        referenceLabel="Reference"
        referenceCopy={COPY}
        retry="Try again"
        onRetry={() => undefined}
      />,
    );
    const designed = renderToStaticMarkup(
      <ErrorState
        title="Something went wrong"
        description="This page stopped working. Try again."
        reference="01JD9ZK8Q4M3T2R1X0WVU9S8R7"
        referenceLabel="Reference"
        referenceCopy={COPY}
        action={<Button onClick={() => undefined}>Try again</Button>}
      />,
    );
    expect(plain).toBe(designed);
  });

  it('draws exactly what ErrorState draws, without one', () => {
    const plain = renderToStaticMarkup(
      <PlainErrorState
        title="Something went wrong"
        description="This page stopped working. Try again."
        referenceLabel="Reference"
        referenceCopy={COPY}
        retry="Try again"
        onRetry={() => undefined}
      />,
    );
    const designed = renderToStaticMarkup(
      <ErrorState
        title="Something went wrong"
        description="This page stopped working. Try again."
        action={<Button onClick={() => undefined}>Try again</Button>}
      />,
    );
    expect(plain).toBe(designed);
  });
});
