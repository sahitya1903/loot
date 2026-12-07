import {
  MAX_VIDEO_BYTES,
  VIDEO_MAX_SECONDS,
  getLoot,
  getMyBusiness,
  isLootEditable,
  queryKeys,
  removeLootVideo,
  updateLoot,
  uploadLootVideo,
} from '@loot/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LootForm } from '@/components/LootForm';
import { Banner, Button, StateView } from '@/components/ui';
import { errorMessage } from '@/lib/errors';
import { font, space } from '@/theme';

// The new-loot form filled in with the loot as it is; only what changed is sent.
// Below it, the loot's video: uploaded straight to Cloudflare Stream, playable once encoded.
export default function EditLoot() {
  const { id } = useLocalSearchParams();
  const queryClient = useQueryClient();
  const business = useQuery({
    queryKey: queryKeys.business.mine(),
    queryFn: getMyBusiness,
  });
  const loot = useQuery({
    queryKey: queryKeys.loot.detail(id),
    queryFn: () => getLoot({ lootId: id }),
    // Polls while Stream encodes the video, then stops.
    refetchInterval: (query) =>
      query.state.data?.loot.video?.status === 'processing' ? 5_000 : false,
  });

  if (business.isPending || loot.isPending) return <StateView loading />;
  const failed = business.error ?? loot.error;
  if (failed) {
    return (
      <StateView
        error
        message={errorMessage(failed)}
        onAction={() =>
          business.isError ? business.refetch() : loot.refetch()
        }
      />
    );
  }

  const current = loot.data.loot;
  if (current.businessId !== business.data.business.businessId) {
    return (
      <StateView
        title="Can’t edit this loot"
        message="Only the business that posted this loot can edit it."
      />
    );
  }
  if (!isLootEditable(current)) {
    return (
      <StateView
        title="Can’t edit this loot"
        message="Expired and archived loot can’t be edited. Create a new one instead."
      />
    );
  }

  return (
    <LootForm
      branches={business.data.business.branchLocations}
      loot={current}
      actions={[{ key: 'save', title: 'Save changes' }]}
      footer={<VideoSection loot={current} />}
      onSubmit={async (changes) => {
        await updateLoot({ lootId: current.id, ...changes });
        queryClient.invalidateQueries({
          queryKey: queryKeys.loot.detail(current.id),
        });
        queryClient.invalidateQueries({ queryKey: ['business'] });
        queryClient.invalidateQueries({ queryKey: ['feed'] });
        router.back();
      }}
    />
  );
}

const VIDEO_STATUS = {
  processing:
    'Getting your video ready. It shows on the loot in a minute or two.',
  ready: 'Your video plays on the loot screen.',
  failed: 'That video couldn’t be played. Try another one.',
};

function VideoSection({ loot }) {
  const queryClient = useQueryClient();
  const [problem, setProblem] = useState(null);
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.loot.detail(loot.id) });
  const upload = useMutation({
    mutationFn: (file) => uploadLootVideo({ lootId: loot.id, file }),
    onSuccess: refresh,
    onError: (err) =>
      setProblem(
        err.code === 'video_unavailable'
          ? 'Video isn’t available yet.'
          : errorMessage(err),
      ),
  });
  const remove = useMutation({
    mutationFn: () => removeLootVideo({ lootId: loot.id }),
    onSuccess: refresh,
  });

  async function pick() {
    setProblem(null);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      videoMaxDuration: VIDEO_MAX_SECONDS,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (asset.duration && asset.duration > VIDEO_MAX_SECONDS * 1000) {
      setProblem(`Pick a video up to ${VIDEO_MAX_SECONDS} seconds.`);
      return;
    }
    if (asset.fileSize && asset.fileSize > MAX_VIDEO_BYTES) {
      setProblem('Videos can be up to 200 MB.');
      return;
    }
    upload.mutate({
      uri: asset.uri,
      name: asset.fileName ?? 'video.mp4',
      type: asset.mimeType ?? 'video/mp4',
    });
  }

  const video = loot.video;
  return (
    <View style={styles.section}>
      <Text style={font.heading}>Video</Text>
      <Text style={font.small}>
        One clip up to {VIDEO_MAX_SECONDS} seconds, shown on the loot above the
        details.
      </Text>
      {video ? <Banner text={VIDEO_STATUS[video.status]} /> : null}
      {problem ? <Banner tone="error" text={problem} /> : null}
      <Button
        title={
          upload.isPending
            ? 'Uploading…'
            : video
              ? 'Replace video'
              : 'Add a video'
        }
        variant="secondary"
        onPress={pick}
        loading={upload.isPending}
      />
      {video ? (
        <Button
          title="Remove video"
          variant="secondary"
          onPress={() => remove.mutate()}
          loading={remove.isPending}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.sm, marginTop: space.xl },
});
