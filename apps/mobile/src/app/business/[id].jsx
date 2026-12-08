import Ionicons from '@expo/vector-icons/Ionicons';
import {
  categoryLabel,
  formatRating,
  getBusiness,
  getBusinessLoot,
  queryKeys,
} from '@loot/shared';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FollowButton } from '@/components/FollowButton';
import { LootList } from '@/components/LootList';
import { ReportPanel } from '@/components/ReportPanel';
import { Button, StateView } from '@/components/ui';
import { isBusiness, useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { usePagedList } from '@/lib/paging';
import { colors, font, radius, space } from '@/theme';

// A business's public profile: who they are, their rating, and their live loot. Opened from a loot screen.
export default function BusinessProfile() {
  const { id } = useLocalSearchParams();
  const businessId = String(id);
  const { user } = useAuth();
  const business = useQuery({
    queryKey: queryKeys.business.detail(businessId),
    queryFn: () => getBusiness({ businessId }),
  });
  const list = usePagedList(queryKeys.business.loots(businessId), (cursor) =>
    getBusinessLoot({ businessId, status: 'all_active', cursor }),
  );

  if (business.isPending) return <StateView loading />;
  if (business.isError) {
    return (
      <StateView
        error
        message={errorMessage(business.error)}
        onAction={() => business.refetch()}
      />
    );
  }
  const b = business.data.business;
  const mine = user?.businessId === businessId;
  return (
    <>
      <Stack.Screen options={{ title: b.businessName }} />
      <LootList
        list={list}
        empty={{
          title: 'No live loot right now',
          message: mine
            ? 'Publish loot from My loot and it shows here.'
            : 'Follow them to hear about their next drop.',
        }}
        header={<Header business={b} mine={mine} hunter={!isBusiness(user)} />}
        footer={
          mine ? null : (
            <View style={styles.report}>
              <ReportPanel targetType="business" targetId={businessId} />
            </View>
          )
        }
      />
    </>
  );
}

function Header({ business: b, mine, hunter }) {
  const places = b.branchLocations.length;
  return (
    <View style={styles.header}>
      <View style={styles.banner}>
        {b.banner ? (
          <Image
            source={{ uri: b.banner }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            accessibilityIgnoresInvertColors
          />
        ) : null}
      </View>
      <View style={styles.identity}>
        <View style={styles.logo}>
          {b.logo ? (
            <Image
              source={{ uri: b.logo }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              accessibilityIgnoresInvertColors
            />
          ) : (
            <Text style={styles.initials}>
              {b.businessName.slice(0, 2).toUpperCase()}
            </Text>
          )}
        </View>
        <View style={styles.grow}>
          <Text style={font.heading} numberOfLines={2}>
            {b.businessName}
            {b.verified ? (
              <Text style={styles.verified} accessibilityLabel=", verified">
                {' '}
                ✓
              </Text>
            ) : null}
          </Text>
          <Text style={font.small}>
            @{b.username} · {categoryLabel(b.category)}
          </Text>
        </View>
        {hunter ? <FollowButton businessId={b.businessId} /> : null}
      </View>

      {b.about ? <Text style={styles.about}>{b.about}</Text> : null}

      <View style={styles.facts}>
        <Fact icon="people-outline" text={`${b.followersCount} following`} />
        <Fact
          icon="location-outline"
          text={`${places} ${places === 1 ? 'location' : 'locations'}`}
        />
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push(`/reviews/${b.businessId}`)}
          hitSlop={8}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <Fact
            icon="star"
            text={
              b.rating.count
                ? `${formatRating(b.rating.average)} (${b.rating.count}) ›`
                : 'Reviews ›'
            }
          />
        </Pressable>
      </View>

      {mine ? (
        <Button
          title="Edit business profile"
          variant="secondary"
          onPress={() => router.push('/business/edit')}
        />
      ) : null}
      <Text style={[font.label, styles.section]}>LIVE LOOT</Text>
    </View>
  );
}

function Fact({ icon, text }) {
  return (
    <View style={styles.fact}>
      <Ionicons name={icon} size={14} color={colors.textMuted} />
      <Text style={font.small}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: space.md, paddingBottom: space.sm },
  banner: {
    aspectRatio: 3,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surfaceRaised,
  },
  identity: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  logo: {
    width: 56,
    height: 56,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { color: colors.textMuted, fontWeight: '800' },
  grow: { flex: 1 },
  verified: { color: colors.accent },
  about: { color: colors.textMuted, lineHeight: 21 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.lg },
  fact: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  pressed: { opacity: 0.6 },
  section: { marginTop: space.sm },
  report: { paddingVertical: space.lg },
});
