import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import {
  getProfileUsageSnapshot,
  getUsageVersion,
  loadProfileUsage,
  prefetchProfilesUsage,
  profileUsageKey,
  subscribeUsage,
} from '@/lib/usageCache';

export function useProfileUsage(profile, { enabled = true } = {}) {
  const key = profileUsageKey(profile);
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const storeVersion = useSyncExternalStore(subscribeUsage, getUsageVersion, getUsageVersion);

  const entry = useMemo(() => {
    void storeVersion;
    return key ? getProfileUsageSnapshot(profileRef.current) : getProfileUsageSnapshot(null);
  }, [key, storeVersion]);

  useEffect(() => {
    if (!enabled || !key) return;
    loadProfileUsage(profileRef.current);
  }, [enabled, key]);

  const refresh = useCallback((options = {}) => {
    if (!key) return Promise.resolve(null);
    return loadProfileUsage(profileRef.current, { force: true, ...options });
  }, [key]);

  return {
    status: entry.status,
    usage: entry.data,
    generationQuota: entry.generationQuota ?? null,
    error: entry.error,
    loading: entry.status === 'loading' || (enabled && !!key && entry.status === 'idle'),
    refreshing: entry.status === 'loading' && entry.data !== null,
    refresh,
  };
}

export function useAccountsUsage(profiles, { enabled = false } = {}) {
  const profilesRef = useRef(profiles);
  profilesRef.current = profiles;
  const storeVersion = useSyncExternalStore(subscribeUsage, getUsageVersion, getUsageVersion);
  const profileKeys = (profiles || []).map(profileUsageKey).join('\n');

  useEffect(() => {
    if (!enabled || !profileKeys) return;
    prefetchProfilesUsage(profilesRef.current);
  }, [enabled, profileKeys]);

  const byId = useMemo(() => {
    void storeVersion;
    void profileKeys;
    const map = {};
    for (const profile of profilesRef.current || []) {
      map[profile.id] = getProfileUsageSnapshot(profile);
    }
    return map;
  }, [profileKeys, storeVersion]);

  const anyLoading = useMemo(
    () => Object.values(byId).some((entry) => entry.status === 'loading'),
    [byId],
  );

  const refreshAll = useCallback(() => {
    if (!profileKeys) return Promise.resolve();
    return prefetchProfilesUsage(profilesRef.current, { force: true });
  }, [profileKeys]);

  return { byId, anyLoading, refreshAll };
}
