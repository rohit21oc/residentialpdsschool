import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, View } from 'react-native';

/**
 * How many pixels of the given container the on-screen keyboard covers.
 *
 * Android (Expo SDK 54) draws edge-to-edge, so the window does not shrink for the keyboard and
 * KeyboardAvoidingView is not reliable across devices. This measures the container against the
 * keyboard's top edge instead: if the system already resized the window the overlap is 0 and
 * nothing is added; if the keyboard sits on top, the overlap is returned so the screen can pad itself.
 *
 * Usage: put `ref` and `onLayout` on a flex:1 container and give it `paddingBottom: inset`.
 */
export function useKeyboardInset() {
  const ref = useRef<View>(null);
  const [inset, setInset] = useState(0);
  const [shown, setShown] = useState(false);
  const kb = useRef<{ top: number; height: number } | null>(null);

  const measure = useCallback(() => {
    const k = kb.current;
    if (!k) return setInset(0);
    ref.current?.measureInWindow((_x, y, _w, h) => {
      if (typeof y !== 'number' || typeof h !== 'number') return;
      setInset(Math.max(0, Math.round(y + h - k.top)));
    });
  }, []);

  useEffect(() => {
    const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const a = Keyboard.addListener(showEv, (e) => {
      kb.current = { top: e.endCoordinates.screenY, height: e.endCoordinates.height };
      setShown(true);
      measure();
    });
    const b = Keyboard.addListener(hideEv, () => {
      kb.current = null;
      setShown(false);
      setInset(0);
    });
    return () => {
      a.remove();
      b.remove();
    };
  }, [measure]);

  return { ref, inset, keyboardShown: shown };
}
