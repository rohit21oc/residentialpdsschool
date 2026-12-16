import React, { lazy, Suspense, useRef } from 'react';
import { connectionAllowsPrefetch } from './viewChunks';

/** The workspace spinner (same look as the one App.tsx shows while a page downloads). */
export const SectionSpinner: React.FC = () => (
  <div className="flex items-center justify-center py-24" role="status" aria-live="polite">
    <div className="w-8 h-8 rounded-full border-2 border-blue-200 border-t-blue-600 animate-spin" />
    <span className="sr-only">Loading…</span>
  </div>
);

type AnyComponent = React.ComponentType<any>;

export type LazyNamed<P> = React.FC<P> & { preload: () => Promise<unknown> };

/**
 * Loads a named export on demand and gives it its OWN Suspense boundary, so the first time a modal or sub-screen
 * opens, only that spot waits: the page underneath stays on screen. Props and behaviour are unchanged.
 *   fallback = null            → modals (nothing appears for the split second the code downloads)
 *   fallback = <SectionSpinner/> → full sub-screens
 * `.preload()` can be called early (hover, idle) so the code is already there when it is needed.
 */
export function lazyNamed<M extends Record<string, any>, K extends keyof M & string>(
  load: () => Promise<M>,
  name: K,
  fallback: React.ReactNode = null
): LazyNamed<React.ComponentProps<M[K] extends AnyComponent ? M[K] : never>> {
  const Inner = lazy(() => load().then((m) => ({ default: m[name] as AnyComponent })));
  const Wrapped = ((props: any) => (
    <Suspense fallback={fallback}>
      <Inner {...props} />
    </Suspense>
  )) as LazyNamed<any>;
  Wrapped.displayName = `Lazy(${name})`;
  Wrapped.preload = load;
  return Wrapped;
}

/** Downloads the given lazy components once the browser is idle (skipped on data-saver / 2G). */
export function preloadWhenIdle(...components: LazyNamed<any>[]): void {
  if (typeof window === 'undefined' || !connectionAllowsPrefetch()) return;
  const run = () => components.forEach((c) => c.preload().catch(() => undefined));
  const w = window as any;
  if (typeof w.requestIdleCallback === 'function') w.requestIdleCallback(run, { timeout: 5000 });
  else setTimeout(run, 3000);
}

/**
 * True from the first moment `open` becomes true, and stays true. Used so an always-mounted dialog's code is only
 * downloaded when someone first opens it, yet the dialog then stays mounted exactly as it did before.
 */
export function useEverOpened(open: boolean): boolean {
  const seen = useRef(false);
  if (open) seen.current = true;
  return seen.current;
}
