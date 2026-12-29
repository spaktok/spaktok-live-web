/**
 * Spaktok 3D depth design tokens — single source of truth.
 *
 * Owner directive (2026-12-29): remove flat geometric styling across the
 * whole app and replace it with volumetric 3D depth specifications,
 * especially in the filters. This module is the contract every surface
 * consumes; `app/globals.css` mirrors these values as CSS variables so
 * Tailwind utilities (`shadow-depth-*`, `rounded-depth-*`) and plain
 * classes (`spak-depth-*`) resolve to the same numbers.
 *
 * Depth model (elevation scale, neumorphic-volumetric hybrid):
 *  - level 0 `flat`     : media itself (video/camera canvas) — no chrome
 *  - level 1 `inset`    : sunken wells (inputs, tracks, search fields)
 *  - level 2 `rest`     : resting cards, chips, icon buttons
 *  - level 3 `raised`   : primary buttons, active filter tiles, FABs
 *  - level 4 `floating` : sheets, trays, bottom bar, popovers
 *  - level 5 `modal`    : dialogs over a dimmed, blurred world
 *
 * Every level stacks: a top highlight bevel (light from above), a soft
 * contact shadow, and a wide ambient occlusion — never a single flat
 * drop shadow or a hard 1px geometric border alone.
 */

export const DEPTH_RADIUS = {
  /** Sunken small controls: inputs, badges, mini chips. */
  sm: '14px',
  /** Resting cards, tiles, buttons. */
  md: '20px',
  /** Sheets, trays, large cards. */
  lg: '26px',
  /** Full-bleed sheets / hero surfaces. */
  xl: '32px',
  /** Pills and circular controls stay fully round. */
  full: '999px',
} as const

export type DepthRadiusToken = keyof typeof DEPTH_RADIUS

/** Multi-layer volumetric shadows: highlight bevel + contact + ambient. */
export const DEPTH_SHADOW = {
  inset:
    'inset 0 2px 6px rgba(0,0,0,.55), inset 0 -1px 0 rgba(255,255,255,.06), inset 0 0 0 1px rgba(0,0,0,.35)',
  rest:
    'inset 0 1px 0 rgba(255,255,255,.10), inset 0 -1px 0 rgba(0,0,0,.35), 0 1px 2px rgba(0,0,0,.45), 0 10px 24px rgba(0,0,0,.35)',
  raised:
    'inset 0 1px 0 rgba(255,255,255,.22), inset 0 -2px 4px rgba(0,0,0,.28), 0 2px 4px rgba(0,0,0,.5), 0 14px 32px rgba(0,0,0,.45)',
  floating:
    'inset 0 1px 0 rgba(255,255,255,.14), 0 4px 8px rgba(0,0,0,.5), 0 24px 56px rgba(0,0,0,.55)',
  modal:
    'inset 0 1px 0 rgba(255,255,255,.16), 0 8px 16px rgba(0,0,0,.55), 0 40px 90px rgba(0,0,0,.65)',
  /** Pressed state: the surface sinks toward the viewer plane. */
  pressed:
    'inset 0 2px 8px rgba(0,0,0,.6), inset 0 -1px 0 rgba(255,255,255,.08), 0 1px 2px rgba(0,0,0,.4)',
} as const

export type DepthShadowToken = keyof typeof DEPTH_SHADOW

/**
 * Volumetric surface fills: layered gradients that fake a light source
 * from the top-left, replacing flat solid fills and flat 2-stop
 * `bg-gradient-to-*` washes on chrome.
 */
export const DEPTH_SURFACE = {
  /** Resting card glass with a top-left light falloff. */
  card:
    'linear-gradient(145deg, rgba(255,255,255,.09), rgba(255,255,255,.03) 38%, rgba(0,0,0,.18) 100%)',
  /** Sunken well (inputs/tracks): darker core, light catching the lower lip. */
  well:
    'linear-gradient(180deg, rgba(0,0,0,.42), rgba(0,0,0,.22) 55%, rgba(255,255,255,.05))',
  /** Raised primary surface (buttons, active tiles). */
  raised:
    'linear-gradient(160deg, rgba(255,255,255,.16), rgba(255,255,255,.05) 45%, rgba(0,0,0,.16))',
  /** Floating sheet over media. */
  sheet:
    'linear-gradient(165deg, rgba(30,38,62,.92), rgba(10,14,28,.94) 60%, rgba(5,7,14,.96))',
} as const

export type DepthSurfaceToken = keyof typeof DEPTH_SURFACE

/** Perspective rig shared by tilting filter tiles and story rings. */
export const DEPTH_PERSPECTIVE = {
  /** Container perspective for hover-tilt groups. */
  container: '900px',
  /** Degrees of tilt applied by pointer-tracking filter tiles. */
  maxTiltDeg: 10,
  /** Spring-back transition for tilt release. */
  spring: 'transform .45s cubic-bezier(.22,1.4,.36,1)',
} as const

/**
 * Filter swatches become miniature volumetric orbs: the preset colour
 * is lit from the top-left with a specular highlight and a bottom
 * occlusion, so a flat colour chip reads as a small 3D sphere.
 * Returns a CSS `background` value for a given preset swatch colour.
 */
export function filterOrbBackground(swatch: string): string {
  return [
    'radial-gradient(circle at 32% 28%, rgba(255,255,255,.85) 0%, rgba(255,255,255,.28) 18%, rgba(255,255,255,0) 42%)',
    `radial-gradient(circle at 50% 118%, rgba(0,0,0,.5) 0%, rgba(0,0,0,0) 55%)`,
    `radial-gradient(circle at 50% 50%, ${swatch} 0%, ${swatch} 100%)`,
  ].join(', ')
}

/** Class names for the depth utilities defined in globals.css. */
export const DEPTH_CLASSES = {
  inset: 'spak-depth-inset',
  rest: 'spak-depth-rest',
  raised: 'spak-depth-raised',
  floating: 'spak-depth-floating',
  modal: 'spak-depth-modal',
  orb: 'spak-orb',
  pressable: 'spak-pressable',
  tiltGroup: 'spak-tilt-group',
  tilt: 'spak-tilt',
} as const
