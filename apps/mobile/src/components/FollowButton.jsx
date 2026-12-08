import {
  followBusiness,
  getBusiness,
  queryKeys,
  unfollowBusiness,
} from '@loot/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pressable, StyleSheet, Text } from 'react-native';
import { colors, radius, space } from '@/theme';

/** Follow a business so its new loot shows up in the Following feed (loot screen, business screen). */
export function FollowButton({ businessId }) {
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
      // The follower count on the business screen.
      queryClient.invalidateQueries({
        queryKey: queryKeys.business.detail(businessId),
        exact: true,
      });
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
        toggle.isPending && styles.busy,
      ]}
    >
      <Text style={[styles.text, following && styles.followingText]}>
        {toggle.isError ? 'Retry' : following ? 'Following ✓' : 'Follow'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
  busy: { opacity: 0.6 },
  text: { color: colors.accentText, fontWeight: '800', fontSize: 13 },
  followingText: { color: colors.text },
});
