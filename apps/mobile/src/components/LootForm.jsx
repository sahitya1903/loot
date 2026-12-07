import {
  EXPIRY_PRESETS,
  LOOT_CATEGORIES,
  categoryLabel,
  checkLootForm,
  emptyLootForm,
  lootFormFrom,
} from '@loot/shared';
import { Image } from 'expo-image';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { PhotoButton } from '@/components/PhotoButton';
import { Banner, Button, Chip, TextField } from '@/components/ui';
import { errorMessage, fieldErrors } from '@/lib/errors';
import { colors, font, radius, space } from '@/theme';

/**
 * The loot form behind New loot and Edit loot. checkLootForm (from @loot/shared) checks it the way
 * the API will and builds the body: the whole loot when creating, only the changes when editing.
 * `actions[0]` is the main button; `onSubmit(body, actionKey)` throws to show an error.
 * @param {{
 *   branches: import('@loot/shared').BranchLocation[],
 *   loot?: import('@loot/shared').Loot,
 *   actions: { key: string, title: string }[],
 *   onSubmit: (body: object, actionKey: string) => Promise<void>,
 *   footer?: import('react').ReactNode,
 * }} props `footer` scrolls below the buttons (Edit loot puts the video there)
 */
export function LootForm({ branches, loot, actions, onSubmit, footer }) {
  const [form, setForm] = useState(() =>
    loot ? lootFormFrom(loot) : emptyLootForm(branches[0]?.branchId ?? null),
  );
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState(null);
  const [busy, setBusy] = useState(null);
  const set = (key) => (value) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  async function submit(action) {
    // Worked out on submit, so "3 hours" means 3 hours from now.
    const { body, errors: found } = checkLootForm(form, { loot });
    if (Object.keys(found).length) {
      setErrors(found);
      setFailure('Check the highlighted fields.');
      return;
    }
    if (loot && Object.keys(body).length === 0) {
      setErrors({});
      setFailure('Nothing has changed yet.');
      return;
    }
    setErrors({});
    setFailure(null);
    setBusy(action);
    try {
      await onSubmit(body, action);
    } catch (err) {
      setErrors(fieldErrors(err));
      setFailure(errorMessage(err));
      setBusy(null);
    }
  }

  const keepLabel = loot
    ? `Keep (ends ${new Date(loot.expiryAt).toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })})`
    : null;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <TextField
          label="Title"
          value={form.title}
          onChangeText={set('title')}
          placeholder="Buy 1 Get 1 cold brew"
          error={errors.title}
        />
        <TextField
          label="Offer headline"
          value={form.offerText}
          onChangeText={set('offerText')}
          placeholder="Buy 1 Get 1 · 40% off · Free entry"
          error={errors.offerText}
        />
        <View style={styles.row}>
          <TextField
            style={styles.half}
            label="Original price (₹)"
            value={form.originalPrice}
            onChangeText={set('originalPrice')}
            keyboardType="numeric"
            error={errors.originalPrice}
          />
          <TextField
            style={styles.half}
            label="Offer price (₹)"
            value={form.offerPrice}
            onChangeText={set('offerPrice')}
            keyboardType="numeric"
            error={errors.offerPrice}
          />
        </View>
        <TextField
          label="How many?"
          value={form.totalQuantity}
          onChangeText={set('totalQuantity')}
          keyboardType="number-pad"
          placeholder="Leave empty for unlimited"
          error={errors.totalQuantity}
          hint={loot ? `${loot.claimCount} claimed so far.` : undefined}
        />

        <Text style={font.label}>Ends in</Text>
        <View style={styles.wrap}>
          {keepLabel ? (
            <Chip
              label={keepLabel}
              selected={form.expiry === null}
              color={colors.pro}
              onPress={() => set('expiry')(null)}
            />
          ) : null}
          {EXPIRY_PRESETS.map((p) => (
            <Chip
              key={p.label}
              label={p.label}
              selected={form.expiry === p.label}
              color={colors.pro}
              onPress={() => set('expiry')(p.label)}
            />
          ))}
        </View>
        {errors.expiryAt ? (
          <Text style={styles.error}>{errors.expiryAt}</Text>
        ) : null}

        <Text style={font.label}>Category</Text>
        <View style={styles.wrap}>
          {LOOT_CATEGORIES.map((c) => (
            <Chip
              key={c}
              label={categoryLabel(c)}
              selected={form.category === c}
              color={colors.pro}
              onPress={() => set('category')(c)}
            />
          ))}
        </View>
        {errors.category ? (
          <Text style={styles.error}>Pick a category</Text>
        ) : null}

        {branches.length > 1 ? (
          <>
            <Text style={font.label}>Branch</Text>
            <View style={styles.wrap}>
              {branches.map((b) => (
                <Chip
                  key={b.branchId}
                  label={b.name}
                  selected={form.branchId === b.branchId}
                  color={colors.pro}
                  onPress={() => set('branchId')(b.branchId)}
                />
              ))}
            </View>
          </>
        ) : (
          <Text style={font.small}>At {branches[0]?.name}</Text>
        )}

        <Text style={font.label}>Photo</Text>
        <PhotoButton
          purpose="loot"
          aspect={[4, 5]}
          title={form.imageUrl.trim() ? 'Change photo' : 'Upload a photo'}
          onUploaded={set('imageUrl')}
        />
        <TextField
          label="Or paste a photo link"
          value={form.imageUrl}
          onChangeText={set('imageUrl')}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder="https://…"
          hint="An https image link."
          error={errors['media.0.url']}
        />
        {/^https?:\/\/\S+$/.test(form.imageUrl.trim()) ? (
          <Image
            source={{ uri: form.imageUrl.trim() }}
            style={styles.preview}
            contentFit="cover"
          />
        ) : null}

        <TextField
          label="Details"
          value={form.description}
          onChangeText={set('description')}
          multiline
          placeholder="What do people get, and how do they redeem it?"
          error={errors.description}
        />
        <TextField
          label="Terms (optional)"
          value={form.terms}
          onChangeText={set('terms')}
          multiline
          error={errors.terms}
        />

        {failure ? <Banner tone="error" text={failure} /> : null}
        {actions.map((a, i) => (
          <Button
            key={a.key}
            title={a.title}
            variant={i === 0 ? 'pro' : 'secondary'}
            onPress={() => submit(a.key)}
            loading={busy === a.key}
            disabled={Boolean(busy)}
          />
        ))}
        {footer}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  row: { flexDirection: 'row', gap: space.md },
  half: { flex: 1 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  error: { color: colors.danger, fontSize: 13 },
  preview: {
    height: 180,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceRaised,
  },
});
