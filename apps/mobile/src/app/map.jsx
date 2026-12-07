import {
  DEFAULT_MAP_STYLE_URL,
  formatDistance,
  getNearbyFeed,
  queryKeys,
} from '@loot/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Countdown } from '@/components/Countdown';
import { StateView } from '@/components/ui';
import { errorMessage } from '@/lib/errors';
import { useFeedLocation } from '@/lib/location';
import { colors, font, radius, space } from '@/theme';

// MapLibre is native code: Expo Go doesn't have it, and importing it there throws. A development or
// EAS build does. Without it this screen says so instead of crashing.
let MapLibre = null;
try {
  MapLibre = require('@maplibre/maplibre-react-native');
} catch {
  // Expo Go
}

const STYLE_URL =
  process.env.EXPO_PUBLIC_MAP_STYLE_URL || DEFAULT_MAP_STYLE_URL;
/** The Nearby feed's largest page: the map shows the best of what's around, not everything. */
const PINS = 30;

/** Nearby loot as pins on a map (OpenFreeMap tiles, no key); a pin shows the loot below the map. */
export default function LootMap() {
  const { location, radiusKm } = useFeedLocation();
  const [selectedId, setSelectedId] = useState(null);
  const feed = useQuery({
    queryKey: [
      ...queryKeys.feed.nearby(
        location?.latitude ?? 0,
        location?.longitude ?? 0,
        radiusKm,
        null,
      ),
      'map',
    ],
    enabled: Boolean(location),
    queryFn: () =>
      getNearbyFeed({
        latitude: location.latitude,
        longitude: location.longitude,
        radiusKm,
        limit: PINS,
      }),
  });

  if (!location) {
    return (
      <StateView
        empty
        title="Choose an area first"
        message="The map shows loot near the feed's location."
        actionLabel="Choose an area"
        onAction={() => router.replace('/location')}
      />
    );
  }
  if (!MapLibre) {
    return (
      <StateView
        empty
        title="The map needs the Loot app build"
        message="Expo Go doesn't include the map. Use a development build (npx expo run:android) or an EAS build."
      />
    );
  }
  if (feed.isError) {
    return (
      <StateView
        error
        message={errorMessage(feed.error)}
        onAction={() => feed.refetch()}
      />
    );
  }

  const items = feed.data?.items ?? [];
  const selected = items.find((item) => item.id === selectedId);
  const { Map, Camera, Marker } = MapLibre;
  return (
    <View style={styles.flex}>
      <Map
        style={styles.flex}
        mapStyle={STYLE_URL}
        logo={false}
        compass={false}
        onPress={() => setSelectedId(null)}
      >
        <Camera
          initialViewState={{
            center: [location.longitude, location.latitude],
            zoom: 13,
          }}
        />
        {items.map((item) => (
          <Marker
            key={item.id}
            id={item.id}
            lngLat={[item.longitude, item.latitude]}
            anchor="bottom"
            onPress={() => setSelectedId(item.id)}
          >
            <View
              accessible
              accessibilityRole="button"
              accessibilityLabel={`${item.title}, ${item.businessName}`}
              style={[styles.pin, item.id === selectedId && styles.pinSelected]}
            >
              <Text style={styles.pinText} numberOfLines={1}>
                {item.offerText || item.title}
              </Text>
            </View>
          </Marker>
        ))}
      </Map>

      {feed.isPending ? (
        <View style={styles.note}>
          <Text style={font.small}>Finding loot…</Text>
        </View>
      ) : items.length === 0 ? (
        <View style={styles.note}>
          <Text style={font.small}>
            No live loot within {radiusKm} km right now.
          </Text>
        </View>
      ) : null}

      {selected ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push(`/loot/${selected.id}`)}
          style={({ pressed }) => [styles.card, pressed && styles.pressed]}
        >
          <View style={styles.cardText}>
            <Text style={font.heading} numberOfLines={1}>
              {selected.title}
            </Text>
            <Text style={font.small} numberOfLines={1}>
              {selected.businessName}
              {selected.distanceKm != null
                ? ` · ${formatDistance(selected.distanceKm)}`
                : ''}
            </Text>
            {selected.offerText ? (
              <Text style={styles.offer}>{selected.offerText}</Text>
            ) : null}
          </View>
          <Countdown expiryAt={selected.expiryAt} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  pin: {
    maxWidth: 150,
    backgroundColor: colors.accent,
    borderRadius: 999,
    paddingHorizontal: space.sm,
    paddingVertical: 4,
    borderWidth: 2,
    borderColor: 'rgba(0,0,0,0.4)',
  },
  pinSelected: { borderColor: colors.text },
  pinText: { color: colors.accentText, fontSize: 12, fontWeight: '800' },
  note: {
    position: 'absolute',
    top: space.md,
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  card: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    bottom: space.xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardText: { flex: 1, gap: 2 },
  offer: { color: colors.accent, fontWeight: '800' },
  pressed: { opacity: 0.85 },
});
