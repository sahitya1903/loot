import {
  BUSINESS_CATEGORIES,
  OnboardBusinessBody,
  categoryLabel,
  checkBranchForm,
  emptyBranchForm,
  onboardBusiness,
} from '@loot/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BranchFields } from '@/components/BranchFields';
import { Banner, Button, Chip, TextField } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errorMessage, fieldErrors } from '@/lib/errors';
import { useFeedLocation } from '@/lib/location';
import { colors, font, space } from '@/theme';

/** zod issues → { 'branch.address': 'message' } */
function issuesToFields(issues) {
  return Object.fromEntries(
    issues.map((issue) => [issue.path.join('.'), issue.message]),
  );
}

/** { 'branch.name': m } → { name: m }, for BranchFields. */
function branchErrors(errors) {
  return Object.fromEntries(
    Object.entries(errors)
      .filter(([key]) => key.startsWith('branch.'))
      .map(([key, message]) => [key.slice('branch.'.length), message]),
  );
}

export default function Onboard() {
  const { refreshUser } = useAuth();
  const { location } = useFeedLocation();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    businessName: '',
    username: '',
    category: null,
  });
  const [branch, setBranch] = useState(() =>
    emptyBranchForm(location ? { ...location } : null),
  );
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (value) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  async function submit() {
    const body = {
      businessName: form.businessName,
      username: form.username,
      category: form.category ?? undefined,
      branch: checkBranchForm(branch).body,
    };
    const parsed = OnboardBusinessBody.safeParse(body);
    if (!parsed.success) {
      setErrors(issuesToFields(parsed.error.issues));
      return;
    }
    setErrors({});
    setFailure(null);
    setBusy(true);
    try {
      await onboardBusiness(parsed.data);
      await refreshUser();
      queryClient.invalidateQueries({ queryKey: ['business'] });
      router.replace('/business');
    } catch (err) {
      setErrors(fieldErrors(err));
      setFailure(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Banner text="Business accounts post loot and redeem codes. They can’t claim loot themselves." />

        <TextField
          label="Business name"
          value={form.businessName}
          onChangeText={set('businessName')}
          error={errors.businessName}
        />
        <TextField
          label="Username"
          value={form.username}
          onChangeText={(text) => set('username')(text.toLowerCase())}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="brewlab"
          error={errors.username}
          hint="Letters, numbers, dots and underscores."
        />

        <Text style={font.label}>Category</Text>
        <View style={styles.wrap}>
          {BUSINESS_CATEGORIES.map((c) => (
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

        <Text style={[font.heading, styles.section]}>Your first location</Text>
        <BranchFields
          value={branch}
          onChange={setBranch}
          errors={branchErrors(errors)}
        />

        {failure ? <Banner tone="error" text={failure} /> : null}
        <Button
          title="Create business"
          variant="pro"
          onPress={submit}
          loading={busy}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  section: { marginTop: space.md },
  error: { color: colors.danger, fontSize: 13 },
});
