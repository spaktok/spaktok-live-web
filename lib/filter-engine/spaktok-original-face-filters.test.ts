import {describe,expect,it} from 'vitest'
import {faceFxCatalog} from './params'
import {getFaceRealityEffect} from './reality-effect-manifest'
import {face3DPresets,isFace3DId} from './face3d'
import {isPhotorealSurfaceId} from './reality-precision-face-mask'
import {SPAKTOK_ORIGINAL_FACE_FINISHES,getOriginalFaceFinish,SPAKTOK_ORIGINAL_PACK_INFO} from './spaktok-original-face-filters'
import {LIVE_FILTER_IMPORT_BUDGET,reviewLiveFilterImport} from './spaktok-live-filter-import-qa'
import type {StudioGlbAudit} from './reality-production-glb-audit'
const valid:StudioGlbAudit={
 valid:true,selfContained:true,triangles:8000,materials:1,meshCount:1,
 primitives:1,textures:1,hasUV:true,hasNormals:true,hasPBR:true,
 rigTargets:0,animations:0,skins:0,requiredExtensions:[],warnings:[],
}
const candidate={
 fileBytes:2*1024*1024,glb:valid,
 textureFiles:[{bytes:200*1024,width:512,height:512}],
 license:{status:'original',source:'Spaktok Studio',evidence:'Original by Spaktok'},
} as const
describe('rights-safe mobile original filter pack',()=>{
 it('contains the original PBR face presets without external downloads',()=>{
  // Count tied to the source catalog (grew 12 -> 20 finishes).
  expect(SPAKTOK_ORIGINAL_FACE_FINISHES.length).toBeGreaterThanOrEqual(12)
  expect(SPAKTOK_ORIGINAL_PACK_INFO.remoteGlbDownloads).toBe(0)
  expect(SPAKTOK_ORIGINAL_PACK_INFO.deviceCertified).toBe(false)
  expect(new Set(SPAKTOK_ORIGINAL_FACE_FINISHES.map(x=>x.id)).size)
   .toBe(SPAKTOK_ORIGINAL_FACE_FINISHES.length)
  for(const look of SPAKTOK_ORIGINAL_FACE_FINISHES){
   expect(getOriginalFaceFinish(look.id)).toBe(look)
   expect(look.id.startsWith('3d-premium-')).toBe(true)
   for(const value of [
    look.metalness,look.roughness,look.clearcoat,look.subsurface,
    look.opacity,look.accentAmount,
   ])expect(value>=0&&value<=1).toBe(true)
  }
 })
 it('every original look is selectable and bound to a proper face surface',()=>{
  // Every finish must be selectable; totals are catalog-derived, not
  // hardcoded (they grew 72->81 effects / 30->39 presets as looks added).
  for(const look of SPAKTOK_ORIGINAL_FACE_FINISHES)
   expect(faceFxCatalog.some(f=>f.id===look.id)).toBe(true)
  expect(face3DPresets.length).toBeGreaterThanOrEqual(
   SPAKTOK_ORIGINAL_FACE_FINISHES.length)
  for(const look of SPAKTOK_ORIGINAL_FACE_FINISHES){
   expect(faceFxCatalog.find(f=>f.id===look.id)).toMatchObject({
    id:look.id,group:'3d',name:look.name,
   })
   expect(isFace3DId(look.id)).toBe(true)
   expect(isPhotorealSurfaceId(look.id)).toBe(true)
   const effect=getFaceRealityEffect(look.id)
   expect(effect?.kind).toBe('face-surface')
   expect(effect?.quality).toBe('tracked-mesh')
   expect(effect?.occlusion).toBe('surface-depth')
   expect(effect?.tracking).toBe('face-surface')
   expect(effect?.asset).toBeNull()
  }
 })
 it('uses strict bounds inspired by TikTok Effect House optimization guidance',()=>{
  expect(LIVE_FILTER_IMPORT_BUDGET.maxPackageBytes).toBe(8*1024*1024)
  expect(LIVE_FILTER_IMPORT_BUDGET.maxImageSide).toBe(1024)
  expect(LIVE_FILTER_IMPORT_BUDGET.preferredStaticTriangles).toBe(12000)
  expect(LIVE_FILTER_IMPORT_BUDGET.targetFps).toBe(30)
 })
 it('can only advance vetted GLB candidates to device QA, never publish them',()=>{
  const reviewed=reviewLiveFilterImport(candidate)
  expect(reviewed.status).toBe('device-qa-required')
  expect(reviewed.published).toBe(false)
  expect(reviewed.deviceFpsVerified).toBe(false)
  expect(reviewed.tikTokCertified).toBe(false)
 })
 it('rejects unlicensed, oversized, untextured and heavy downloads',()=>{
  expect(reviewLiveFilterImport({
   ...candidate,license:{status:'unverified',source:'TikTok',evidence:''},
  }).status).toBe('blocked')
  expect(reviewLiveFilterImport({
   ...candidate,fileBytes:10*1024*1024,
  }).reasons).toContain('package_exceeds_8mb_or_invalid')
  expect(reviewLiveFilterImport({
   ...candidate,glb:{...valid,triangles:18000,hasNormals:false},
  }).status).toBe('blocked')
  expect(reviewLiveFilterImport({
   ...candidate,textureFiles:[{bytes:2*1024*1024,width:2048,height:2048}],
  }).status).toBe('blocked')
 })
 it('does not silently approve unsupported extensions',()=>{
  const status=reviewLiveFilterImport({
   ...candidate,glb:{...valid,requiredExtensions:['KHR_foo_bar']},
  })
  expect(status.status).toBe('device-qa-required')
  expect(status.reasons).toContain('extension_compatibility_device_qa_required')
 })
})
