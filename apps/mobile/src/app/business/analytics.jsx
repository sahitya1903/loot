import {
  ANALYTICS_RANGES,
  axisTicks,
  compactNumber,
  dayLabel,
  getBilling,
  getBusinessAnalytics,
  queryKeys,
  ratePercent,
  statusLabel,
} from '@loot/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Chip, StateView } from '@/components/ui';
import { errorMessage } from '@/lib/errors';
import { colors, font, radius, space } from '@/theme';

// A business's analytics: totals for the last 7, 30 or 90 days, one metric per day, and the
// loot that did best. Same numbers as the website's Analytics page.

const METRICS = [
  { key: 'views', label: 'Views', noun: 'views' },
  { key: 'saves', label: 'Saves', noun: 'saves' },
  { key: 'claims', label: 'Claims', noun: 'claims' },
  { key: 'redemptions', label: 'Redeemed', noun: 'redeemed' },
  { key: 'shares', label: 'Shares', noun: 'shares' },
];

// Days are calendar days in the phone's time zone. Without Intl time zone support, the API's
// default (India time) is used.
function phoneTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}
const TIME_ZONE = phoneTimeZone();

export default function Analytics() {
  const [days, setDays] = useState(ANALYTICS_RANGES[0]);
  const [metric, setMetric] = useState(METRICS[2]);
  const query = useQuery({
    queryKey: queryKeys.business.analytics(days, TIME_ZONE),
    queryFn: () => getBusinessAnalytics({ days, timeZone: TIME_ZONE }),
    // A new range keeps the old numbers on screen (dimmed) until it loads.
    placeholderData: keepPreviousData,
  });
  // Longer ranges are Pro. Pro is bought on the website; the app says so without linking there.
  const maxDays =
    useQuery({
      queryKey: queryKeys.business.billing(),
      queryFn: () => getBilling().then((r) => r.billing),
    }).data?.limits.analyticsDays ?? Infinity;
  const [lockedNote, setLockedNote] = useState(false);

  if (query.isPending) return <StateView loading />;
  if (query.isError && !query.data) {
    return (
      <StateView
        error
        message={errorMessage(query.error)}
        onAction={() => query.refetch()}
      />
    );
  }
  const data = query.data.analytics;

  return (
    <SafeAreaView edges={['bottom']} style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching && !query.isPlaceholderData}
            onRefresh={() => query.refetch()}
            tintColor={colors.pro}
          />
        }
      >
        <View style={styles.row}>
          {ANALYTICS_RANGES.map((range) => (
            <Chip
              key={range}
              label={range > maxDays ? `${range} days · Pro` : `${range} days`}
              selected={days === range}
              color={colors.pro}
              onPress={() =>
                range > maxDays ? setLockedNote(true) : setDays(range)
              }
            />
          ))}
        </View>
        {lockedNote ? (
          <Text style={font.small}>
            30 and 90 days come with Pro, on the Loot website.
          </Text>
        ) : null}

        <View style={[styles.stack, query.isPlaceholderData && styles.dimmed]}>
          <Totals totals={data.totals} />

          <View style={styles.card}>
            <Text style={styles.cardTitle}>{metric.label} per day</Text>
            <View style={styles.row}>
              {METRICS.map((m) => (
                <Chip
                  key={m.key}
                  label={m.label}
                  selected={metric.key === m.key}
                  color={colors.pro}
                  onPress={() => setMetric(m)}
                />
              ))}
            </View>
            <DailyColumns
              key={`${days}-${metric.key}`}
              daily={data.daily}
              metric={metric}
            />
            <DailyTable daily={data.daily} />
          </View>

          <TopLoot loot={data.topLoot} />

          <Text style={font.small}>
            All time: {compactNumber(data.lifetime.views)} views ·{' '}
            {compactNumber(data.lifetime.claims)} claims ·{' '}
            {compactNumber(data.lifetime.redemptions)} redeemed ·{' '}
            {data.lifetime.liveLoot} live now.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Stat tiles for the period, with the two rates a business acts on. */
