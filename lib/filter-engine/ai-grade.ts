import { z } from 'zod'
import { neutralBeauty, neutralColor, neutralFaceFx, type StudioState } from './params'

import { PHOTO_LOOK_IDS,safePhotoLook } from './photographic-filter-policy'

const unit = z.number().min(-1).max(1)
const positive = z.number().min(0).max(1)

export const gradeSchema = z.object({
  presetId: z.enum(PHOTO_LOOK_IDS),
  intensity: positive,
  color: z.object({
    exposure: unit,
    contrast: unit,
    saturation: unit,
    vibrance: unit,
    temperature: unit,
    tint: unit,
    highlights: unit,
    shadows: unit,
    clarity: unit,
    sharpen: positive,
  }),
  beauty: z.object({
    smooth: positive,
    whiten: positive,
    slim: positive,
    eyes: positive,
    jaw: positive,
    nose: positive,
    lipstick: positive,
    blush: positive,
  }),
  background: z.enum(['none','blur']),
  backgroundStrength: positive,
  fx: z.literal('none'),
  fxAmount: positive,
  summary: z.string().max(140),
})

export type Grade = z.infer<typeof gradeSchema>

export const gradeRequestSchema = z.object({
  image: z.string().startsWith('data:image/').max(1_500_000),
  prompt: z.string().max(300).optional(),
  locale: z.string().max(16).optional(),
})

export function gradeToState(grade: Grade): StudioState {
  return {
    presetId: safePhotoLook(grade.presetId),
    intensity: grade.intensity,
    color: { ...neutralColor, ...grade.color },
    beauty: {
      ...neutralBeauty,
      smooth: Math.min(.25,grade.beauty.smooth),
      lipstick: Math.min(.2,grade.beauty.lipstick),
      blush: Math.min(.2,grade.beauty.blush),
    },
    face: { ...neutralFaceFx },
    effects: {
      background: grade.backgroundStrength > 0 && grade.background==='blur' ? 'blur' : 'none',
      backgroundBlur: grade.backgroundStrength,
      fx: 'none',
      fxAmount: 0,
    },
  }
}
