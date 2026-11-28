import {
  MAX_UPLOAD_BYTES,
  UPLOAD_CONTENT_TYPES,
  uploadPhoto,
} from '@loot/shared';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Button } from '@/components/ui';
import { errorMessage } from '@/lib/errors';
import { colors } from '@/theme';

/**
 * Picks a photo from the library, crops it to `aspect`, uploads it and hands back its https URL.
 * @param {{ purpose: 'loot' | 'logo' | 'banner', aspect: [number, number], title?: string,
 *   onUploaded: (url: string) => void | Promise<void> }} props `onUploaded` may save the URL; its errors show here.
 */
export function PhotoButton({
  purpose,
  aspect,
  title = 'Upload a photo',
  onUploaded,
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);

  async function pick() {
    setProblem(null);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect,
      quality: 0.7,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    setBusy(true);
    try {
      const body = await (await fetch(asset.uri)).blob();
      const contentType = asset.mimeType ?? body.type;
      if (!UPLOAD_CONTENT_TYPES.includes(contentType)) {
        setProblem('Pick a JPEG, PNG or WebP photo.');
        return;
      }
      if (body.size > MAX_UPLOAD_BYTES) {
        setProblem('That photo is over 5 MB. Pick a smaller one.');
        return;
      }
      await onUploaded(
        await uploadPhoto({ purpose, body, contentType, size: body.size }),
      );
    } catch (err) {
      setProblem(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button title={title} variant="secondary" onPress={pick} loading={busy} />
      {problem ? <Text style={styles.error}>{problem}</Text> : null}
    </>
  );
}

const styles = StyleSheet.create({
  error: { color: colors.danger, fontSize: 13 },
});
