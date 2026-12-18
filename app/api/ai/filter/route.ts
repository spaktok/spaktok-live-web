import { generateText, Output } from 'ai'
import { PHOTOGRAPHIC_CAMERA_LOOKS as filterPresets } from '@/lib/filter-engine/photographic-filter-policy'
import { gradeRequestSchema, gradeSchema } from '@/lib/filter-engine/ai-grade'

export const maxDuration = 30

const presetGuide = filterPresets.map((preset) => `${preset.id} (${preset.category})`).join(', ')

export async function POST(request: Request) {
  const parsed = gradeRequestSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ error: 'invalid-request' }, { status: 400 })
  const { image, prompt, locale } = parsed.data

  try {
    const { output } = await generateText({
      model: 'google/gemini-3-flash',
      abortSignal: request.signal,
      output: Output.object({ schema: gradeSchema }),
      system: `You are a professional colorist, beauty retoucher and effects editor for a short-video app (like CapCut / TikTok).
Analyze the camera frame: lighting, white balance, exposure problems, skin tones, scene type, and whether a person is present.
Return corrections that make the shot look professionally graded while keeping skin natural and realistic.
Rules:
- color values are ADDITIVE corrections on top of the preset (0 = no change). Fix real problems: underexposed -> raise exposure/shadows, blown highlights -> lower highlights, color cast -> counter with temperature/tint. clarity adds local contrast (landscapes, food); keep it <= 0 for faces.
- Keep whiten, slim, eyes, jaw and nose at zero. Smooth at most 0.25. Only apply lipstick and blush on explicit request, up to 0.2. All zero without a face.
- background: "none" or "blur" only with a clear subject. Set backgroundStrength to 0 for none.
- fx must be "none", fxAmount must be 0.
- choose the presetId that best matches the scene or the user's request. Available presets: ${presetGuide}.
- summary: one short sentence describing what you changed, written in the language with code "${locale || 'en'}".`,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt ? `User request: ${prompt}` : 'Auto-enhance this shot.' },
            { type: 'image', image },
          ],
        },
      ],
    })
    return Response.json(output,{headers:{'Cache-Control':'private, no-store'}})
  } catch (error) {
    console.error('[ai-filter]', error instanceof Error ? error.name : 'unavailable')
    return Response.json({ error: 'ai-unavailable' }, { status: 502 })
  }
}
