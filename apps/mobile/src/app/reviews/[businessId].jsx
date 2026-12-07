import {
  REVIEW_MAX_LENGTH,
  deleteReview,
  formatRating,
  getBusiness,
  getBusinessReviews,
  queryKeys,
  saveReview,
} from '@loot/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ReportPanel } from '@/components/ReportPanel';
import { Banner, Button, StateView, TextField } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { usePagedList } from '@/lib/paging';
import { colors, font, radius, space } from '@/theme';

// A business's reviews. People who redeemed loot there can write one (writing again replaces it).
export default function Reviews() {
  const { businessId } = useLocalSearchParams();
  const { user } = useAuth();
  const viewerId = user?.userId;
  const business = useQuery({
    queryKey: queryKeys.business.detail(businessId),
    queryFn: () => getBusiness({ businessId }),
  });
  const list = usePagedList(
    [...queryKeys.business.reviews(businessId), viewerId ?? null],
    (cursor) => getBusinessReviews({ businessId, cursor }),
  );
  const first = list.data?.pages[0];
  const others = list.items.filter((r) => r.author.userId !== viewerId);

  if (list.isPending) return <StateView loading />;
  if (list.isError) {
    return (
      <StateView
        error
        message={errorMessage(list.error)}
        onAction={() => list.refetch()}
      />
    );
  }
  const b = business.data?.business;
  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Stack.Screen options={{ title: b?.businessName ?? 'Reviews' }} />
      <FlatList
        data={others}
        keyExtractor={(r) => r.reviewId}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        onEndReached={list.loadMore}
        ListHeaderComponent={
          <View style={styles.header}>
            {b?.rating.count ? (
              <Text style={font.heading}>
                ★ {formatRating(b.rating.average)}{' '}
                <Text style={font.small}>
                  from {b.rating.count}{' '}
                  {b.rating.count === 1 ? 'review' : 'reviews'}
                </Text>
              </Text>
            ) : null}
            {first?.canReview || first?.mine ? (
              <MyReview businessId={businessId} mine={first.mine} />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <Text style={[font.body, styles.muted]}>
            {first?.mine
              ? 'No other reviews yet.'
              : 'No reviews yet. People who redeem loot here can review it.'}
          </Text>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={font.body}>
              <Text style={styles.stars}>{stars(item.rating)}</Text>{' '}
              {item.author.name ||
                (item.author.username
                  ? `@${item.author.username}`
                  : 'A hunter')}
            </Text>
            <Text style={font.small}>{when(item.createdAt)}</Text>
            {item.text ? <Text style={font.body}>{item.text}</Text> : null}
            {viewerId ? (
              <ReportPanel targetType="review" targetId={item.reviewId} />
            ) : null}
          </View>
        )}
      />
    </KeyboardAvoidingView>
  );
}

const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);

const when = (iso) =>
  new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

function MyReview({ businessId, mine }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(!mine);
  const [rating, setRating] = useState(mine?.rating ?? 0);
  const [text, setText] = useState(mine?.text ?? '');
  const refresh = () => {
    queryClient.invalidateQueries({
      queryKey: queryKeys.business.reviews(businessId),
    });
    queryClient.invalidateQueries({
      queryKey: queryKeys.business.detail(businessId),
      exact: true,
    });
  };
  const save = useMutation({
    mutationFn: () => saveReview({ businessId, rating, text: text.trim() }),
    onSuccess: () => {
      setEditing(false);
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteReview({ businessId }),
    onSuccess: () => {
      setRating(0);
      setText('');
      setEditing(true);
      refresh();
    },
  });

  if (mine && !editing) {
    return (
      <View style={[styles.card, styles.mine]}>
        <Text style={font.label}>Your review</Text>
        <Text style={styles.stars}>{stars(mine.rating)}</Text>
        {mine.hiddenAt ? (
          <Banner tone="error" text="Hidden after reports, under review" />
        ) : null}
        {mine.text ? <Text style={font.body}>{mine.text}</Text> : null}
        <View style={styles.row}>
          <Button
            title="Edit"
            variant="secondary"
            onPress={() => setEditing(true)}
          />
          <Button
            title="Delete"
            variant="secondary"
            onPress={() => remove.mutate()}
            loading={remove.isPending}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.card, styles.mine]}>
      <Text style={font.label}>
        {mine ? 'Edit your review' : 'You redeemed loot here. How was it?'}
      </Text>
      <View style={styles.row} accessibilityRole="radiogroup">
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable
            key={n}
            accessibilityRole="radio"
            accessibilityState={{ checked: rating === n }}
            accessibilityLabel={`${n} ${n === 1 ? 'star' : 'stars'}`}
            onPress={() => setRating(n)}
            hitSlop={6}
          >
            <Text style={[styles.starInput, n <= rating && styles.starOn]}>
              ★
            </Text>
          </Pressable>
        ))}
      </View>
      <TextField
        label="Your review (optional)"
        value={text}
        onChangeText={setText}
        maxLength={REVIEW_MAX_LENGTH}
        multiline
        placeholder="What was good, what wasn’t"
      />
      {save.isError ? (
        <Banner tone="error" text={errorMessage(save.error)} />
      ) : null}
      <Button
        title={mine ? 'Save review' : 'Post review'}
        onPress={() => save.mutate()}
        loading={save.isPending}
        disabled={!rating}
      />
      {mine ? (
        <Button
          title="Cancel"
          variant="secondary"
          onPress={() => setEditing(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  header: { gap: space.md, marginBottom: space.sm },
  muted: { color: colors.textMuted },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: space.md,
    gap: space.xs,
  },
  mine: { borderWidth: 1, borderColor: colors.border, gap: space.sm },
  row: { flexDirection: 'row', gap: space.sm },
  stars: { color: colors.warm },
  starInput: { fontSize: 32, color: colors.border },
  starOn: { color: colors.warm },
});
