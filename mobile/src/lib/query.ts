import { QueryClient, focusManager, onlineManager } from '@tanstack/react-query';
import * as Network from 'expo-network';
import { AppState, Platform } from 'react-native';
import { isNetworkError } from './errors';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 10 * 60_000,
      retry: (count, err) => count < 2 && isNetworkError(err),
      refetchOnWindowFocus: true,
    },
    mutations: { retry: false },
  },
});

if (Platform.OS !== 'web') {
  // Refetch when the app comes back to the foreground.
  AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
  // Pause queries while offline and resume when the connection returns.
  onlineManager.setEventListener((setOnline) => {
    const sub = Network.addNetworkStateListener((s) => setOnline(Boolean(s.isConnected) && s.isInternetReachable !== false));
    return () => sub.remove();
  });
}

export const keys = {
  categories: ['categories'] as const,
  feed: (params: object) => ['feed', params] as const,
  report: (id: string) => ['report', id] as const,
  interactions: (id: string, userId: string) => ['interactions', id, userId] as const,
  owner: (id: string) => ['owner', id] as const,
  comments: (id: string) => ['comments', id] as const,
  notifications: ['notifications'] as const,
  unread: ['unread'] as const,
  myReports: (status: string) => ['my-reports', status] as const,
  list: (kind: string) => ['list', kind] as const,
  profile: (id: string) => ['profile', id] as const,
  stats: ['stats'] as const,
  map: (params: object) => ['map', params] as const,
};
