import {createRealityExecutionPlan} from './reality-pipeline'
import {createStudioState} from './params'
import {portraitLightMode,approachBalance,cheekBalance} from './portrait-light'
import {realityColorFragmentShader} from './renderer'
import {realityGpuColorFragmentShader} from './reality-camera-gpu'
import {describe,expect,it} from 'vitest'
import {gradeToState,gradeSchema} from './ai-grade'
import {faceFxCatalog,filterPresets} from './params'
import {getFaceRealityEffect} from './reality-effect-manifest'
import {photographicStage} from './reality-effect-audit'
import {
 PUBLIC_PHOTOGRAPHIC_FACE_FX,
 PHOTOGRAPHIC_CAMERA_LOOKS,
 isPublicPhotographicFaceFx,safeInitialCameraFaceFx,safePhotoLook,
} from './photographic-filter-policy'

describe('camera photographic filter catalogue',()=>{
 it('removes geometric procedural previews and flat 2D stickers',()=>{
  for(const face of PUBLIC_PHOTOGRAPHIC_FACE_FX){
   if(face.id==='none')continue
   const manifest=getFaceRealityEffect(face.id)
   expect(manifest).not.toBeNull()
   expect(['geometric-prototype','illustrated-2d','disabled'])
    .not.toContain(photographicStage(manifest!))
  }
  expect(isPublicPhotographicFaceFx('cat-ears')).toBe(false)
  expect(isPublicPhotographicFaceFx('3d-lux-glasses')).toBe(false)
  expect(isPublicPhotographicFaceFx('3d-metal-cap')).toBe(false)
  expect(isPublicPhotographicFaceFx('3d-photo-face')).toBe(false)
 })
 it('keeps owner-only crowns out of the public face catalogue',()=>{
  expect(isPublicPhotographicFaceFx('3d-royal-crown-v2')).toBe(false)
  expect(isPublicPhotographicFaceFx('3d-first-gpu-pilot')).toBe(false)
  expect(isPublicPhotographicFaceFx('3d-gold-crown')).toBe(false)
  expect(isPublicPhotographicFaceFx('3d-crystal')).toBe(false)
  expect(isPublicPhotographicFaceFx('3d-precision-cyber-mask')).toBe(false)
 })
 it('preserves authentic face tracking, cosmetics and an original no-effect mode',()=>{
  expect(isPublicPhotographicFaceFx('none')).toBe(true)
  expect(isPublicPhotographicFaceFx('3d-makeup-soft')).toBe(true)
  expect(isPublicPhotographicFaceFx('face-morph')).toBe(true)
  expect(PUBLIC_PHOTOGRAPHIC_FACE_FX.length).toBeLessThan(faceFxCatalog.length)
 })
 it('blocks stale geometric deep links but preserves explicit private QA',()=>{
  expect(safeInitialCameraFaceFx('cat-ears',false)).toBe('none')
  expect(safeInitialCameraFaceFx('3d-metal-cap',false)).toBe('none')
  expect(safeInitialCameraFaceFx('3d-gold-crown',false)).toBe('none')
  expect(safeInitialCameraFaceFx('3d-royal-crown-v2',false)).toBe('none')
  expect(safeInitialCameraFaceFx('3d-royal-crown-v2',true)).toBe('3d-royal-crown-v2')
  expect(safeInitialCameraFaceFx('3d-first-gpu-pilot',false)).toBe('none')
  expect(safeInitialCameraFaceFx('3d-first-gpu-pilot',true)).toBe('3d-first-gpu-pilot')
  expect(safeInitialCameraFaceFx('3d-makeup-soft',false)).toBe('3d-makeup-soft')
 })
 it('offers a small unique and real-pixel photographic preset set',()=>{
  expect(PHOTOGRAPHIC_CAMERA_LOOKS.length).toBeGreaterThanOrEqual(8)
  expect(new Set(PHOTOGRAPHIC_CAMERA_LOOKS.map(x=>x.id)).size).toBe(PHOTOGRAPHIC_CAMERA_LOOKS.length)
  expect(PHOTOGRAPHIC_CAMERA_LOOKS[0].id).toBe('original')
  expect(PHOTOGRAPHIC_CAMERA_LOOKS.every(x=>x.color&&x.swatch)).toBe(true)
 })
})

