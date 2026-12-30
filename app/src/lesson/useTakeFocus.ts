import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Platform, type Text } from 'react-native';

/** Props for a title that takes focus: the web page can focus it from code, not by Tab. */
export const focusable = Platform.OS === 'web' ? { tabIndex: -1 as const } : null;

/**
 * A ref for a title that takes the focus when `take` is or becomes true: for when what had the
 * focus has left the screen. The title then announces itself.
 */
export function useTakeFocus(take: boolean) {
  const title = useRef<React.ComponentRef<typeof Text>>(null);
  useEffect(() => {
    const node = title.current;
    if (!take || node === null) return;
    // react-native-web has no AccessibilityInfo focus: focus the element itself.
    if (Platform.OS === 'web') (node as unknown as { focus: () => void }).focus();
    else AccessibilityInfo.sendAccessibilityEvent(node, 'focus');
  }, [take]);
  return title;
}
