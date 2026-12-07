import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs, router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { AlertsBell } from '@/components/AlertsBell';
import { isBusiness, useAuth } from '@/lib/auth';
import { colors, headerOptions, space } from '@/theme';

function icon(name) {
  function TabIcon({ color, size }) {
    return <Ionicons name={name} color={color} size={size} />;
  }
  return TabIcon;
}

/** Feed header: search, and for hunters the alerts bell (alerts are about follows, saves and claims). */
function FeedActions({ pro }) {
  return (
    <View style={styles.actions}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Search loot"
        hitSlop={8}
        onPress={() => router.push('/search')}
        style={({ pressed }) => [styles.search, pressed && styles.pressed]}
      >
        <Ionicons name="search" size={23} color={colors.text} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Loot on a map"
        hitSlop={8}
        onPress={() => router.push('/map')}
        style={({ pressed }) => [
          styles.search,
          pro && styles.last,
          pressed && styles.pressed,
        ]}
      >
        <Ionicons name="map-outline" size={23} color={colors.text} />
      </Pressable>
      {pro ? null : <AlertsBell />}
    </View>
  );
}

// Personal accounts hunt (save, claim); business accounts manage and redeem. Each sees
// only its own tabs — the API enforces the same split.
export default function TabsLayout() {
  const { user } = useAuth();
  const pro = isBusiness(user);
  return (
    <Tabs
      screenOptions={{
        ...headerOptions,
        sceneStyle: { backgroundColor: colors.bg },
        tabBarStyle: {
          backgroundColor: colors.bg,
          borderTopColor: colors.border,
        },
        tabBarActiveTintColor: pro ? colors.pro : colors.accent,
        tabBarInactiveTintColor: colors.textFaint,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Feed',
          tabBarIcon: icon('flash'),
          headerRight: () => <FeedActions pro={pro} />,
        }}
      />
      <Tabs.Screen
        name="saved"
        options={{
          title: 'Saved',
          tabBarIcon: icon('bookmark'),
          href: pro ? null : undefined,
        }}
      />
      <Tabs.Screen
        name="claims"
        options={{
          title: 'Claims',
          tabBarIcon: icon('ticket'),
          href: pro ? null : undefined,
        }}
      />
      <Tabs.Screen
        name="business"
        options={{
          title: 'My loot',
          tabBarIcon: icon('storefront'),
          href: pro ? undefined : null,
        }}
      />
      <Tabs.Screen
        name="redeem"
        options={{
          title: 'Redeem',
          tabBarIcon: icon('qr-code'),
          href: pro ? undefined : null,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{ title: 'Profile', tabBarIcon: icon('person-circle') }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', alignItems: 'center' },
  search: { padding: space.xs, marginRight: space.md },
  last: { marginRight: space.lg },
  pressed: { opacity: 0.6 },
});