describe('shared photographic admission',()=>{
 it('excludes stylised makeup from navigation and restored selections',()=>{
  for(const id of ['3d-makeup-glam','3d-makeup-neon','3d-makeup-smoky','3d-makeup-golden','3d-makeup-editorial'] as const){
   expect(safeInitialCameraFaceFx(id,false)).toBe('none')
   expect(safeInitialCameraFaceFx(id,true)).toBe('none')
  }
 })
 it('accepts only the same looks in the picker and in AI grades',()=>{
  for(const {id} of filterPresets){
   const included=PHOTOGRAPHIC_CAMERA_LOOKS.some(item=>item.id===id)
   expect(gradeSchema.shape.presetId.safeParse(id).success).toBe(included)
   expect(safePhotoLook(id)).toBe(included?id:'original')
  }
  expect(gradeSchema.shape.fx.safeParse('glitch').success).toBe(false)
  expect(gradeSchema.shape.background.safeParse('studio').success).toBe(false)
 })
 it('prevents automatic changes to complexion and facial proportions',()=>{
  const state=gradeToState({
   presetId:'original',intensity:1,background:'none',backgroundStrength:0,fx:'none',fxAmount:0,summary:'',
   color:{exposure:0,contrast:0,saturation:0,vibrance:0,temperature:0,tint:0,highlights:0,shadows:0,clarity:0,sharpen:0},
   beauty:{smooth:1,whiten:1,slim:1,eyes:1,jaw:1,nose:1,lipstick:1,blush:1},
  })
  expect(state.beauty).toMatchObject({smooth:.25,whiten:0,slim:0,eyes:0,jaw:0,nose:0,lipstick:.2,blush:.2})
 })
})

describe('face-local portrait lighting',()=>{
 it.each(['spk-adaptive-fill','spk-window-key','spk-satin-light','spk-shadow-fill'])('tracks only when needed: %s',id=>{
  const state=createStudioState(id)
  expect(safePhotoLook(id)).toBe(id)
  expect(portraitLightMode(id)).toBeGreaterThan(0)
  expect(createRealityExecutionPlan(state)).toMatchObject({trackFace:true,faceOverlay:false,trackPerson:false})
  expect(createRealityExecutionPlan({...state,intensity:0}).trackFace).toBe(false)
 })
 it('keeps face lighting identical in both camera render paths',()=>{
  const block=(s:string)=>s.slice(s.indexOf('// Face-local illumination'),s.indexOf('  if (uSmooth >'))
  expect(block(realityColorFragmentShader)).toContain('uHasFace>0.5')
  expect(block(realityColorFragmentShader)).toEqual(block(realityGpuColorFragmentShader))
  expect(portraitLightMode('original')).toBe(0)
 })
})

describe('adaptive reflector metering',()=>{
 function patch(left:number,right:number){
  const pixels=new Uint8ClampedArray(72)
  for(let i=0;i<18;i++){
   const v=i%6<3?left:right
   pixels.set([v,v,v,255],4*i)
  }
  return pixels
 }
 it('reverses with lighting and ignores isolated reflections',()=>{
  const a=patch(75,150)
  a.fill(255,0,4)
  expect(cheekBalance(a)).toBeGreaterThan(.8)
  expect(cheekBalance(a)).toBeCloseTo(-cheekBalance(patch(150,75)))
 })
 it('keeps balanced, invalid and clipped samples neutral',()=>{
  for(const sample of [patch(125,126),patch(0,100),patch(180,255),new Uint8ClampedArray(0)])
   expect(Math.abs(cheekBalance(sample))).toBe(0)
 })
 it('smooths transitions independently of refresh rate',()=>{
  const ramp=(hz:number)=>Array.from({length:hz}).reduce<number>(v=>approachBalance(v,1,1000/hz),0)
  expect(ramp(30)).toBeCloseTo(ramp(60),6)
  expect(approachBalance(1,-1,16)).toBeGreaterThan(0)
 })
})