function Totals({ totals }) {
  const tiles = [
    { label: 'Views', value: totals.views },
    { label: 'Saves', value: totals.saves },
    {
      label: 'Claims',
      value: totals.claims,
      rate: ratePercent(totals.claims, totals.views),
      of: 'of views',
    },
    {
      label: 'Redeemed',
      value: totals.redemptions,
      rate: ratePercent(totals.redemptions, totals.claims),
      of: 'of claims',
    },
    { label: 'Shares', value: totals.shares },
  ];
  return (
    <View style={styles.tiles}>
      {tiles.map((tile) => (
        <View
          key={tile.label}
          style={styles.tile}
          accessible
          accessibilityLabel={`${tile.label}: ${tile.value}${tile.rate ? `, ${tile.rate} ${tile.of}` : ''}`}
        >
          <Text style={font.small}>{tile.label}</Text>
          <Text style={styles.tileValue}>{compactNumber(tile.value)}</Text>
          {tile.rate ? (
            <Text style={font.small}>
              {tile.rate} {tile.of}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const PLOT_HEIGHT = 150;

/**
 * One column per day for one metric: a single series in the accent, columns at most 24px wide
 * with a 4px rounded top and hairline gridlines at clean ticks. Tapping a column shows its date
 * and value above the chart (today's by default); screen readers get both on every column.
 */
function DailyColumns({ daily, metric }) {
  const [selected, setSelected] = useState(daily.length - 1);
  const values = daily.map((day) => day[metric.key]);
  const ticks = axisTicks(Math.max(0, ...values));
  const top = ticks.at(-1);
  const shown = daily[selected];

  return (
    <View style={styles.chart}>
      <Text style={styles.readout}>
        <Text style={styles.readoutValue}>{shown[metric.key]}</Text>{' '}
        {metric.noun} · {dayLabel(shown.date)}
        {selected === daily.length - 1 ? ' (today)' : ''}
      </Text>
      <View style={styles.plotRow}>
        <View
          style={styles.axis}
          importantForAccessibility="no-hide-descendants"
        >
          {ticks.map((tick) => (
            <Text
              key={tick}
              style={[styles.tick, { bottom: (tick / top) * PLOT_HEIGHT - 6 }]}
            >
              {compactNumber(tick)}
            </Text>
          ))}
        </View>
        <View style={styles.plot}>
          {ticks.map((tick) => (
            <View
              key={tick}
              style={[styles.grid, { bottom: (tick / top) * PLOT_HEIGHT }]}
            />
          ))}
          <View style={styles.columns}>
            {daily.map((day, index) => (
              <Pressable
                key={day.date}
                accessibilityRole="button"
                accessibilityLabel={`${dayLabel(day.date)}: ${day[metric.key]} ${metric.noun}`}
                accessibilityState={{ selected: index === selected }}
                onPress={() => setSelected(index)}
                style={styles.slot}
              >
                <View
                  style={[
                    styles.column,
                    { height: (day[metric.key] / top) * PLOT_HEIGHT },
                    index === selected && styles.columnSelected,
                  ]}
                />
              </Pressable>
            ))}
          </View>
        </View>
      </View>
      <View style={styles.dates}>
        <Text style={font.small}>{dayLabel(daily[0].date)}</Text>
        <Text style={font.small}>{dayLabel(daily.at(-1).date)}</Text>
      </View>
    </View>
  );
}

/** The table view: every day and every metric. */
function DailyTable({ daily }) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        hitSlop={8}
      >
        <Text style={styles.link}>
          {open ? 'Hide the numbers' : 'See the numbers'}
        </Text>
      </Pressable>
      {open ? (
        <View style={styles.table}>
          <View style={styles.tableRow}>
            <Text style={[styles.cell, styles.dayCell, styles.headCell]}>
              Day
            </Text>
            {METRICS.map((m) => (
              <Text key={m.key} style={[styles.cell, styles.headCell]}>
                {m.label}
              </Text>
            ))}
          </View>
          {[...daily].reverse().map((day) => (
            <View key={day.date} style={styles.tableRow}>
              <Text style={[styles.cell, styles.dayCell]}>
                {dayLabel(day.date)}
              </Text>
              {METRICS.map((m) => (
                <Text key={m.key} style={styles.cell}>
                  {day[m.key]}
                </Text>
              ))}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** The most claimed loot in the period, with how often a view turned into a claim. */
function TopLoot({ loot }) {
  return (
    <View style={styles.stackSmall}>
      <Text style={styles.cardTitle}>Top loot</Text>
      {loot.length ? (
        <View style={styles.card}>
          {loot.map((item) => (
            <Pressable
              key={item.lootId}
              accessibilityRole="button"
              onPress={() => router.push(`/loot/${item.lootId}`)}
              style={({ pressed }) => [
                styles.lootRow,
                pressed && styles.dimmed,
              ]}
            >
              <View style={styles.grow}>
                <Text style={styles.lootTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={font.small}>
                  {statusLabel(item.status)} · {compactNumber(item.views)} views
                </Text>
              </View>
              <View style={styles.lootNumbers}>
                <Text style={styles.lootTitle}>
                  {compactNumber(item.claims)} claims
                </Text>
                <Text style={font.small}>
                  {ratePercent(item.claims, item.views) ?? '–'} of views ·{' '}
                  {item.redemptions} redeemed
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : (
        <Text style={font.small}>
          Nothing yet in these days. Views, saves and claims show up here as
          people find your loot.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.xxl },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stack: { gap: space.lg },
  stackSmall: { gap: space.sm },
  dimmed: { opacity: 0.5 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: space.md,
    gap: 2,
  },
  tileValue: { color: colors.text, fontSize: 24, fontWeight: '700' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: space.md,
    gap: space.md,
  },
  cardTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  chart: { gap: space.sm },
  readout: { color: colors.textMuted, fontSize: 13 },
  readoutValue: { color: colors.text, fontWeight: '700' },
  plotRow: { flexDirection: 'row', gap: space.sm },
  axis: { width: 28, height: PLOT_HEIGHT },
  tick: {
    position: 'absolute',
    right: 0,
    fontSize: 10,
    color: colors.textFaint,
    fontVariant: ['tabular-nums'],
  },
  plot: { flex: 1, height: PLOT_HEIGHT },
  grid: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  columns: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
  },
  slot: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  column: {
    width: '100%',
    maxWidth: 24,
    backgroundColor: colors.accent,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  columnSelected: { backgroundColor: '#ff7a91' },
  dates: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingLeft: 36,
  },
  link: {
    color: colors.textMuted,
    fontSize: 13,
    textDecorationLine: 'underline',
  },
  table: { marginTop: space.sm },
  tableRow: {
    flexDirection: 'row',
    paddingVertical: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  cell: {
    flex: 1,
    textAlign: 'right',
    fontSize: 12,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  dayCell: { textAlign: 'left' },
  headCell: { color: colors.textFaint },
  lootRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.xs,
  },
  grow: { flex: 1 },
  lootTitle: { color: colors.text, fontSize: 14, fontWeight: '600' },
  lootNumbers: { alignItems: 'flex-end' },
});
