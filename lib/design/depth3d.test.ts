import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  DEPTH_CLASSES,
  DEPTH_PERSPECTIVE,
  DEPTH_RADIUS,
  DEPTH_SHADOW,
  DEPTH_SURFACE,
  filterOrbBackground,
} from './depth3d'

/**
 * Guard for the owner directive (2026-12-29): flat geometric chrome is
 * retired in favour of the volumetric 3D depth system, especially in
 * the filters. These tests fail if the token contract or its CSS
 * mirror in app/globals.css drifts apart.
 */

const globalsCss = readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8')

describe('3D depth design tokens', () => {
  it('defines the full elevation scale', () => {
    expect(Object.keys(DEPTH_SHADOW).sort()).toEqual(
      ['floating', 'inset', 'modal', 'pressed', 'raised', 'rest'].sort(),
    )
    for (const shadow of Object.values(DEPTH_SHADOW)) {
      // Every level is multi-layer (bevel + contact + ambient), never a
      // single flat drop shadow.
      expect(shadow.split(',').length).toBeGreaterThanOrEqual(3)
    }
  })

  it('defines volumetric surfaces and radii', () => {
    expect(DEPTH_RADIUS).toMatchObject({ sm: '14px', md: '20px', lg: '26px', xl: '32px' })
    for (const surface of Object.values(DEPTH_SURFACE)) {
      expect(surface).toContain('gradient')
    }
  })

  it('keeps the tilt rig bounded', () => {
    expect(DEPTH_PERSPECTIVE.maxTiltDeg).toBeLessThanOrEqual(12)
    expect(DEPTH_PERSPECTIVE.container).toContain('px')
  })

  it('builds volumetric orbs from any swatch colour', () => {
    const orb = filterOrbBackground('#3155ff')
    expect(orb).toContain('#3155ff')
    // Specular highlight + bottom occlusion layers wrap the base colour.
    expect(orb.split(',').length).toBeGreaterThanOrEqual(3)
    expect(orb).toContain('radial-gradient')
  })

  it('mirrors every token into globals.css', () => {
    for (const key of Object.keys(DEPTH_SHADOW)) {
      expect(globalsCss).toContain(`--depth-${key}:`)
      expect(globalsCss).toContain(`--shadow-depth-${key}:`)
    }
    for (const key of Object.keys(DEPTH_RADIUS)) {
      if (key === 'full') continue
      expect(globalsCss).toContain(`--depth-radius-${key}:`)
      expect(globalsCss).toContain(`--radius-depth-${key}:`)
    }
    for (const className of Object.values(DEPTH_CLASSES)) {
      expect(globalsCss).toContain(`.${className}`)
    }
  })

  it('honours prefers-reduced-motion for tilt and press depth', () => {
    expect(globalsCss).toContain('@media (prefers-reduced-motion: reduce)')
    expect(globalsCss).toContain('.spak-tilt')
    expect(globalsCss).toContain('.spak-pressable')
  })
})
