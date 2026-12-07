'use client'

// Edit loot: the create form filled in with the loot as it is, sending only what changed.
// Drafts and live loot can be edited; expired and archived loot can't.
// Below it, the loot's video: uploaded straight to Cloudflare Stream, playable once encoded.

import { useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { isLootEditable } from '@loot/shared/models'
import { MAX_VIDEO_BYTES, VIDEO_MAX_SECONDS } from '@loot/shared/schemas'
import {
  getLoot,
  getMyBusiness,
  queryKeys,
  removeLootVideo,
  updateLoot,
  uploadLootVideo,
} from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import { useLoot } from '@/hooks/use-loot'
import { LootForm } from '@/components/pro/LootForm'
import { SetUpBusinessPrompt, primaryButton, secondaryButton } from '@/components/pro/form'

export default function EditLootPage() {
  const { id } = useParams()
  const businessId = useAuthStore((s) => s.profile?.businessId)
  const business = useQuery({
    queryKey: queryKeys.business.mine(),
    queryFn: getMyBusiness,
    enabled: !!businessId,
  })
  const loot = useLoot(businessId ? id : null)

  if (!businessId) return <SetUpBusinessPrompt title="Edit loot" />
  if (business.isPending || loot.isPending) {
    return <div className="h-96 max-w-xl animate-pulse rounded-2xl bg-white/5" />
  }
  if (business.isError || loot.isError) {
    return (
      <div className="max-w-xl space-y-3 text-sm text-white/65">
        <p>Couldn&apos;t load this loot.</p>
        <button
          type="button"
          onClick={() => (business.isError ? business.refetch() : loot.refetch())}
          className={secondaryButton}
        >
          Try again
        </button>
      </div>
    )
  }

  const current = loot.data.loot
  if (current.businessId !== businessId || !isLootEditable(current)) {
    return (
      <div className="max-w-xl space-y-4">
        <h1 className="text-2xl font-bold text-white">Edit loot</h1>
        <p className="text-sm text-white/65">
          {current.businessId !== businessId
            ? 'Only the business that posted this loot can edit it.'
            : "Expired and archived loot can't be edited. Create a new one instead."}
        </p>
        <Link href="/pro/dashboard" className={primaryButton}>
          My loot
        </Link>
      </div>
    )
  }

  return (
    <div className="max-w-xl space-y-10">
      <EditForm current={current} branches={business.data.business.branchLocations} />
      <VideoSection lootId={current.id} />
    </div>
  )
}

function EditForm({ current, branches }) {
  const router = useRouter()
  const qc = useQueryClient()
  return (
    <LootForm
      heading="Edit loot"
      intro={
        current.status === 'draft'
          ? 'Changes save to the draft. Publish it from My loot.'
          : 'Changes show in feeds straight away. Codes already issued stay valid.'
      }
      branches={branches}
      loot={current}
      actions={[{ key: 'save', label: 'Save changes' }]}
      onSubmit={async (changes) => {
        await updateLoot({ lootId: current.id, ...changes })
        qc.invalidateQueries({ queryKey: queryKeys.loot.detail(current.id) })
        qc.invalidateQueries({ queryKey: ['business'] })
        qc.invalidateQueries({ queryKey: ['feed'] })
        router.replace(`/loot/${current.id}`)
      }}
    />
  )
}

const VIDEO_STATUS = {
  processing: 'Getting your video ready. It shows on the loot page in a minute or two.',
  failed: "That video couldn't be played. Try another file.",
}

function VideoSection({ lootId }) {
  const qc = useQueryClient()
  const [error, setError] = useState(null)
  // Polls while Stream encodes, then stops.
  const loot = useQuery({
    queryKey: queryKeys.loot.detail(lootId),
    queryFn: () => getLoot({ lootId }),
    refetchInterval: (query) =>
      query.state.data?.loot.video?.status === 'processing' ? 5_000 : false,
  })
  const video = loot.data?.loot.video
  const refresh = () => qc.invalidateQueries({ queryKey: queryKeys.loot.detail(lootId) })
  const upload = useMutation({
    mutationFn: (file) => uploadLootVideo({ lootId, file }),
    onSuccess: refresh,
    onError: (err) =>
      setError(
        err.code === 'video_unavailable'
          ? "Video isn't available yet."
          : (err.message ?? 'The video didn’t upload. Try again.')
      ),
  })
  const remove = useMutation({
    mutationFn: () => removeLootVideo({ lootId }),
    onSuccess: refresh,
  })

  const pick = (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > MAX_VIDEO_BYTES) {
      setError('Videos can be up to 200 MB.')
      return
    }
    setError(null)
    upload.mutate(file)
  }

  return (
    <section aria-labelledby="video" className="space-y-3">
      <header className="space-y-1">
        <h2 id="video" className="text-lg font-bold text-white">
          Video
        </h2>
        <p className="text-sm text-white/55">
          One clip up to {VIDEO_MAX_SECONDS} seconds, shown on the loot page above the details.
        </p>
      </header>

      {video?.status === 'ready' && (
        <div className="aspect-video overflow-hidden rounded-xl bg-black">
          <iframe
            src={video.iframeUrl}
            title="Your loot's video"
            allow="accelerometer; gyroscope; encrypted-media; picture-in-picture"
            allowFullScreen
            className="h-full w-full border-0"
          />
        </div>
      )}
      {VIDEO_STATUS[video?.status] && (
        <p role="status" className="text-sm text-white/70">
          {VIDEO_STATUS[video.status]}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <label className={`${secondaryButton} cursor-pointer`}>
          {upload.isPending && <Loader2 size={16} className="animate-spin" aria-hidden />}
          {upload.isPending ? 'Uploading…' : video ? 'Replace video' : 'Add a video'}
          <input
            type="file"
            accept="video/*"
            onChange={pick}
            disabled={upload.isPending}
            className="sr-only"
          />
        </label>
        {video && (
          <button
            type="button"
            onClick={() => remove.mutate()}
            disabled={remove.isPending}
            className={secondaryButton}
          >
            Remove video
          </button>
        )}
      </div>
    </section>
  )
}
