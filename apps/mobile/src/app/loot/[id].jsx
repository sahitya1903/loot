import Ionicons from '@expo/vector-icons/Ionicons';
import {
  REPORT_REASONS,
  categoryLabel,
  claimLoot,
  followBusiness,
  formatDistance,
  formatPrice,
  getBusiness,
  getLoot,
  getRedemptionByLoot,
  haversineKm,
  isLootEditable,
  queryKeys,
  reportContent,
  reportReasonLabel,
  saveLoot,
  shareLoot,
  statusLabel,
  stockLabel,
  trackLootView,
  unfollowBusiness,
  unsaveLoot,
} from '@loot/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Countdown } from '@/components/Countdown';
import { RedemptionCard } from '@/components/RedemptionCard';
import { Banner, Button, Chip, StateView, TextField } from '@/components/ui';
import { isBusiness, useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { useFeedLocation } from '@/lib/location';
import { useLiveCounters } from '@/lib/realtime';
import { colors, font, radius, space } from '@/theme';

const LIVE = ['active', 'trending', 'expiring'];

// The website, whose public loot page is what gets shared (link previews read it, and the app
// opens it through Android App Links). Share hides when EXPO_PUBLIC_WEB_URL is unset.
const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL;

export default function LootDetails() {
  const { id } = useLocalSearchParams();
  const lootId = String(id);
  const { user } = useAuth();
  const { location } = useFeedLocation();
  const queryClient = useQueryClient();
  const hunter = !isBusiness(user);

  const loot = useQuery({
    queryKey: queryKeys.loot.detail(lootId),
    queryFn: () => getLoot({ lootId }),
  });
  const claimed = Boolean(loot.data?.loot.viewer?.claimed);
  const redemption = useQuery({
    queryKey: queryKeys.loot.redemption(lootId),
    queryFn: () => getRedemptionByLoot(lootId),
    enabled: hunter && claimed,
  });
  const live = useLiveCounters(lootId);

  // Fire-and-forget view count.
  useEffect(() => {
    trackLootView({ lootId, source: 'detail' }).catch(() => {});
  }, [lootId]);

  const afterChange = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.loot.detail(lootId) });
    queryClient.invalidateQueries({ queryKey: ['user'] });
  };

  const save = useMutation({
    mutationFn: (saved) =>
      saved ? unsaveLoot({ lootId }) : saveLoot({ lootId }),
    onSuccess: ({ saved }) => {
      queryClient.setQueryData(queryKeys.loot.detail(lootId), (prev) =>
        prev
          ? { loot: { ...prev.loot, viewer: { ...prev.loot.viewer, saved } } }
          : prev,
      );
      afterChange();
    },
  });

  const claim = useMutation({
    mutationFn: () => claimLoot({ lootId }),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.loot.redemption(lootId), data);
      queryClient.setQueryData(queryKeys.loot.detail(lootId), (prev) =>
        prev
          ? {
              loot: {
                ...prev.loot,
                viewer: { ...prev.loot.viewer, claimed: true },
              },
            }
          : prev,
      );
      afterChange();
    },
    // Sold out / expired while looking: refresh so the screen shows the real state.
    onError: () =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.loot.detail(lootId),
      }),
  });

  if (loot.isPending) return <StateView loading />;
  if (loot.isError) {
    return (
      <StateView
        error
        message={errorMessage(loot.error)}
        onAction={() => loot.refetch()}
      />
    );
  }

  const item = loot.data.loot;
  const status = live?.status ?? item.status;
  const remaining = live ? live.remainingQuantity : item.remainingQuantity;
  const claimCount = live?.claimCount ?? item.claimCount;
  const saveCount = live?.saveCount ?? item.saveCount;
  const isLive = LIVE.includes(status);
  const soldOut = remaining === 0;
  const distance = location
    ? haversineKm(
        location.latitude,
        location.longitude,
        item.latitude,
        item.longitude,
      )
    : null;
  const price = formatPrice(item.offerPrice, item.currency);
  const original =
    item.originalPrice != null && item.originalPrice !== item.offerPrice
      ? formatPrice(item.originalPrice)
      : null;
  const myRedemption = claim.data?.redemption ?? redemption.data?.redemption;
  const saved = Boolean(item.viewer?.saved);

  return (
    <SafeAreaView edges={['bottom']} style={styles.safe}>
      <Stack.Screen
        options={{
          title: item.business.businessName,
          // Drafts have no public page to share.
          headerRight:
            WEB_URL && item.status !== 'draft'
              ? () => <ShareButton loot={item} />
              : undefined,
        }}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={loot.isRefetching}
            onRefresh={() => loot.refetch()}
            tintColor={colors.accent}
          />
        }
      >
        <View style={styles.hero}>
          {item.media[0] ? (
            <Image
              source={{ uri: item.media[0].url }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={150}
            />
          ) : null}
          <View style={styles.heroTop}>
            <Countdown expiryAt={item.expiryAt} large />
          </View>
          {item.offerText ? (
            <View style={styles.offerBadge}>
              <Text style={styles.offerText}>{item.offerText}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.body}>
          <Text style={font.title}>{item.title}</Text>
          <View style={styles.businessRow}>
            <Text style={[font.body, styles.muted, styles.grow]}>
              {item.business.businessName}
              {item.business.verified ? ' ✓' : ''} ·{' '}
              {categoryLabel(item.category)}
            </Text>
            {hunter ? <FollowButton businessId={item.businessId} /> : null}
          </View>

          <View style={styles.priceRow}>
            {price ? <Text style={styles.price}>{price}</Text> : null}
            {original ? <Text style={styles.original}>{original}</Text> : null}
          </View>

          <View style={styles.stats}>
            <Stat label="claimed" value={claimCount} />
            <Stat label="saved" value={saveCount} />
            <Stat
              label="stock"
              value={stockLabel(remaining) ?? 'Unlimited'}
              danger={soldOut}
            />
          </View>

          {!isLive ? (
            <Banner
              tone="error"
              text={`This loot is ${statusLabel(status).toLowerCase()}.`}
            />
          ) : null}

          {hunter && item.viewer?.owned ? (
            <Banner text="This is your business’s loot. Hunters claim it; you can’t claim your own." />
          ) : hunter ? (
            myRedemption ? (
              <RedemptionCard redemption={myRedemption} />
            ) : (
              <View style={styles.actions}>
                <Button
                  title={
                    soldOut
                      ? 'Sold out'
                      : claim.isPending
                        ? 'Claiming…'
                        : 'Claim this loot'
                  }
                  onPress={() => claim.mutate()}
                  loading={claim.isPending}
                  disabled={!isLive || soldOut}
                />
                <Button
                  title={saved ? 'Saved ✓' : 'Save for later'}
                  variant="secondary"
                  onPress={() => save.mutate(saved)}
                  loading={save.isPending}
                  disabled={!isLive && !saved}
                />
              </View>
            )
          ) : item.businessId === user?.businessId ? (
            isLootEditable(item) ? (
              <Button
                title="Edit loot"
                variant="pro"
                onPress={() => router.push(`/business/edit-loot/${item.id}`)}
              />
            ) : null
          ) : (
            <Banner text="You’re viewing as a business. Hunters claim loot; you redeem their codes from the Redeem tab." />
          )}
          {claim.isError ? (
            <Banner tone="error" text={errorMessage(claim.error)} />
          ) : null}
          {save.isError ? (
            <Banner tone="error" text={errorMessage(save.error)} />
          ) : null}

          {item.description ? (
            <Text style={[font.body, styles.description]}>
              {item.description}
            </Text>
          ) : null}

          <View style={styles.place}>
            <Text style={font.label}>Where</Text>
            <Text style={font.body}>{item.location.name}</Text>
            <Text style={[font.small]}>{item.location.address}</Text>
            {distance != null ? (
              <Text style={font.small}>{formatDistance(distance)}</Text>
            ) : null}
            {item.outletInfo.hours ? (
              <Text style={font.small}>Hours: {item.outletInfo.hours}</Text>
            ) : null}
          </View>

          {item.terms ? (
            <View style={styles.place}>
              <Text style={font.label}>Terms</Text>
              <Text style={font.small}>{item.terms}</Text>
            </View>
          ) : null}

          {item.businessId !== user?.businessId ? (
            <ReportPanel lootId={item.id} />
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Header button: shares the loot's web link through the phone's share sheet. */
function ShareButton({ loot }) {
  const share = async () => {
    const url = `${WEB_URL}/loot/${loot.id}`;
    try {
      const result = await Share.share({
        message: `${loot.title} · ${loot.business.businessName}\n${url}`,
      });
      // Android reports every share sheet as shared, even when it's closed without picking an app.
      if (result.action === Share.sharedAction) {
        shareLoot({ lootId: loot.id, channel: 'native' }).catch(() => {});
      }
    } catch {
      // No share sheet on this device: nothing to do.
    }
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Share"
      hitSlop={8}
      onPress={share}
      style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}
    >
      <Ionicons name="share-social-outline" size={22} color={colors.text} />
    </Pressable>
  );
}

/** Follow a business so its new loot shows up in the Following feed. */
function FollowButton({ businessId }) {
  const queryClient = useQueryClient();
  const business = useQuery({
    queryKey: queryKeys.business.detail(businessId),
    queryFn: () => getBusiness({ businessId }),
  });
  const toggle = useMutation({
    mutationFn: (following) =>
      following
        ? unfollowBusiness({ businessId })
        : followBusiness({ businessId }),
    onSuccess: ({ isFollowing }) => {
      queryClient.setQueryData(queryKeys.business.detail(businessId), (prev) =>
        prev ? { ...prev, isFollowing } : prev,
      );
      queryClient.invalidateQueries({ queryKey: ['feed', 'following'] });
    },
  });

  if (!business.data) return null;
  const following = business.data.isFollowing;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: following, busy: toggle.isPending }}
      accessibilityHint={
        toggle.isError ? 'That didn’t work. Tap to try again.' : undefined
      }
      disabled={toggle.isPending}
      onPress={() => toggle.mutate(following)}
      style={[
        styles.follow,
        following && styles.following,
        toggle.isPending && styles.followBusy,
      ]}
    >
      <Text style={[styles.followText, following && styles.followingText]}>
        {toggle.isError ? 'Retry' : following ? 'Following ✓' : 'Follow'}
      </Text>
    </Pressable>
  );
}

