import {
  BUSINESS_CATEGORIES,
  REGISTRATION_TYPES,
  VerificationRequestBody,
  businessFormFrom,
  categoryLabel,
  checkBusinessForm,
  getMyBusiness,
  queryKeys,
  registrationTypeLabel,
  requestVerification,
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
// Below it, the verified badge: ask with a registration number, see the review's outcome.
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

        <Verification business={business} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const NUMBER_HINTS = {
  gstin: '15 characters, like 29ABCDE1234F1Z5',
  udyam: 'Like UDYAM-KA-03-0012345',
  shop_licence: 'As printed on the licence',
  fssai: '14 digits',
};

function Verification({ business }) {
  const queryClient = useQueryClient();
  const v = business.verification;
  const status = v?.status ?? (business.verified ? 'verified' : 'unverified');
  const [form, setForm] = useState({
    registrationType: v?.registrationType ?? 'gstin',
    registrationNumber: v?.registrationNumber ?? '',
    note: '',
  });
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (value) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  async function submit() {
    const parsed = VerificationRequestBody.safeParse(form);
    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          parsed.error.issues.map((i) => [i.path.join('.'), i.message]),
        ),
      );
      setFailure(null);
      return;
    }
    setErrors({});
    setFailure(null);
    setBusy(true);
    try {
      const { business: saved } = await requestVerification(parsed.data);
      queryClient.setQueryData(queryKeys.business.mine(), { business: saved });
    } catch (err) {
      setErrors(fieldErrors(err));
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.section}>
      <Text style={font.heading}>Verified badge</Text>
      <Text style={font.small}>
        The badge shows hunters the Loot team checked your business is
        registered under this name.
      </Text>
      {status === 'verified' ? (
        <Banner text="Your business is verified ✓ Changing its name removes the badge until we check again." />
      ) : null}
      {status === 'pending' ? (
        <Banner
          text={`Waiting for review: ${registrationTypeLabel(v.registrationType)} ${v.registrationNumber}. We usually decide within two working days.`}
        />
      ) : null}
      {status === 'unverified' || status === 'rejected' ? (
        <>
          {status === 'rejected' ? (
            <Banner
              tone="error"
              text={`We couldn’t verify it: ${v.rejectReason}`}
            />
          ) : null}
          <Text style={font.label}>Registration</Text>
          <View style={styles.wrap}>
            {REGISTRATION_TYPES.map((t) => (
              <Chip
                key={t}
                label={registrationTypeLabel(t)}
                selected={form.registrationType === t}
                color={colors.pro}
                onPress={() => set('registrationType')(t)}
              />
            ))}
          </View>
          <TextField
            label={`${registrationTypeLabel(form.registrationType)} number`}
            value={form.registrationNumber}
            onChangeText={set('registrationNumber')}
            autoCapitalize="characters"
            autoCorrect={false}
            hint={NUMBER_HINTS[form.registrationType]}
            error={errors.registrationNumber}
          />
          <TextField
            label="Anything we should know (optional)"
            value={form.note}
            onChangeText={set('note')}
            multiline
            placeholder="For example, the name on the certificate if it differs"
            error={errors.note}
          />
          {failure ? <Banner tone="error" text={failure} /> : null}
          <Button
            title="Ask for verification"
            variant="secondary"
            onPress={submit}
            loading={busy}
          />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { gap: space.md, marginTop: space.xl },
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
