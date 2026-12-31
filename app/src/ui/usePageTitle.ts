import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Platform } from 'react-native';

const APP = 'Bujhyo?';

/**
 * On the web, names the page after the screen in front, for tabs, the history and screen
 * readers. Does nothing while `title` is undefined, and nothing on Android and iOS.
 */
export function usePageTitle(title: string | undefined) {
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'web' || title === undefined) return;
      const own = `${title} - ${APP}`;
      document.title = own;
      return () => {
        // The next screen may have set its own already.
        if (document.title === own) document.title = APP;
      };
    }, [title]),
  );
}