/** "Report this loot": a reason and an optional note, sent to the Loot team (Google Play requires it). */
function ReportPanel({ lootId }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(null);
  const [note, setNote] = useState('');
  const send = useMutation({
    mutationFn: () =>
      reportContent({
        targetType: 'loot',
        targetId: lootId,
        reason,
        note: note.trim() || undefined,
      }),
  });

  if (send.isSuccess) {
    return (
      <Text style={font.small} accessibilityLiveRegion="polite">
        Thanks. The Loot team will look at this loot.
      </Text>
    );
  }
  if (!open) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        hitSlop={8}
        style={({ pressed }) => [styles.reportLink, pressed && styles.pressed]}
      >
        <Ionicons name="flag-outline" size={14} color={colors.textMuted} />
        <Text style={[font.small, styles.muted]}>Report this loot</Text>
      </Pressable>
    );
  }
  return (
    <View style={styles.place}>
      <Text style={font.label}>What’s wrong with this loot?</Text>
      <View style={styles.reasons}>
        {REPORT_REASONS.map((value) => (
          <Chip
            key={value}
            label={reportReasonLabel(value)}
            selected={reason === value}
            onPress={() => setReason(value)}
          />
        ))}
      </View>
      <TextField
        label="Anything else? (optional)"
        value={note}
        onChangeText={setNote}
        maxLength={500}
        multiline
      />
      {send.isError ? (
        <Banner tone="error" text={errorMessage(send.error)} />
      ) : null}
      <View style={styles.actions}>
        <Button
          title="Send report"
          onPress={() => send.mutate()}
          loading={send.isPending}
          disabled={!reason}
        />
        <Button
          title="Cancel"
          variant="secondary"
          onPress={() => setOpen(false)}
        />
      </View>
    </View>
  );
}

