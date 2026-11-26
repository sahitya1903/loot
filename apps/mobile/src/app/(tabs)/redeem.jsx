import { RedeemBody, codeFromQrPayload, redeemCode } from '@loot/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Banner, Button, TextField } from '@/components/ui';
import { errorMessage } from '@/lib/errors';
import { colors, font, radius, space } from '@/theme';

export default function Redeem() {
  const queryClient = useQueryClient();
  const [code, setCode] = useState('');
  const valid = RedeemBody.safeParse({ code }).success;
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [scanProblem, setScanProblem] = useState(null);
  // The camera reports a code on every frame it's in view: act on the first one only.
  const handled = useRef(false);

  // Only one camera preview may run at a time: close it whenever the tab loses focus.
  useFocusEffect(useCallback(() => () => setScanning(false), []));

  const redeem = useMutation({
    mutationFn: (value) => redeemCode({ code: value }),
    onSuccess: () => {
      setCode('');
      queryClient.invalidateQueries({ queryKey: ['business'] });
    },
  });

  async function startScan() {
    setScanProblem(null);
    redeem.reset();
    let granted = permission?.granted;
    if (!granted) granted = (await requestPermission()).granted;
    if (!granted) {
      setScanProblem('camera');
      return;
    }
    handled.current = false;
    setScanning(true);
  }

  function onScanned({ data }) {
    if (handled.current) return;
    const scanned = codeFromQrPayload(data);
    if (!scanned) {
      setScanProblem('not_loot');
      return;
    }
    handled.current = true;
    setScanning(false);
    setScanProblem(null);
    setCode(scanned);
    redeem.mutate(scanned);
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
        <Text style={font.heading}>Redeem a code</Text>
        <Text style={[font.body, styles.muted]}>
          Scan the QR code on the customer’s screen, or type the code under it.
          Each code works once, only at your business.
        </Text>

        {scanning ? (
          <View style={styles.scanner}>
            <CameraView
              style={styles.camera}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={onScanned}
            />
            <Text style={[font.small, styles.center]}>
              {scanProblem === 'not_loot'
                ? 'That isn’t a Loot code. Point at the QR on the customer’s claim.'
                : 'Point the camera at the QR code.'}
            </Text>
            <Button
              title="Cancel"
              variant="secondary"
              onPress={() => setScanning(false)}
            />
          </View>
        ) : (
          <Button title="Scan QR code" variant="pro" onPress={startScan} />
        )}
        {scanProblem === 'camera' ? (
          <View style={styles.problem}>
            <Banner
              tone="error"
              text={
                permission?.canAskAgain === false
                  ? 'Camera access is off for Loot. Turn it on in Settings, or type the code.'
                  : 'Loot needs the camera to scan codes. You can type the code instead.'
              }
            />
            {permission?.canAskAgain === false ? (
              <Button
                title="Open Settings"
                variant="secondary"
                onPress={() => Linking.openSettings()}
              />
            ) : null}
          </View>
        ) : null}

        <TextField
          label="Code"
          value={code}
          onChangeText={(text) => {
            setCode(text.toUpperCase());
            if (redeem.isSuccess || redeem.isError) redeem.reset();
          }}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder="LOOT-7Q3XAB"
          onSubmitEditing={() => valid && redeem.mutate(code)}
        />
        <Button
          title="Redeem"
          variant="pro"
          onPress={() => redeem.mutate(code)}
          loading={redeem.isPending}
          disabled={!valid}
        />

        {redeem.isError ? (
          <Banner tone="error" text={errorMessage(redeem.error)} />
        ) : null}
        {redeem.isSuccess ? (
          <View style={styles.success}>
            <Text style={styles.successTitle}>✓ Redeemed</Text>
            <Text style={font.body}>{redeem.data.loot.title}</Text>
            <Text style={styles.code}>{redeem.data.redemption.code}</Text>
            <Text style={font.small}>
              {redeem.data.loot.offerText ?? ''} · {redeem.data.loot.claimCount}{' '}
              claimed so far
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: space.lg, gap: space.md },
  muted: { color: colors.textMuted },
  center: { textAlign: 'center' },
  scanner: { gap: space.sm },
  camera: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  problem: { gap: space.sm },
  success: {
    backgroundColor: 'rgba(46,204,113,0.12)',
    borderColor: colors.success,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.xs,
    alignItems: 'center',
  },
  successTitle: { color: colors.success, fontWeight: '900', fontSize: 22 },
  code: {
    color: colors.text,
    fontWeight: '900',
    fontSize: 20,
    letterSpacing: 2,
  },
});
