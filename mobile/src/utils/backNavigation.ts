/** Decides what the Android hardware back button should do. Pure so it can be tested. */
export type BackAction = 'close-drawer' | 'go-dashboard' | 'exit-app';

export function resolveBackAction(opts: {
  isAuthenticated: boolean;
  isDrawerOpen: boolean;
  currentScreenId: string;
}): BackAction {
  if (!opts.isAuthenticated) return 'exit-app';
  if (opts.isDrawerOpen) return 'close-drawer';
  if (opts.currentScreenId !== 'dashboard') return 'go-dashboard';
  return 'exit-app';
}
