/**
 * Safe Print Utility for Sandboxed Iframe and Full-Page contexts.
 * Prevents: "Ignored call to 'print()'. The document is sandboxed, and the 'allow-modals' keyword is not set."
 */

export function isSandboxedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.self !== window.top) {
      return true;
    }
  } catch {
    // Cross-origin iframe
    return true;
  }
  return false;
}

export interface SafePrintOptions {
  fallbackAction?: () => void;
  documentTitle?: string;
}

/**
 * Safely executes or delegates printing without triggering iframe sandbox modal blocks.
 */
export function safePrint(options?: SafePrintOptions | (() => void)): boolean {
  if (typeof window === 'undefined') return false;

  const fallback = typeof options === 'function' ? options : options?.fallbackAction;

  if (isSandboxedIframe()) {
    console.info('[PrintUtils] Document is sandboxed inside an iframe; window.print() suppressed to avoid sandbox policy warning.');
    if (fallback) {
      fallback();
    }
    return false;
  }

  try {
    window.print();
    return true;
  } catch (err) {
    console.warn('[PrintUtils] window.print() failed:', err);
    if (fallback) {
      fallback();
    }
    return false;
  }
}
