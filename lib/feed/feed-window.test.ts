import {describe,expect,it} from 'vitest'
import {
 clampFeedIndex,feedKeyAction,isEditableKeyTarget,isWithinFeedWindow,
 shouldPrecacheFeedReel,shouldPrefetchFeedPage,
} from './feed-window'

describe('feed mount window',()=>{
 it('mounts one behind and two ahead of the active reel',()=>{
  expect(isWithinFeedWindow(0,0,12)).toBe(true)
  expect(isWithinFeedWindow(1,0,12)).toBe(true)
  expect(isWithinFeedWindow(2,0,12)).toBe(true)
  expect(isWithinFeedWindow(3,0,12)).toBe(false)
  expect(isWithinFeedWindow(4,5,12)).toBe(true)
  expect(isWithinFeedWindow(3,5,12)).toBe(false)
  expect(isWithinFeedWindow(7,5,12)).toBe(true)
  expect(isWithinFeedWindow(8,5,12)).toBe(false)
 })
 it('clamps safely for empty and out-of-range indexes',()=>{
  expect(isWithinFeedWindow(0,0,0)).toBe(false)
  expect(clampFeedIndex(99,5)).toBe(4)
  expect(clampFeedIndex(-3,5)).toBe(0)
  expect(clampFeedIndex(Number.NaN,5)).toBe(0)
  expect(clampFeedIndex(2,0)).toBe(0)
 })
})

describe('feed precache policy',()=>{
 it('never warms media when precaching is disabled (data saver / slow link)',()=>{
  expect(shouldPrecacheFeedReel(1,0,12,{canPrecache:false,warmAhead:2})).toBe(false)
 })
 it('warms the next reel immediately and the second-next only after the progress gate',()=>{
  expect(shouldPrecacheFeedReel(1,0,12,{canPrecache:true,warmAhead:1})).toBe(true)
  expect(shouldPrecacheFeedReel(2,0,12,{canPrecache:true,warmAhead:1})).toBe(false)
  expect(shouldPrecacheFeedReel(2,0,12,{canPrecache:true,warmAhead:2})).toBe(true)
  expect(shouldPrecacheFeedReel(3,0,12,{canPrecache:true,warmAhead:2})).toBe(false)
 })
 it('never warms the active or previous reels',()=>{
  expect(shouldPrecacheFeedReel(0,0,12,{canPrecache:true,warmAhead:2})).toBe(false)
  expect(shouldPrecacheFeedReel(4,5,12,{canPrecache:true,warmAhead:2})).toBe(false)
 })
})

describe('feed page prefetch',()=>{
 it('prefetches when four reels remain and stops without a cursor',()=>{
  expect(shouldPrefetchFeedPage(8,12,true)).toBe(true)
  expect(shouldPrefetchFeedPage(7,12,true)).toBe(false)
  expect(shouldPrefetchFeedPage(11,12,false)).toBe(false)
  expect(shouldPrefetchFeedPage(0,0,true)).toBe(false)
 })
})

describe('feed keyboard navigation',()=>{
 it('maps arrows, page keys, space and m',()=>{
  const opts={editableTarget:false}
  expect(feedKeyAction('ArrowDown',opts)).toBe('next')
  expect(feedKeyAction('PageDown',opts)).toBe('next')
  expect(feedKeyAction('ArrowUp',opts)).toBe('previous')
  expect(feedKeyAction('PageUp',opts)).toBe('previous')
  expect(feedKeyAction(' ',opts)).toBe('playPause')
  expect(feedKeyAction('m',opts)).toBe('mute')
  expect(feedKeyAction('x',opts)).toBeNull()
 })
 it('never navigates while the user is typing',()=>{
  expect(feedKeyAction('ArrowDown',{editableTarget:true})).toBeNull()
  expect(feedKeyAction('m',{editableTarget:true})).toBeNull()
  const target=(value:Record<string,unknown>)=>value as unknown as EventTarget
  expect(isEditableKeyTarget(target({tagName:'INPUT'}))).toBe(true)
  expect(isEditableKeyTarget(target({tagName:'TEXTAREA'}))).toBe(true)
  expect(isEditableKeyTarget(target({tagName:'SELECT'}))).toBe(true)
  expect(isEditableKeyTarget(target({tagName:'BUTTON'}))).toBe(true)
  expect(isEditableKeyTarget(target({tagName:'DIV',isContentEditable:true}))).toBe(true)
  expect(isEditableKeyTarget(target({tagName:'DIV',isContentEditable:false}))).toBe(false)
  expect(isEditableKeyTarget(null)).toBe(false)
 })
})