function Stat({ label, value, danger }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, danger && styles.danger]}>{value}</Text>
      <Text style={font.small}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  headerButton: { marginRight: space.lg, padding: space.xs },
  pressed: { opacity: 0.6 },
  content: { paddingBottom: space.xxl },
  hero: { aspectRatio: 1, backgroundColor: colors.surfaceRaised },
  heroTop: { position: 'absolute', top: space.lg, left: space.lg },
  offerBadge: {
    position: 'absolute',
    left: space.lg,
    bottom: space.lg,
    backgroundColor: colors.accent,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.sm,
  },
  offerText: { color: colors.accentText, fontWeight: '900', fontSize: 22 },
  body: { padding: space.lg, gap: space.md },
  muted: { color: colors.textMuted },
  businessRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  grow: { flex: 1 },
  follow: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: 6,
  },
  following: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.border,
  },
  followBusy: { opacity: 0.6 },
  followText: { color: colors.accentText, fontWeight: '800', fontSize: 13 },
  followingText: { color: colors.text },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  price: { color: colors.text, fontSize: 26, fontWeight: '900' },
  original: {
    color: colors.textFaint,
    fontSize: 16,
    textDecorationLine: 'line-through',
  },
  stats: { flexDirection: 'row', gap: space.md },
  stat: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: space.md,
    alignItems: 'center',
  },
  statValue: { color: colors.text, fontSize: 18, fontWeight: '900' },
  danger: { color: colors.danger },
  actions: { gap: space.sm },
  reportLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    alignSelf: 'flex-start',
    paddingVertical: space.xs,
  },
  reasons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    marginVertical: space.sm,
  },
  description: { color: colors.textMuted, lineHeight: 22 },
  place: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: space.md,
    gap: 2,
  },
});
