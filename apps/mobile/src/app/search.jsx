import { SEARCH_MIN_LENGTH, queryKeys, searchLoot } from '@loot/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LootList } from '@/components/LootList';
import { StateView, TextField } from '@/components/ui';
import { useFeedLocation } from '@/lib/location';
import { colors, space } from '@/theme';

/** Live loot near the feed's location whose text or business name matches every word typed. */
export default function Search() {
  const { location, radiusKm } = useFeedLocation();
  const [text, setText] = useState('');
  // Search once typing pauses.
  const [query, setQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const searching = query.length >= SEARCH_MIN_LENGTH;

  const results = useQuery({
    queryKey: queryKeys.feed.search(
      query.toLowerCase(),
      location?.latitude ?? 0,
      location?.longitude ?? 0,
      radiusKm,
    ),
    enabled: Boolean(location) && searching,
    queryFn: () =>
      searchLoot({
        q: query,
        latitude: location.latitude,
        longitude: location.longitude,
        radiusKm,
      }),
    placeholderData: keepPreviousData,
  });

  if (!location) {
    return (
      <StateView
        empty
        title="Choose an area first"
        message="Search looks for loot near the feed's location."
        actionLabel="Choose an area"
        onAction={() => router.replace('/location')}
      />
    );
  }

  // LootList takes a paged list; search returns one page.
  const list = {
    items: searching ? (results.data?.items ?? []) : [],
    isPending: searching && results.isPending,
    isError: searching && results.isError,
    error: results.error,
    refetch: () => results.refetch(),
    loadMore: () => {},
    isFetchingNextPage: false,
    isRefetching: results.isRefetching,
  };

  return (
    <SafeAreaView edges={['bottom']} style={styles.safe}>
      <View style={styles.box}>
        <TextField
          accessibilityLabel="Search loot near you"
          placeholder="Coffee, haircut, 50% off, a shop’s name…"
          value={text}
          onChangeText={setText}
          autoFocus
          autoCorrect={false}
          returnKeyType="search"
          maxLength={80}
          hint={`Near ${location.label} · ${radiusKm} km`}
        />
      </View>
      <LootList
        list={list}
        empty={
          searching
            ? {
                title: 'No live loot matches',
                message: 'Try fewer or shorter words.',
              }
            : {
                title: 'Search live loot',
                message: 'Titles, offers, descriptions and shop names.',
              }
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  box: { paddingHorizontal: space.lg, paddingTop: space.md },
});
