/** Pure windowing decisions for the full-screen reel feed.
 *
 * Platform-grade feeds (TikTok-class) mount only a small window around the
 * active reel, warm the *next* reels' buffers before the user reaches them,
 * and keep keyboard/assistive navigation in sync with scroll position.
 * Keeping these decisions pure makes them unit-testable without a DOM.
 */

/** How many upcoming reels to keep mounted/buffered ahead of the active one. */
export const FEED_FORWARD_WINDOW = 2
/** How many previous reels to keep mounted behind the active one. */
export const FEED_BACKWARD_WINDOW = 1
/** Start fetching the next feed page when this many reels remain. */
export const FEED_PAGE_PREFETCH_REMAINING = 4

export function clampFeedIndex(index: number, length: number): number {
  if (!Number.isFinite(index) || length <= 0) return 0
  return Math.max(0, Math.min(Math.trunc(index), length - 1))
}

/** True when the reel at `index` should be mounted (real VideoCard). */
export function isWithinFeedWindow(
  index: number,
  activeIndex: number,
  length: number,
): boolean {
  if (length <= 0) return false
  const active = clampFeedIndex(activeIndex, length)
  return index >= active - FEED_BACKWARD_WINDOW && index <= active + FEED_FORWARD_WINDOW
}

/** True when the reel at `index` should warm its media buffer (not play). */
export function shouldPrecacheFeedReel(
  index: number,
  activeIndex: number,
  length: number,
  opts: { canPrecache: boolean; warmAhead: 0 | 1 | 2 },
): boolean {
  if (!opts.canPrecache || length <= 0) return false
  const active = clampFeedIndex(activeIndex, length)
  if (index <= active) return false
  return index > active && index <= active + opts.warmAhead
}

/** True when the next page should be requested before the user hits the end. */
export function shouldPrefetchFeedPage(
  activeIndex: number,
  length: number,
  hasCursor: boolean,
): boolean {
  return hasCursor && length > 0 && activeIndex >= length - FEED_PAGE_PREFETCH_REMAINING
}

export type FeedKeyAction = 'next' | 'previous' | 'mute' | 'playPause' | null

/** Map a keyboard key to a feed action. Typing in inputs must never navigate. */
export function feedKeyAction(
  key: string,
  opts: { editableTarget: boolean },
): FeedKeyAction {
  if (opts.editableTarget) return null
  switch (key) {
    case 'ArrowDown':
    case 'PageDown':
    case ' ':
      return key === ' ' ? 'playPause' : 'next'
    case 'ArrowUp':
    case 'PageUp':
      return 'previous'
    case 'm':
    case 'M':
      return 'mute'
    default:
      return null
  }
}

export function isEditableKeyTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false
  const el = target as { tagName?: string; isContentEditable?: boolean; closest?: (selector: string) => unknown }
  if (el.isContentEditable) return true
  const tag = (el.tagName ?? '').toUpperCase()
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'A') return true
  return Boolean(el.closest?.('input,textarea,select,button,a,[contenteditable="true"]'))
}
