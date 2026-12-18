'use client'
import {appendPage,advanceCursor} from '@/lib/native/page-window'

import { useState, useRef, useEffect, useCallback } from 'react'
import { VideoCard } from './video-card'
import { Clapperboard, Compass, RefreshCw } from 'lucide-react'
import type { Video, FeedType } from '@/lib/types'
import { summarizePlayback, type PlaybackMetric } from '@/lib/video/playback-qa'
import {parseDevicePreferences,shouldPrecacheVideo,SPAKTOK_PREFERENCES_KEY,SPAKTOK_PREFERENCES_EVENT} from '@/lib/video/user-playback-preferences'

interface VideoFeedProps {
  onUserClick: (userId: string) => void
  feedType: Extract<FeedType, 'forYou' | 'following'>
  initialVideoId?: string | null
  onCreate?: () => void
  onDiscover?: () => void
}

export function VideoFeed({ onUserClick, feedType, initialVideoId, onCreate, onDiscover }: VideoFeedProps) {
  const [activeIndex, setActiveIndex] = useState(0)
  const [preloadNext, setPreloadNext] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const [videos, setVideos] = useState<Video[]>([])
  const [isFeedLoading, setIsFeedLoading] = useState(true)
  const [revision,setRevision]=useState(0)
  const [feedError, setFeedError] = useState(false)
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [loadMoreError, setLoadMoreError] = useState(false)
  const [canPrecache, setCanPrecache] = useState(true)
  const [isVisible, setIsVisible] = useState(true)
  const [showQa, setShowQa] = useState(false)
  const [samples, setSamples] = useState<PlaybackMetric[]>([])
  const collectPlayback = useCallback((metric: PlaybackMetric) => {
    setSamples((current) => [...current.slice(-99), metric])
  }, [])
  const qaSummary = summarizePlayback(samples)

  const cursors=useRef(new Set<string>())
  const loadMoreAbortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    setShowQa(new URLSearchParams(window.location.search).get('perf') === '1')
  }, [])

  // Pause background playback and respect the viewer's data-saving preference.
  useEffect(() => {
    const connection = (navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string; addEventListener?: (type: string, callback: () => void) => void; removeEventListener?: (type: string, callback: () => void) => void }
    }).connection
    const updatePolicy = () => {
      let raw:string|null=null
      try{raw=window.localStorage.getItem(SPAKTOK_PREFERENCES_KEY)}catch{/* Disabled storage */ }
      setCanPrecache(shouldPrecacheVideo(parseDevicePreferences(raw),connection??null))
    }
    const updateVisibility = () => setIsVisible(!document.hidden)
    updatePolicy()
    updateVisibility()
    connection?.addEventListener?.('change', updatePolicy)
    document.addEventListener('visibilitychange', updateVisibility)
    window.addEventListener(SPAKTOK_PREFERENCES_EVENT,updatePolicy)
    const storageHandler=(event:StorageEvent)=>{
      if(event.key===SPAKTOK_PREFERENCES_KEY)updatePolicy()
    }
    window.addEventListener('storage',storageHandler)
    return () => {
      connection?.removeEventListener?.('change', updatePolicy)
      document.removeEventListener('visibilitychange', updateVisibility)
      window.removeEventListener(SPAKTOK_PREFERENCES_EVENT,updatePolicy)
      window.removeEventListener('storage',storageHandler)
      loadMoreAbortRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    cursors.current.clear()
    setIsFeedLoading(true)
    setFeedError(false)
    fetch(`/api/feed?limit=12&source=${feedType}${initialVideoId ? `&videoId=${encodeURIComponent(initialVideoId)}` : ''}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Feed unavailable')
        return response.json() as Promise<{ videos?: Video[]; nextCursor?: string | null }>
      })
      .then((payload) => {
        if (!Array.isArray(payload.videos)) throw new Error('invalid_feed')
        if(controller.signal.aborted)return
        setVideos(appendPage([],payload.videos))
        setNextCursor(advanceCursor(cursors.current,payload.nextCursor))
        setActiveIndex(0)
        setFeedError(false)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFeedError(true)
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsFeedLoading(false)
      })
    return () => controller.abort()
  }, [feedType, initialVideoId, revision])

  const loadMore = useCallback(async () => {
    if (loadMoreAbortRef.current || !nextCursor || isLoadingMore || loadMoreError || isFeedLoading) return
    const controller = new AbortController()
    loadMoreAbortRef.current = controller
    setIsLoadingMore(true)
    try {
      const response = await fetch(`/api/feed?limit=12&source=${feedType}&cursor=${encodeURIComponent(nextCursor)}`, {
        cache: 'no-store',
        signal: controller.signal,
      })
      if (!response.ok) throw new Error('feed_page_unavailable')
      const payload = await response.json() as { videos?: Video[]; nextCursor?: string | null }
      if (!Array.isArray(payload.videos)) throw new Error('invalid_feed_page')
      if (controller.signal.aborted) return
      const rows=payload.videos
      setVideos(current=>appendPage(current,rows))
      setNextCursor(advanceCursor(cursors.current,payload.nextCursor))
      setLoadMoreError(false)
    } catch {
      if (!controller.signal.aborted) setLoadMoreError(true)
    } finally {
      if (!controller.signal.aborted) setIsLoadingMore(false)
      if (loadMoreAbortRef.current === controller) loadMoreAbortRef.current = null
    }
  }, [feedType, nextCursor, isLoadingMore, loadMoreError, isFeedLoading])

  // Load the next page before reaching the end of the current one.
  useEffect(() => {
    if (isVisible && !isFeedLoading && nextCursor && activeIndex >= videos.length - 4) {
      void loadMore()
    }
  }, [isVisible, activeIndex, videos.length, nextCursor, isFeedLoading, loadMore])

  const updateActiveIndex = useCallback(() => {
    const container = containerRef.current
    if (!container) return
    const nextIndex = Math.round(container.scrollTop / Math.max(container.clientHeight, 1))
    setActiveIndex((current) => {
      const clamped = Math.max(0, Math.min(nextIndex, videos.length - 1))
      if (clamped !== current) setPreloadNext(false)
      return clamped
    })
  }, [videos.length])

  // Predictive pre-caching: once the active reel passes 40%, warm up the next one.
  const handleActiveProgress = useCallback((ratio: number) => {
    if (ratio >= 0.4 && canPrecache) setPreloadNext(true)
  }, [canPrecache])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let frame = 0
    const handleScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(updateActiveIndex)
    }
    container.addEventListener('scroll', handleScroll, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      container.removeEventListener('scroll', handleScroll)
    }
  }, [updateActiveIndex])

  const handleLike = async (videoId: string, liked: boolean) => {
    try {
      const response = await fetch('/api/feed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoId, liked }),
      })
      return response.ok
    } catch {
      return false
    }
  }
  const handleBookmark = async (videoId: string, bookmarked: boolean) => {
    try {
      const response = await fetch('/api/bookmarks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoId, bookmarked }),
      })
      return response.ok
    } catch {
      return false
    }
  }
  const handleFollow = async (userId: string, following: boolean) => {
    try {
      const response = await fetch('/api/follows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ followingId: userId, following }),
      })
      return response.ok
    } catch {
      return false
    }
  }
  const handleComment = (videoId: string) => console.log('[v0] opened comments', videoId)
  const handleShare = (videoId: string) => console.log('[v0] shared video', videoId)

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-y-scroll snap-y snap-mandatory overscroll-contain scrollbar-hide"
      aria-label="موجز الريلز"
    >
      {showQa && (
        <div aria-hidden="true" className="pointer-events-none fixed left-3 top-16 z-30 rounded-xl border border-white/15 bg-black/85 px-3 py-2 text-[11px] leading-relaxed text-white shadow-lg">
          <div className="font-semibold">SpakTok QA · Playback</div>
          <div>بدء التشغيل P75: {qaSummary.startupP75Ms === null ? '—' : `${qaSummary.startupP75Ms} ms`}</div>
          <div>عدد القياسات: {qaSummary.startupCount}</div>
          <div>انقطاعات التشغيل: {qaSummary.rebufferCount}</div>
          <div>إجمالي التقطّع: {qaSummary.rebufferTotalMs} ms</div>
        </div>
      )}
      {isFeedLoading && (
        <div className="flex h-full items-center justify-center px-8 text-center text-sm text-white/70" dir="rtl" role="status">
          جارٍ تحميل الخلاصة...
        </div>
      )}
      {!isFeedLoading && videos.length === 0 && (
        <div className="relative flex h-full flex-col items-center justify-center overflow-hidden px-6 text-center text-white" dir="rtl" role="status">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_34%,rgba(58,92,207,.32),transparent_50%)]"/>
          <div className="relative mb-7 flex size-24 items-center justify-center rounded-[30px] border border-[#9db6ff]/25 bg-gradient-to-br from-[#263d80] to-[#0c132c] shadow-[0_18px_60px_rgba(48,90,218,.24)]">
            <Clapperboard className="size-10 text-[#c4d3ff]"/>
          </div>
          <p className="relative text-[10px] font-bold uppercase tracking-[.23em] text-[#91aeff]">YOUR NEXT STORY STARTS HERE</p>
          <h2 className="relative mt-3 max-w-xs text-2xl font-extrabold leading-relaxed">
            {feedError?'تعذّر تحميل المحتوى':initialVideoId?'هذا الفيديو غير متاح':
              feedType==='following'?'عالمك يبدأ بمن تتابع':'المشهد الأول لم يُنشر بعد'}
          </h2>
          <p className="relative mt-3 max-w-xs text-sm leading-7 text-white/55">
            {feedError?'تأكد من اتصالك بالشبكة ثم أعد المحاولة.':
              initialVideoId?'ربما لم تتم الموافقة عليه أو أُزيل.':
              feedType==='following'?'اكتشف مبدعين جددًا، وستظهر فيديوهاتهم هنا.':
              'كن من أوائل المبدعين في SpakTok. تظهر المقاطع بعد مراجعتها.'}
          </p>
          <div className="relative mt-8 flex gap-3">
            <button type="button" onClick={onDiscover} className="rounded-2xl border border-white/15 bg-white/10 px-5 py-3 text-sm font-semibold text-white">
              <Compass className="ml-2 inline size-4"/> اكتشف
            </button>
            {!feedError&&!initialVideoId&&<button type="button" onClick={onCreate} className="rounded-2xl bg-[#8faaff] px-5 py-3 text-sm font-semibold text-[#0b1530]">
              <Clapperboard className="ml-2 inline size-4"/> إنشاء محتوى
            </button>}
            {feedError&&<button type="button" onClick={()=>setRevision(n=>n+1)} className="rounded-2xl bg-white px-5 py-3 text-sm font-semibold text-black">
              <RefreshCw className="ml-2 inline size-4"/> إعادة المحاولة
            </button>}
          </div>
        </div>
      )}
      {videos.map((video, index) => {
        const isWithinWindow = Math.abs(index - activeIndex) <= 1
        const isActive = index === activeIndex
        const shouldPrecache = isVisible && canPrecache && index === activeIndex + 1 && preloadNext
        return (
          <div key={video.id} className="h-full w-full snap-start snap-always" style={{ scrollSnapAlign: 'start' }}>
            {isWithinWindow ? (
              <VideoCard
                video={video}
                isActive={isActive && isVisible}
                shouldPrecache={shouldPrecache}
                saveData={!canPrecache}
                onProgress={isActive ? handleActiveProgress : undefined}
                onPlaybackMetric={showQa ? collectPlayback : undefined}
                onUserClick={onUserClick}
                onLike={(videoId, liked) => handleLike(videoId, liked)}
                onBookmark={(videoId, bookmarked) => handleBookmark(videoId, bookmarked)}
                onFollow={(userId, following) => handleFollow(userId, following)}
                onComment={handleComment}
                onShare={handleShare}
              />
            ) : (
              <div className="h-full w-full bg-black" aria-hidden="true" />
            )}
          </div>
        )
      })}
      {isLoadingMore && (
        <div className="pointer-events-none sticky bottom-24 mx-auto w-fit rounded-full bg-black/75 px-4 py-2 text-xs text-white/80" role="status" dir="rtl">
          جارٍ تحميل المزيد...
        </div>
      )}
      {loadMoreError && nextCursor && (
        <button type="button" className="sticky bottom-24 mx-auto block rounded-full bg-white px-4 py-2 text-xs font-semibold text-black"
          onClick={() => setLoadMoreError(false)} dir="rtl">
          تعذر تحميل المزيد — إعادة المحاولة
        </button>
      )}
    </div>
  )
}
