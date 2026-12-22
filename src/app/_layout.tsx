import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useEffect } from 'react';
import { AppState, useColorScheme } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { queryClient, queryPersister } from '@/lib/query';
import { flushReflections } from '@/lib/devotionals';
import { setupNotifications, useNotificationRouting } from '@/lib/notifications';
import { flushReadingSync } from '@/lib/reading-sync';
import { AuthProvider, useAuth } from '@/providers/auth-provider';

SplashScreen.preventAutoHideAsync();
import { useTheme } from '@/hooks/use-theme';

function RootNavigator() {
  const { session, profile, loading } = useAuth();

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync();
  }, [loading]);

  // Push queued reading progress on launch and whenever the app returns to the foreground.
  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) return;
    const sync = () => {
      flushReadingSync(userId);
      flushReflections(userId, () => queryClient.invalidateQueries({ queryKey: ['reflections'] }));
    };
    sync();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && sync());
    return () => sub.remove();
  }, [userId]);

  const signedIn = !!session;
  const theme = useTheme();
  const hasChapter = !!profile?.chapter_id;
  const ready = !loading && signedIn && hasChapter;

  // Ask for notification permission once the member is fully set up, and route taps.
  useEffect(() => {
    if (ready) setupNotifications();
  }, [ready]);
  useNotificationRouting(ready);

  if (loading) return null;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        // Header blends into the page, so content scrolling under it doesn't look cut off.
        headerStyle: { backgroundColor: theme.background },
        headerShadowVisible: false,
        headerTintColor: theme.accent,
        headerTitleStyle: { color: theme.text, fontWeight: '700' },
        contentStyle: { backgroundColor: theme.background },
      }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !hasChapter}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && hasChapter}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="book/[id]" options={{ headerShown: true, title: '' }} />
        <Stack.Screen name="read/[id]" options={{ animation: 'fade' }} />
        <Stack.Screen name="devotionals" options={{ headerShown: true, title: 'Past devotionals' }} />
        <Stack.Screen name="devotional/[id]" options={{ headerShown: true, title: '' }} />
        <Stack.Screen name="admin/devotionals" options={{ headerShown: true }} />
        <Stack.Screen name="admin/devotional-edit" options={{ headerShown: true, presentation: 'modal' }} />
        <Stack.Screen name="admin/reports" options={{ headerShown: true, title: 'Reports' }} />
        <Stack.Screen name="settings" options={{ headerShown: true, title: 'Notifications' }} />
        <Stack.Screen name="events" options={{ headerShown: true, title: 'Events' }} />
        <Stack.Screen name="event/[id]" options={{ headerShown: true, title: '' }} />
        <Stack.Screen name="admin/event-edit" options={{ headerShown: true, presentation: 'modal' }} />
        <Stack.Screen name="room/[id]" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="admin/books" options={{ headerShown: true, title: 'Manage books' }} />
        <Stack.Screen name="admin/book-edit" options={{ headerShown: true, presentation: 'modal' }} />
        <Stack.Screen name="admin/resource-edit" options={{ headerShown: true, presentation: 'modal' }} />
        <Stack.Screen name="progress" options={{ headerShown: true, title: '' }} />
        <Stack.Screen name="delete-account" options={{ headerShown: true, title: 'Delete account' }} />
        <Stack.Screen name="admin/chapters" options={{ headerShown: true, title: 'Chapters' }} />
        <Stack.Screen name="admin/chapter-edit" options={{ headerShown: true, presentation: 'modal' }} />
        <Stack.Screen name="admin/members" options={{ headerShown: true, title: 'Members' }} />
        <Stack.Screen name="board/[id]" options={{ headerShown: true, title: '' }} />
        <Stack.Screen name="thread/[id]" options={{ headerShown: true, title: '' }} />
        <Stack.Screen name="thread-new" options={{ headerShown: true, title: 'New thread', presentation: 'modal' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const colorScheme = useColorScheme();
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <PersistQueryClientProvider client={queryClient} persistOptions={{ persister: queryPersister }}>
        <AuthProvider>
          <AnimatedSplashOverlay />
          <RootNavigator />
        </AuthProvider>
      </PersistQueryClientProvider>
    </ThemeProvider>
  );
}
