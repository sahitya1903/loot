import {
  BUSINESS_CATEGORIES,
  businessFormFrom,
  categoryLabel,
  checkBusinessForm,
  getMyBusiness,
  queryKeys,
  updateBusiness,
} from '@loot/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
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
import { PhotoButton } from '@/components/PhotoButton';
import { Banner, Button, Chip, StateView, TextField } from '@/components/ui';
import { errorMessage, fieldErrors } from '@/lib/errors';
import { colors, font, radius, space } from '@/theme';

const isImageLink = (text) => /^https?:\/\/\S+$/.test(text.trim());

// The business profile hunters see. The username can't change; only what changed is sent.
export default function EditBusiness() {
  const business = useQuery({
    queryKey: queryKeys.business.mine(),
    queryFn: getMyBusiness,
  });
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
  return <BusinessForm business={business.data.business} />;
}

function BusinessForm({ business }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(() => businessFormFrom(business));
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (value) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  async function submit() {
    const { body, errors: found } = checkBusinessForm(form, business);
    setErrors(found);
    if (Object.keys(found).length) {
      setFailure('Check the highlighted fields.');
      return;
    }
    if (Object.keys(body).length === 0) {
      setFailure('Nothing has changed yet.');
      return;
    }
    setFailure(null);
    setBusy(true);
    try {
      await updateBusiness(body);
      await queryClient.invalidateQueries({ queryKey: ['business'] });
      router.back();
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
        <Text style={font.small}>@{business.username}</Text>
        <TextField
          label="Business name"
          value={form.businessName}
          onChangeText={set('businessName')}
          error={errors.businessName}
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

        <TextField
          label="About"
          value={form.about}
          onChangeText={set('about')}
          multiline
          placeholder="What you’re known for"
          error={errors.about}
        />

        <Text style={font.label}>Logo</Text>
        <PhotoButton
          purpose="logo"
          aspect={[1, 1]}
          title={form.logo.trim() ? 'Change logo' : 'Upload a logo'}
          onUploaded={set('logo')}
        />
        <TextField
          label="Or paste a logo link"
          value={form.logo}
          onChangeText={set('logo')}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder="https://…"
          hint="Leave empty for none."
          error={errors.logo}
        />
        {isImageLink(form.logo) ? (
          <Image source={{ uri: form.logo.trim() }} style={styles.logo} />
        ) : null}

        <Text style={font.label}>Banner</Text>
        <PhotoButton
          purpose="banner"
          aspect={[3, 1]}
          title={form.banner.trim() ? 'Change banner' : 'Upload a banner'}
          onUploaded={set('banner')}
        />
        <TextField
          label="Or paste a banner link"
          value={form.banner}
          onChangeText={set('banner')}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder="https://…"
          hint="Leave empty for none."
          error={errors.banner}
        />
        {isImageLink(form.banner) ? (
          <Image
            source={{ uri: form.banner.trim() }}
            style={styles.banner}
            contentFit="cover"
          />
        ) : null}

        {failure ? <Banner tone="error" text={failure} /> : null}
        <Button
          title="Save profile"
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
  logo: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.surfaceRaised,
  },
  banner: {
    height: 120,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceRaised,
  },
});
