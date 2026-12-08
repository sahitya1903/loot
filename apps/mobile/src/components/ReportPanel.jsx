import Ionicons from '@expo/vector-icons/Ionicons';
import { REPORT_REASONS, reportContent, reportReasonLabel } from '@loot/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Banner, Button, Chip, TextField } from '@/components/ui';
import { errorMessage } from '@/lib/errors';
import { colors, font, radius, space } from '@/theme';

/**
 * "Report this loot" / "business" / "review": a reason and an optional note, sent to the Loot team
 * (Google Play requires user content to be reportable).
 * @param {{ targetType: 'loot' | 'business' | 'review', targetId: string }} props
 */
export function ReportPanel({ targetType, targetId }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(null);
  const [note, setNote] = useState('');
  const send = useMutation({
    mutationFn: () =>
      reportContent({
        targetType,
        targetId,
        reason,
        note: note.trim() || undefined,
      }),
  });

  if (send.isSuccess) {
    return (
      <Text style={font.small} accessibilityLiveRegion="polite">
        Thanks. The Loot team will look at this {targetType}.
      </Text>
    );
  }
  if (!open) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        hitSlop={8}
        style={({ pressed }) => [styles.link, pressed && styles.pressed]}
      >
        <Ionicons name="flag-outline" size={14} color={colors.textMuted} />
        <Text style={[font.small, styles.muted]}>Report this {targetType}</Text>
      </Pressable>
    );
  }
  return (
    <View style={styles.panel}>
      <Text style={font.label}>What’s wrong with this {targetType}?</Text>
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

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  muted: { color: colors.textMuted },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    alignSelf: 'flex-start',
    paddingVertical: space.xs,
  },
  panel: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: space.md,
    gap: 2,
  },
  reasons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    marginVertical: space.sm,
  },
  actions: { gap: space.sm },
});
