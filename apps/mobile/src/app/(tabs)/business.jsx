import {
  BOOST_CREDIT_HOURS,
  archiveLoot,
  getBilling,
  getBusinessLoot,
  isLootEditable,
  publishLoot,
  queryKeys,
  spendBoostCredit,
} from '@loot/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { LootList } from '@/components/LootList';
import { Button, Chip } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { usePagedList } from '@/lib/paging';
import { colors, space } from '@/theme';

const LIVE = ['active', 'trending', 'expiring'];

const dateLabel = (iso) =>
  new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
const timeLabel = (iso) =>
  new Date(iso).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  });

// The app sells nothing (Google Play's payments policy): plans and paid boosts are bought on the
// website, and this screen may say so but not link there. Boost credits already bought are spent here.
function PlanLine({ billing }) {
  const pro = billing.tier === 'pro';
  return (
    <View style={styles.plan}>
      <Text style={styles.planText}>
        {pro
          ? `Pro until ${dateLabel(billing.proUntil)} · ${billing.boostCredits} boost credit${billing.boostCredits === 1 ? '' : 's'} left`
          : `Free plan: ${billing.liveLoot} of ${billing.limits.liveLoot} live loot`}
      </Text>
      <Text style={styles.planNote}>
        Plans and boosts are on the Loot website.
      </Text>
    </View>
  );
}

const FILTERS = [
  { status: 'all_active', label: 'Live' },
  { status: 'draft', label: 'Drafts' },
  { status: 'expired', label: 'Expired' },
  { status: 'archived', label: 'Archived' },
];

export default function MyLoot() {
  const { user } = useAuth();
  const businessId = user?.businessId;
  const queryClient = useQueryClient();
  const [status, setStatus] = useState('all_active');
  const list = usePagedList(
    queryKeys.business.loots(businessId, status),
    (cursor) => getBusinessLoot({ businessId, status, cursor }),
    { enabled: Boolean(businessId) },
  );

  const refreshAll = () =>
    queryClient.invalidateQueries({ queryKey: ['business'] });
  const publish = useMutation({
    mutationFn: (lootId) => publishLoot({ lootId }),
    onSuccess: refreshAll,
  });
  const archive = useMutation({
    mutationFn: (lootId) => archiveLoot({ lootId }),
    onSuccess: refreshAll,
  });
  const billing = useQuery({
    queryKey: queryKeys.business.billing(),
    queryFn: () => getBilling().then((r) => r.billing),
    enabled: Boolean(businessId),
  }).data;
  const boost = useMutation({
    mutationFn: (lootId) => spendBoostCredit({ lootId }),
    onSuccess: refreshAll,
  });
  const failure = publish.error ?? archive.error ?? boost.error;

  function confirmBoost(item) {
    Alert.alert(
      'Use a boost credit?',
      `“${item.title}” moves up in nearby feeds for ${BOOST_CREDIT_HOURS} hours, or until it ends, and shows as Promoted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Boost', onPress: () => boost.mutate(item.id) },
      ],
    );
  }

  function confirmArchive(item) {
    Alert.alert(
      'Archive this loot?',
      `“${item.title}” disappears from feeds. Codes already issued stay valid.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Archive',
          style: 'destructive',
          onPress: () => archive.mutate(item.id),
        },
      ],
    );
  }

  const header = (
    <View style={styles.header}>
      {billing ? <PlanLine billing={billing} /> : null}
      <View style={styles.actions}>
        <Button
          title="+ New loot"
          variant="pro"
          onPress={() => router.push('/business/new-loot')}
          style={styles.action}
        />
        <Button
          title="Analytics"
          variant="secondary"
          onPress={() => router.push('/business/analytics')}
          style={styles.action}
        />
      </View>
      <View style={styles.filters}>
        {FILTERS.map((f) => (
          <Chip
            key={f.status}
            label={f.label}
            selected={status === f.status}
            color={colors.pro}
            onPress={() => setStatus(f.status)}
          />
        ))}
      </View>
      {failure ? (
        <Text style={styles.error}>{errorMessage(failure)}</Text>
      ) : null}
    </View>
  );

  return (
    <LootList
      list={list}
      header={header}
      footerFor={(item) =>
        isLootEditable(item) ? (
          <View>
            {LIVE.includes(item.status) && item.boost ? (
              <Text style={styles.boosted}>
                Boosted until {timeLabel(item.boost.endsAt)}
              </Text>
            ) : null}
            {LIVE.includes(item.status) && billing?.boostCredits > 0 ? (
              <Button
                title={`Boost with a credit (${billing.boostCredits} left)`}
                variant="pro"
                style={styles.boostButton}
                loading={boost.isPending && boost.variables === item.id}
                onPress={() => confirmBoost(item)}
              />
            ) : null}
            <View style={styles.actions}>
              <Button
                title="Edit"
                variant="secondary"
                style={styles.action}
                onPress={() => router.push(`/business/edit-loot/${item.id}`)}
              />
              {item.status === 'draft' ? (
                <Button
                  title="Publish now"
                  variant="pro"
                  style={styles.action}
                  loading={publish.isPending && publish.variables === item.id}
                  onPress={() => publish.mutate(item.id)}
                />
              ) : (
                <Button
                  title="Archive"
                  variant="secondary"
                  style={styles.action}
                  onPress={() => confirmArchive(item)}
                />
              )}
            </View>
          </View>
        ) : item.hiddenAt ? (
          <Text style={styles.hidden}>Hidden after reports, under review</Text>
        ) : null
      }
      empty={{
        title: status === 'all_active' ? 'No live loot' : 'Nothing here',
        message:
          status === 'all_active'
            ? 'Drop something for people nearby — it goes live instantly.'
            : undefined,
        actionLabel: 'Create loot',
        onAction: () => router.push('/business/new-loot'),
      }}
    />
  );
}

const styles = StyleSheet.create({
  header: { gap: space.md, marginBottom: space.lg },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  action: { flex: 1 },
  error: { color: colors.danger },
  plan: { gap: 2 },
  planText: { color: colors.text, fontWeight: '700' },
  planNote: { color: colors.textMuted, fontSize: 12 },
  boosted: { color: colors.textMuted, fontSize: 12, marginTop: space.sm },
  boostButton: { marginTop: space.sm },
  hidden: {
    color: colors.danger,
    fontSize: 12,
    fontWeight: '700',
    marginTop: space.sm,
  },
});
