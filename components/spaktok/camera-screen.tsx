'use client'

import { useEffect, useRef, useState } from 'react'
import { Camera, Download, Radio, RefreshCw, Send, SlidersHorizontal, Timer, X, Zap, Eye } from 'lucide-react'
import { cn } from '@/lib/utils'
import { createStudioState,faceFxCatalog,type FaceFxId,type FaceFxParams } from '@/lib/filter-engine/params'
import {safeInitialCameraFaceFx,isPublicPhotographicFaceFx,isPrivatePreviewAuthored3dFaceFx,safePhotoLook} from '@/lib/filter-engine/photographic-filter-policy'
import {shouldRunExtraLiveMesh} from '@/lib/filter-engine/reality-live-performance'
import {NEUTRAL_LIVE_SCULPT,type LiveSculptControls} from '@/lib/filter-engine/reality-live-sculpt-warp'
import {
 DEFAULT_REALITY_UNIFIED_CONFIG,resolveUnifiedRealityLook,
 type RealityLook,
} from '@/lib/filter-engine/reality-unified-profile'
import { useCameraStudio } from '@/lib/filter-engine/use-camera-studio'
import {FIRST_GPU_LIVE_FILTER_ID,verifiedFirstGpuBuffer,loadFirstGpuOwnerR2,firstGpuErrorMessage,normalizeFirstGpuCalibration,FIRST_GPU_CALIBRATION_STORAGE_KEY} from '@/lib/filter-engine/spaktok-first-gpu-live'
import {CROWN_V2_FILTER_ID,verifiedCrownV2Buffer,loadCrownV2OwnerR2,crownV2ArabicError,CROWN_V2_CALIBRATION_STORAGE_KEY,DEFAULT_CROWN_V2_CALIBRATION} from '@/lib/filter-engine/crown-v2-private-live'
import type {CrownV2ColorPresetId} from '@/lib/filter-engine/crown-v2-draft-colors'
import {inspectPhotoFacePickerFile,photoFacePickerArabicError} from '@/lib/filter-engine/reality-photo-file-picker'
import { useStudioStrings } from '@/lib/filter-engine/strings'
import { StudioPanel } from './studio/studio-panel'
import { FaceMaskTray } from './studio/face-mask-tray'
import { StoryComposer } from './stories/story-composer'
import { uploadVideoDirect } from '@/lib/video/direct-upload-client'

interface CameraScreenProps {
  onClose: () => void
  initialMode?: CaptureMode
  /** Only special QA entry opts into an initial 3D lens. */
  initialFaceFxId?: FaceFxId
  /** Only the explicitly opened local Studio QA route can offer private drafts. */
  privatePreview?:boolean
}

type CaptureMode = 'photo' | '15s' | '60s' | 'story' | 'live'

const durations: Partial<Record<CaptureMode, number>> = { '15s': 15, '60s': 60, story: 15 }

type Captured = { kind: 'photo'; url: string } | { kind: 'video'; url: string; blob: Blob }

export function CameraScreen({ onClose, initialMode = 'photo', initialFaceFxId='none',privatePreview=false }: CameraScreenProps) {
  const { s } = useStudioStrings()
  const [studio, setStudio] = useState(() => {
   const state=createStudioState()
   const initial=safeInitialCameraFaceFx(initialFaceFxId,privatePreview)
   // Original private assets must pass verification before they can activate.
   if(privatePreview&&initial===CROWN_V2_FILTER_ID)return{
    ...state,face:{...state.face,pilot:DEFAULT_CROWN_V2_CALIBRATION},
   }
   return initial==='none'||initial===FIRST_GPU_LIVE_FILTER_ID?state:{
    ...state,face:{...state.face,id:initial,strength:.85},
   }
  })
  const [mode, setMode] = useState<CaptureMode>(initialMode)
  // Live stays a local preview until a real broadcast transport is connected.
  const [liveLook,setLiveLook]=useState<RealityLook>('natural-light')
  // On-device illumination adjustment, never face whitening or identity edits.
  const [smartPhoto,setSmartPhoto]=useState(true)
  const [liveFaceOptIn,setLiveFaceOptIn]=useState(false)
  const [showLiveSculptPanel,setShowLiveSculptPanel]=useState(false)
  const [liveSculpt,setLiveSculpt]=useState<LiveSculptControls>({
   jaw:.28,chin:.16,eyes:.25,nose:.20,
  })
  const sculptOptions=[
   {key:'jaw',name:'تنحيف الفك',hint:'تضييق الجزء السفلي مع إبقاء الخدين'},
   {key:'chin',name:'تنحيف الذقن',hint:'ضبط عرض وطول الذقن'},
   {key:'eyes',name:'توسيع العينين',hint:'زيادة حجم العين حسب محيطها الحقيقي'},
   {key:'nose',name:'تصغير الأنف',hint:'تضييق منطقة الأنف تدريجيًا'},
  ] as const
  const [liveLookActive,setLiveLookActive]=useState(false)
  const [showPanel, setShowPanel] = useState(false)
  const [showFaceTray,setShowFaceTray] = useState(initialMode!=='live')
  const [localPhotoFaceFile,setLocalPhotoFaceFile]=useState<File|null>(null)
  const photoPickerRef=useRef<HTMLInputElement|null>(null)
  const [photoImportHint,setPhotoImportHint]=useState('')
  const [savedFaceId,setSavedFaceId]=useState<string|null>(null)
  const faceRestoreCancelled=useRef(false)
  useEffect(()=>{
   faceRestoreCancelled.current=false
   let cancelled=false
   const restore=async()=>{
    try{
     const r=await fetch('/api/reality/face-drafts',{cache:'no-store',
      credentials:'same-origin'})
     if(!r.ok)return
     const data=await r.json() as {latest?:{id:string}|null}
     if(!data.latest?.id||cancelled||faceRestoreCancelled.current)return
     const asset=await fetch('/api/reality/face-drafts/'+data.latest.id,{
      cache:'no-store',credentials:'same-origin',
     })
     if(!asset.ok||cancelled||faceRestoreCancelled.current)return
     const blob=await asset.blob()
     if(blob.size>12*1024*1024||blob.size<64)return
     const file=new File([blob],'saved-private-face.glb',{type:'model/gltf-binary'})
     if(cancelled||faceRestoreCancelled.current)return
     setLocalPhotoFaceFile(file)
     setSavedFaceId(data.latest.id)
     setPhotoImportHint('استعدنا مرجع GLB الخاص. اختر النحت لتطبيقه.')
    }catch{/* No session, network failure or empty drafts: keep local picker. */}
   }
   void restore()
   return()=>{cancelled=true}
  },[])
  const [timerSeconds, setTimerSeconds] = useState<0 | 3 | 10>(0)
  const [countdown, setCountdown] = useState<number | null>(null)
  const [progress, setProgress] = useState(0)
  const [captured, setCaptured] = useState<Captured | null>(null)
  const [storyEditing, setStoryEditing] = useState(false)
  const [uploadEnabled, setUploadEnabled] = useState(false)
  const [uploadChecking, setUploadChecking] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadCompleted, setUploadCompleted] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploadMessage, setUploadMessage] = useState<string | null>(null)
  const uploadAbortRef = useRef<AbortController | null>(null)
  const [isLive, setIsLive] = useState(false)
  const [liveMeshQa,setLiveMeshQa]=useState(false)
  const [showLiveMeshDetails,setShowLiveMeshDetails]=useState(false)
  const [liveSeconds, setLiveSeconds] = useState(0)
  const [liveTitle, setLiveTitle] = useState('')
  const [firstGpuPilotFile,setFirstGpuPilotFile]=useState<File|null>(null)
  const [crownV2File,setCrownV2File]=useState<File|null>(null)
  const [crownV2Preset,setCrownV2Preset]=useState<CrownV2ColorPresetId>('royal-rainbow')
  const [crownV2Busy,setCrownV2Busy]=useState(false)
  // Reject late private loads after the user selects a different lens.
  const crownV2OperationRef=useRef(0)
  const [crownV2Message,setCrownV2Message]=useState('التاج الأصلي V2 جاهز كمسودة خاصة في R2؛ يمكنك تحميله لتجربته على رأسك.')
  useEffect(()=>{
   try{
    const key=privatePreview&&initialFaceFxId===CROWN_V2_FILTER_ID
      ?CROWN_V2_CALIBRATION_STORAGE_KEY:FIRST_GPU_CALIBRATION_STORAGE_KEY
    const stored=localStorage.getItem(key)
    if(!stored)return
    const calibration=normalizeFirstGpuCalibration(JSON.parse(stored) as unknown)
    setStudio(prev=>({...prev,face:{...prev.face,pilot:calibration}}))
   }catch{/* No camera failure when device storage is blocked or corrupted. */}
  },[])
  const onFaceChange=(face:FaceFxParams)=>{
   if(!isPublicPhotographicFaceFx(face.id)&&
      !(privatePreview&&(face.id===CROWN_V2_FILTER_ID||face.id===FIRST_GPU_LIVE_FILTER_ID||
        isPrivatePreviewAuthored3dFaceFx(face.id))))
     return
   if(face.id!==CROWN_V2_FILTER_ID){
    crownV2OperationRef.current++
    setCrownV2Busy(false)
   }
   setStudio(prev=>({...prev,face}))
   if(mode==='live'&&face.id!==studio.face.id)setShowFaceTray(false)
   if((face.id!==FIRST_GPU_LIVE_FILTER_ID&&face.id!==CROWN_V2_FILTER_ID)||!face.pilot)return
   try{
    localStorage.setItem(face.id===CROWN_V2_FILTER_ID
      ?CROWN_V2_CALIBRATION_STORAGE_KEY:FIRST_GPU_CALIBRATION_STORAGE_KEY,
     JSON.stringify(normalizeFirstGpuCalibration(face.pilot)))
   }catch{/* Device settings are optional. */}
  }
  const [firstGpuBusy,setFirstGpuBusy]=useState(false)
  const [firstGpuMessage,setFirstGpuMessage]=useState('أول مجسم GPU موجود في R2 الخاص؛ يمكن استيراد النسخة الأصلية للتجربة.')
  const activateFirstGpu=async(file:File)=>{
   setFirstGpuBusy(true)
   try{
    await verifiedFirstGpuBuffer(file)
    setFirstGpuPilotFile(file)
    setStudio(prev=>({...prev,face:{...prev.face,id:FIRST_GPU_LIVE_FILTER_ID,strength:.85}}))
    setFirstGpuMessage('✓ تحققنا من المجسم الأصلي. هذه معاينة زينة تتبع الرأس، وليست أفاتارًا مزودًا بالتعابير.')
    setShowFaceTray(false)
   }catch(error){setFirstGpuMessage(firstGpuErrorMessage(error))}
   finally{setFirstGpuBusy(false)}
  }
  const fetchFirstGpu=async()=>{
   if(firstGpuBusy)return
   setFirstGpuBusy(true)
   setFirstGpuMessage('جارٍ فحص رابط R2 الموقّع للمالك…')
   try{
    const file=await loadFirstGpuOwnerR2()
    await verifiedFirstGpuBuffer(file)
    setFirstGpuPilotFile(file)
    setStudio(prev=>({...prev,face:{...prev.face,id:FIRST_GPU_LIVE_FILTER_ID,strength:.85}}))
    setFirstGpuMessage('✓ تم جلب GLB الخاص والتحقق من بصمته.')
    setShowFaceTray(false)
   }catch(error){setFirstGpuMessage(firstGpuErrorMessage(error))}
   finally{setFirstGpuBusy(false)}
  }


  /** Owner-only, on-device Live preview. Not a broadcast or a public filter. */
  const activateCrownV2=async(file:File)=>{
   const operation=++crownV2OperationRef.current
   setCrownV2Busy(true)
   try{
    await verifiedCrownV2Buffer(file)
    if(operation!==crownV2OperationRef.current)return
    setCrownV2File(file)
    setStudio(prev=>({...prev,face:{...prev.face,id:CROWN_V2_FILTER_ID,strength:.9}}))
    setCrownV2Message('✓ تاج V2 الأصلي تم التحقق منه وتركيبه كفلتر معاينة محلي.')
    setShowFaceTray(false)
   }catch(error){
      if(operation!==crownV2OperationRef.current)return
      setCrownV2File(null)
      setStudio(prev=>prev.face.id===CROWN_V2_FILTER_ID?{...prev,face:{...prev.face,id:'none'}}:prev)
      setCrownV2Message(crownV2ArabicError(error))
    }
   finally{if(operation===crownV2OperationRef.current)setCrownV2Busy(false)}
  }
  const fetchCrownV2=async()=>{
   if(crownV2Busy)return
   const operation=++crownV2OperationRef.current
   setCrownV2Busy(true)
   setCrownV2Message('جارٍ طلب تاج V2 الخاص من R2 بحساب المالك…')
   try{
    const file=await loadCrownV2OwnerR2()
    await verifiedCrownV2Buffer(file)
    if(operation!==crownV2OperationRef.current)return
    setCrownV2File(file)
    setStudio(prev=>({...prev,face:{...prev.face,id:CROWN_V2_FILTER_ID,strength:.9}}))
    setCrownV2Message('✓ حملنا التاج الأصلي V2. المعاينة على هاتفك فقط.')
    setShowFaceTray(false)
   }catch(error){
      if(operation!==crownV2OperationRef.current)return
      setCrownV2File(null)
      setStudio(prev=>prev.face.id===CROWN_V2_FILTER_ID?{...prev,face:{...prev.face,id:'none'}}:prev)
      setCrownV2Message(crownV2ArabicError(error))
    }
   finally{if(operation===crownV2OperationRef.current)setCrownV2Busy(false)}
  }
  const autoCrownStarted=useRef(false)
  useEffect(()=>{
   if(!privatePreview||initialFaceFxId!==CROWN_V2_FILTER_ID||autoCrownStarted.current)return
   autoCrownStarted.current=true
   void fetchCrownV2()
   // One-off owner preview when opening the camera with this lens.
   // eslint-disable-next-line react-hooks/exhaustive-deps
  },[initialFaceFxId])

  const camera = useCameraStudio({
   state:studio,localPhotoFaceFile,firstGpuPilotFile,crownV2File,crownV2Preset,audio:mode!=='photo'&&mode!=='live',livePreview:mode==='live',
   paused:Boolean(captured),smartPhoto,
   // Existing 3D AR already tracks the 478-point face. A second
   // subdivided mesh runs only for optional sculpt / QA wireframes.
   liveFaceMesh:shouldRunExtraLiveMesh(isLive,mode==='live',liveFaceOptIn,liveMeshQa),
   liveMeshDebug:liveMeshQa&&isLive,
   liveSculpt:isLive&&liveFaceOptIn?liveSculpt:NEUTRAL_LIVE_SCULPT,
  })
  const progressRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => () => {
    if (progressRef.current) clearInterval(progressRef.current)
  }, [])

  useEffect(() => {
    if (!isLive) return
    const id = setInterval(() => setLiveSeconds((value) => value + 1), 1000)
    return () => clearInterval(id)
  }, [isLive])

  useEffect(() => () => {
    if (captured) URL.revokeObjectURL(captured.url)
  }, [captured])

  useEffect(() => () => uploadAbortRef.current?.abort(), [])

  useEffect(() => {
    if (captured?.kind !== 'video') return
    const controller = new AbortController()
    setUploadChecking(true)
    setUploadMessage(null)
    setUploadCompleted(false)
    fetch('/api/videos/upload/initiate', { cache: 'no-store', signal: controller.signal })
      .then(async (res) => res.ok ? res.json() as Promise<{ enabled?: boolean }> : { enabled: false })
      .then((data) => { if (!controller.signal.aborted) setUploadEnabled(data.enabled === true) })
      .catch(() => { if (!controller.signal.aborted) setUploadEnabled(false) })
      .finally(() => { if (!controller.signal.aborted) setUploadChecking(false) })
    return () => controller.abort()
  }, [captured?.kind])

  const submitCapturedVideo = async () => {
    if (!captured || captured.kind !== 'video' || uploading || uploadCompleted) return
    if (!uploadEnabled) {
      setUploadMessage('رفع الفيديو غير مفعّل بعد. يمكنك حفظه على الجهاز.')
      return
    }
    const blob = captured.blob
    const mimeType = blob.type.split(';')[0] || 'video/webm'
    if (!['video/mp4', 'video/webm'].includes(mimeType) ||
        blob.size < 1024 || blob.size > 20 * 1024 * 1024) {
      setUploadMessage('الملف غير مدعوم أو أكبر من 20 ميغابايت.')
      return
    }
    const controller = new AbortController()
    uploadAbortRef.current = controller
    setUploading(true)
    setUploadProgress(0)
    setUploadMessage(null)
    try {
      const res = await fetch('/api/videos/upload/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
        body: JSON.stringify({
          name: mimeType === 'video/mp4' ? 'spaktok.mp4' : 'spaktok.webm',
          bytes: blob.size,
          mimeType,
        }),
      })
      if (!res.ok) {
        const result = await res.json().catch(() => ({})) as { error?: string }
        if (res.status === 429) throw new Error('daily_limit')
        if (result.error === 'unauthorized') throw new Error('unauthorized')
        throw new Error('upload_setup_error')
      }
      const data = await res.json() as { uploadURL: string; reservationId: string }
      await uploadVideoDirect(data.uploadURL, blob, setUploadProgress, controller.signal)
      setUploadCompleted(true)
      setUploadMessage('تم حفظ الفيديو كمسودة خاصة في Cloudflare R2. لن يظهر للمشاهدين قبل المراجعة.')
    } catch (error) {
      if (!controller.signal.aborted) {
        const msg = error instanceof Error ? error.message : ''
        setUploadMessage(msg === 'daily_limit' ? 'وصلت إلى الحد اليومي التجريبي: 5 محاولات رفع.'
          : msg === 'unauthorized' ? 'يجب تسجيل الدخول لرفع الفيديو.'
          : 'تعذر رفع الفيديو. احفظه وحاول مجددًا لاحقًا.')
      }
    } finally {
      if (uploadAbortRef.current === controller) uploadAbortRef.current = null
      setUploading(false)
    }
  }

  const finishRecording = async () => {
    if (progressRef.current) clearInterval(progressRef.current)
    progressRef.current = null
    setProgress(0)
    const blob = await camera.stopRecording()
    if (blob) setCaptured({ kind: 'video', url: URL.createObjectURL(blob), blob })
  }

  const beginCapture = () => {
    if (mode === 'photo') {
      const url = camera.capturePhoto()
      if (url) setCaptured({ kind: 'photo', url })
      return
    }
    if (mode === 'live') {
      // One opt-in profile for camera / recording / local live preview.
      // Lighting is non-geometric. Face geometry is altered only with consent.
      setStudio(prev=>{
       const adapted=resolveUnifiedRealityLook({
        ...DEFAULT_REALITY_UNIFIED_CONFIG,
        look:liveLook,
        // Geometry is handled by the independent per-face mesh warp,
        // not by replacing the selected 3D accessory with face-morph.
        faceShapeOptIn:false,
        faceMorphStrength:0,
        skinSmoothing:0,
       },prev)
       // Existing AR wearable remains selected; never silently swap it.
       return prev.face.id!=='none'&&prev.face.id!=='face-morph'
        ? {...adapted,face:prev.face}:adapted
      })
      setLiveLookActive(true)
      setIsLive(true)
      setLiveSeconds(0)
      setShowPanel(false)
      setShowFaceTray(false)
      return
    }
    if (!camera.startRecording()) return
    const total = (durations[mode] ?? 15) * 1000
    const startedAt = performance.now()
    progressRef.current = setInterval(() => {
      const value = Math.min(1, (performance.now() - startedAt) / total)
      setProgress(value)
      if (value >= 1) finishRecording()
    }, 50)
  }

  const handleShutter = () => {
    if (camera.status !== 'ready' || countdown !== null) return
    if (camera.recording) {
      finishRecording()
      return
    }
    if (!timerSeconds || mode === 'live') {
      beginCapture()
      return
    }
    let remaining = timerSeconds
    setCountdown(remaining)
    const id = setInterval(() => {
      remaining -= 1
      if (remaining <= 0) {
        clearInterval(id)
        setCountdown(null)
        beginCapture()
      } else setCountdown(remaining)
    }, 1000)
  }

  const modes: CaptureMode[] = ['photo', '15s', '60s', 'story', 'live']
  const modeLabel = (value: CaptureMode) =>
    value === 'photo' ? s('photo') : value === '15s' ? s('video15') : value === '60s' ? s('video60') : value === 'story' ? s('story') : 'معاينة البث'

  const statusMessage =
    camera.status === 'denied' ? s('denied') : camera.status === 'unsupported' ? s('unsupported') : camera.status === 'error' ? s('cameraError') : s('starting')

  const faceArSelected = studio.face.id !== 'none'
  const selectedFaceName=faceFxCatalog.find(e=>e.id===studio.face.id)?.name??'مؤثر غير معروف'
  const visionMessage = faceArSelected
    ? camera.vision === 'loading'
      ? 'جارٍ تحميل محرك تتبع الوجه…'
      : camera.vision === 'tracking'
        ? '✓ تم اكتشاف الوجه — القناع نشط'
        : camera.vision === 'no-face' || camera.vision === 'ready'
          ? 'القناع محدد — وجّه وجهك إلى الكاميرا بإضاءة واضحة'
          : camera.vision === 'unavailable'
            ? 'تعذّر تشغيل تتبع الوجه على هذا الجهاز. القناع غير نشط.'
            : 'اختر قناعًا للبدء'
    : camera.vision === 'loading' ? s('loadingAi') :
      camera.vision === 'no-face' ? s('noFace') :
      camera.vision === 'unavailable' ? s('visionUnavailable') : null

  // Do not permanently cover the crown with a misleading "loading" banner.
  // Once 3D is visibly rendering, use silent status unless tracking fails.
  const faceHint = !faceArSelected || camera.status !== 'ready' ? null :
    camera.threeStatus === 'unavailable' && studio.face.id.startsWith('3d-')
      ? 'تعذّر تحميل المجسم ثلاثي الأبعاد'
      : camera.vision === 'unavailable'
        ? 'تتبع الوجه غير متاح — تحقق من إذن الكاميرا'
        : camera.vision === 'no-face'
          ? 'اقترب قليلًا من الكاميرا مع إضاءة واضحة'
          : camera.vision === 'loading' && camera.threeStatus !== 'ready'
            ? 'جارٍ تجهيز تتبع الوجه…' : null

  const formatTime = (total: number) => `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black">


      <div className="relative h-full w-full max-w-[min(100vw,calc(100dvh*9/16))] overflow-hidden bg-black">
        <video ref={camera.videoRef} autoPlay playsInline muted
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          style={{transform:camera.facing==='user'?'scaleX(-1)':undefined}}
          aria-label="معاينة الكاميرا الحقيقية"/>
        <canvas ref={camera.canvasRef}
          className={cn('pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-200',
            camera.status==='ready'&&camera.gpuAvailable&&!camera.gpu2Active?'opacity-100':'opacity-0')}
          aria-hidden="true"/>
        {/* GPU-graded camera stays below the 2D/3D AR passes. All surfaces
            share the same crop, viewport dimensions and selfie mirroring. */}
        <canvas ref={camera.arCanvasRef}
          className={cn('pointer-events-none absolute inset-0 h-full w-full object-cover',
            studio.face.id==='none'?'opacity-0':'opacity-100')}
          aria-hidden="true"/>
        <canvas ref={camera.threeCanvasRef}
          className={cn('pointer-events-none absolute inset-0 h-full w-full object-cover',
            studio.face.id.startsWith('3d-')?'opacity-100':'opacity-0')}
          aria-label="مجسمات ثلاثية الأبعاد مرتبطة بالرأس" role="img"/>
        <canvas ref={camera.liveMeshCanvasRef} aria-label="معاينة فحص شبكة وجه اللايف"
         className={cn('pointer-events-none absolute inset-0 h-full w-full object-cover',
          liveMeshQa&&isLive?'opacity-100':'opacity-0')} aria-hidden="true"/>

        {!captured&&!camera.recording&&mode!=='live'&&
          <div className="absolute inset-x-0 top-[max(5.5rem,env(safe-area-inset-top))] z-20 flex flex-col items-center gap-1 px-3" dir="rtl">
            <a href="/live-studio-preview"
              className="spak-pressable shadow-depth-raised rounded-full border border-amber-300/60 bg-black/85 px-4 py-2 text-[11px] font-semibold text-amber-100 backdrop-blur-md">
              👑 تاج V2 الأصلي — معاينة المالك فقط
            </a>
            <button type="button"
              className="spak-pressable shadow-depth-raised rounded-full border border-cyan-300/45 bg-[#0d1935]/85 px-4 py-2 text-[11px] font-semibold text-white backdrop-blur-md"
              aria-label="اختر ملف GLB من ملفات هاتفك لتجربة فلتر الوجه"
              onClick={()=>{
                setPhotoImportHint('يمكنك اختيار ملف GLB من هاتفك، وسيُحفظ في R2 الخاص بحسابك إن كنت مسجل الدخول. إذا لم يظهر الملف افتح Chrome.')
                photoPickerRef.current?.click()
              }}>
              🧑 {localPhotoFaceFile?'تغيير مرجع GLB':'إضافة مرجع GLB اختياري'}
            </button>
            <input ref={photoPickerRef} type="file" accept="*/*"
              aria-label="اختر مجسم الوجه GLB"
              className="sr-only"
              onChange={async event=>{
                const file=event.target.files?.[0]
                // Allow retrying an identical GLB after a failed import.
                event.target.value=''
                if(!file)return
                setPhotoImportHint('جارٍ فحص ملف '+file.name+' على هاتفك…')
                try{
                  const inspected=await inspectPhotoFacePickerFile(file)
                  if(!inspected.ok){
                    setPhotoImportHint(photoFacePickerArabicError(inspected.error))
                    return
                  }
                  faceRestoreCancelled.current=true
                  setLocalPhotoFaceFile(file)
                  setSavedFaceId(null)
                  setPhotoImportHint('يُحفظ مرجع GLB الخاص؛ يُعدل Face Morph وجهك بدل عرض صورة فوقه…')
                  setStudio(prev=>({...prev,face:{...prev.face,id:'face-morph',strength:.65}}))
                  setShowFaceTray(false)
                  // Authentication and authorization happen on our server.
                  // Never upload to a public R2 URL or log user GLB bytes.
                  void fetch('/api/reality/face-drafts',{
                   method:'POST',credentials:'same-origin',
                   headers:{'Content-Type':'model/gltf-binary'},
                   body:file,
                  }).then(async response=>{
                   if(response.status===401){
                    setPhotoImportHint('يعمل الفلتر محليًا؛ سجّل دخولك إلى SpakTok لحفظه في Cloudflare واستدعائه تلقائيًا.')
                    return
                   }
                   const data=await response.json() as {id?:string;error?:string}
                   if(!response.ok||!data.id){
                    setPhotoImportHint('الفلاتر المحلية تعمل؛ لم ينجح حفظ المجسم على R2: '+(data.error??'unavailable'))
                    return
                   }
                   setSavedFaceId(data.id)
                   setPhotoImportHint('✓ حُفظ مرجع GLB في R2؛ Face Morph يُعدل وجهك، وليس خامة المرجع.')
                  }).catch(()=>setPhotoImportHint('تعذر الاتصال بـCloudflare؛ المجسم يعمل محليًا على جهازك.'))
                }catch{
                  setPhotoImportHint('تعذر قراءة الملف. تأكد من اكتمال تنزيل GLB ثم اختره مجددًا.')
                }
              }}/>
            {photoImportHint&&
              <p role="status" className="max-w-[95%] rounded-xl border border-cyan-400/20 bg-black/80 px-3 py-1.5 text-center text-[11px] text-cyan-100">
                {photoImportHint}
              </p>}
            {studio.face.id==='face-morph'&&
              <div className="flex max-w-[93%] items-center gap-2 rounded-full bg-black/70 px-3 py-1 text-[10px] text-white">
                <span role="status" className="truncate">
                  {camera.vision==='tracking'?'✓ Face Morph يعيد تشكيل ملامحك الحية':
                   camera.vision==='unavailable'?'تعذر تشغيل تتبع الوجه على الجهاز':
                   camera.vision==='no-face'?'وجهك غير مكتشف؛ اقترب من الكاميرا':
                   'بانتظار الكاميرا وتتبّع وجهك'}
                </span>
                {savedFaceId&&
                  <button type="button" aria-label="حذف مجسم الوجه الخاص من Cloudflare R2"
                    className="shrink-0 rounded-full border border-red-300/60 px-2 text-red-200"
                    onClick={async()=>{
                     const id=savedFaceId
                     try{
                      const result=await fetch('/api/reality/face-drafts/'+id,{
                       method:'DELETE',credentials:'same-origin',
                      })
                      if(!result.ok)throw Error('delete_rejected')
                      setSavedFaceId(null)
                      setPhotoImportHint('✓ حُذفت النسخة المخزنة في Cloudflare؛ الملف المحلي باقٍ حتى تغلق الكاميرا.')
                     }catch{
                      setPhotoImportHint('لم يتم حذف الملف من السحابة. تحقق من اتصالك وحاول مرة أخرى.')
                     }
                    }}>حذف من R2</button>}
                {localPhotoFaceFile&&
                  <button type="button" aria-label="إزالة الوجه المحلي"
                    className="shrink-0 rounded-full border border-white/30 px-2"
                    onClick={()=>{
                      faceRestoreCancelled.current=true
                      setLocalPhotoFaceFile(null)
                      setPhotoImportHint('يمكنك اختيار مجسم آخر؛ الملف المحفوظ في حسابك لم يُحذف.')
                      setSavedFaceId(null)
                      setStudio(prev=>({...prev,face:{...prev.face,id:'none'}}))
                    }}>×</button>}
              </div>}
          </div>}

        {camera.status !== 'ready' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-8 text-center">
            <Camera className="h-12 w-12 text-white/30" />
            <p className="text-sm text-white/70">{statusMessage}</p>
            {(camera.status === 'denied' || camera.status === 'error') && (
              <button onClick={camera.retry} className="rounded-full bg-white px-5 py-2 text-sm font-semibold text-black">
                {s('retry')}
              </button>
            )}
          </div>
        )}

        {countdown !== null && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/30">
            <span className="text-8xl font-bold tabular-nums text-white" aria-live="assertive">{countdown}</span>
          </div>
        )}

        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-4 pt-[max(1rem,env(safe-area-inset-top))]">
          <button onClick={isLive ? () => setIsLive(false) : onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur" aria-label={s('close')}>
            <X className="h-5 w-5" />
          </button>
          {!camera.recording&&!captured&&<a href="/spaktok-word#ai-director"
           className="rounded-full border border-violet-300/60 bg-[#201045]/80 px-3 py-2 text-xs font-semibold text-white backdrop-blur">
           AI 3D Studio
          </a>}

          {isLive ? (
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 rounded-md bg-[#ff3b30] px-2 py-1 text-xs font-bold text-white">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                معاينة محلية • ليس بثًا
              </span>
              <span className="rounded-md bg-black/50 px-2 py-1 text-xs tabular-nums text-white">{formatTime(liveSeconds)}</span>
            </div>
          ) : camera.recording ? (
            <span className="flex items-center gap-1.5 rounded-full bg-black/50 px-3 py-1 text-xs font-semibold text-white">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#ff3b30]" />
              {s('recording')}
            </span>
          ) : (
            <div className="flex flex-col items-start gap-1.5">
              {!faceArSelected&&visionMessage&&<span className="rounded-full bg-black/50 px-3 py-1 text-[11px] text-white/80">{visionMessage}</span>}
              {camera.previewHealth&&
                <details dir="rtl" className="relative z-30 text-xs text-white">
                  <summary className="cursor-pointer rounded-full border border-white/20 bg-black/70 px-3 py-2 tabular-nums"
                    aria-label="تفاصيل أداء المعاينة">
                    <bdi>{camera.previewHealth.fps} FPS</bdi> · الأداء
                  </summary>
                  <div className="spak-depth-floating absolute left-1/2 mt-2 w-[min(16rem,75vw)] -translate-x-1/2 space-y-1.5 rounded-depth-md p-3 text-right tabular-nums">
                    <p className="font-bold">آخر {camera.previewHealth.frames} إطاراً جديداً</p>
                    <p>زمن 95٪ من الفواصل ≤ {camera.previewHealth.p95Ms} مللي ثانية</p>
                    <p>فجوات 100 مللي ثانية فأكثر: {camera.previewHealth.longGaps}</p>
                    {camera.previewHealth.trackedPercent!==null&&<p>توفّر تتبّع الوجه: {camera.previewHealth.trackedPercent}٪</p>}
                    <p>إطارات مرّت بالمحرك: {camera.previewHealth.renderedPercent}٪</p>
                    {camera.previewHealth.renderedPercent<100&&<p className="text-amber-200">بعض الإطارات لم تمرّ بمعالجة الفلاتر.</p>}
                    <p className="text-[11px] text-white/70">قياس محلي للمعاينة، يتجدد تلقائياً.</p>
                  </div>
                </details>}
              {camera.handMode!=='off'&&faceArSelected&&
                <span className="rounded-full bg-black/65 px-3 py-1 text-[10px] font-medium text-white/85">
                  Hand interaction: {camera.handMode==='grabbed'?'holding object':camera.handMode==='returning'?'returning to face':'pinch near wearable'}
                </span>}
              {camera.gpu2Active&&camera.gpu2Metrics&&
                <span className="rounded-full border border-white/15 bg-black/65 px-2.5 py-1 font-mono text-[10px] tabular-nums text-white/80"
                  title="CPU render submission time, not GPU execution time">
                  GPU2 • CPU {camera.gpu2Metrics.cpuRenderMs.toFixed(1)}ms • {camera.gpu2Metrics.drawCalls} draws • {camera.gpu2Metrics.passes} passes
                </span>}
            </div>
          )}

          <div className="flex flex-col gap-3">
            {camera.hasMultipleCameras && (
              <button onClick={camera.flip} className="spak-pressable shadow-depth-raised flex h-10 w-10 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur" aria-label={s('flip')}>
                <RefreshCw className="h-5 w-5" />
              </button>
            )}
            {camera.torchSupported && (
              <button
                onClick={() => camera.setTorch(!camera.torchOn)}
                className={cn('spak-pressable flex h-10 w-10 items-center justify-center rounded-full backdrop-blur', camera.torchOn ? 'bg-white text-black shadow-depth-raised' : 'bg-black/40 text-white shadow-depth-raised')}
                aria-label={s('flash')}
                aria-pressed={camera.torchOn}
              >
                <Zap className="h-5 w-5" />
              </button>
            )}
            {!isLive && mode !== 'live' && (
              <button
                onClick={() => setTimerSeconds((value) => (value === 0 ? 3 : value === 3 ? 10 : 0))}
                className={cn('spak-pressable relative flex h-10 w-10 items-center justify-center rounded-full backdrop-blur', timerSeconds ? 'bg-white text-black shadow-depth-raised' : 'bg-black/40 text-white shadow-depth-raised')}
                aria-label={`${s('timer')} ${timerSeconds || ''}`}
              >
                <Timer className="h-5 w-5" />
                {timerSeconds > 0 && <span className="absolute -bottom-1 -end-1 rounded-full bg-[#3155ff] px-1 text-[9px] font-bold text-white">{timerSeconds}</span>}
              </button>
            )}
            <button
              onClick={() => {setShowPanel(value=>!value);setShowFaceTray(false)}}
              className={cn('spak-pressable flex h-10 w-10 items-center justify-center rounded-full backdrop-blur', showPanel ? 'bg-white text-black shadow-depth-raised' : 'bg-black/40 text-white shadow-depth-raised')}
              aria-label="إعدادات الاستوديو المتقدمة"
              aria-pressed={showPanel}
            >
              <SlidersHorizontal className="h-5 w-5" />
            </button>
            <button type="button" onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);camera.setCompare(true)}}
              onLostPointerCapture={()=>camera.setCompare(false)} onBlur={()=>camera.setCompare(false)}
              onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();camera.setCompare(true)}}}
              onKeyUp={e=>{if(e.key===' '||e.key==='Enter')camera.setCompare(false)}}
              onPointerUp={()=>camera.setCompare(false)} onPointerCancel={()=>camera.setCompare(false)}
              onPointerLeave={()=>camera.setCompare(false)} aria-label="اضغط باستمرار لمقارنة قبل وبعد"
              className="spak-pressable shadow-depth-raised flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white/90 backdrop-blur active:bg-[#587ae9]">
              <Eye className="size-5"/>
            </button>
          </div>
        </div>

        {camera.zoomRange && !showPanel && (
          <div className="absolute inset-x-0 bottom-48 flex justify-center gap-2">
            {[1, 2, 5].filter((value) => value <= (camera.zoomRange?.max ?? 1)).map((value) => (
              <button
                key={value}
                onClick={() => camera.setZoom(value)}
                className={cn('spak-pressable h-9 w-9 rounded-full text-xs font-semibold', camera.zoom === value ? 'bg-white text-black shadow-depth-raised' : 'bg-black/50 text-white shadow-depth-raised')}
              >
                {value}x
              </button>
            ))}
          </div>
        )}

        {!camera.recording && !captured && !showPanel &&
          <FaceMaskTray value={studio.face} onChange={onFaceChange}
            visible={showFaceTray} onToggle={()=>setShowFaceTray(v=>!v)}
            liveMode={mode==='live'} activeLive={isLive} privatePreview={privatePreview}
            firstGpuReady={Boolean(firstGpuPilotFile)}
            firstGpuBusy={firstGpuBusy} firstGpuMessage={firstGpuMessage}
            onImportFirstGpu={activateFirstGpu} onFetchFirstGpu={fetchFirstGpu}
            crownV2Ready={Boolean(crownV2File)} crownV2Busy={crownV2Busy}
            crownV2Message={crownV2Message} crownV2Preset={crownV2Preset}
            photoPresetId={studio.presetId} onPhotoPresetChange={id=>setStudio(prev=>({...prev,presetId:safePhotoLook(id),intensity:1}))}
            onCrownV2PresetChange={setCrownV2Preset} onFetchCrownV2={fetchCrownV2}
            onImportCrownV2={activateCrownV2}/>}
        {mode==='live'&&privatePreview&&initialFaceFxId===CROWN_V2_FILTER_ID&&!crownV2File&&
          <div dir="rtl" role="status" className="absolute inset-x-4 top-[max(4.75rem,env(safe-area-inset-top))] z-20 rounded-lg bg-black/85 px-3 py-2 text-center text-[11px] text-amber-100">
           <p>{crownV2Busy?'جارٍ التحقق من تاج V2 الأصلي…':crownV2Message}</p>
           {!crownV2Busy&&<a href="/" className="mt-1 inline-block font-semibold text-cyan-300 underline">العودة إلى تسجيل الدخول</a>}
          </div>}
         {mode==='live'&&studio.face.id===CROWN_V2_FILTER_ID&&
          <p dir="rtl" role="status" className="pointer-events-none absolute inset-x-4 top-[max(4.75rem,env(safe-area-inset-top))] z-20 rounded-lg bg-black/70 px-3 py-2 text-center text-[11px] text-amber-100">
           {camera.threeStatus==='ready'?'✓ تاج V2 على الرأس — فلتر تجريبي محلي':
            camera.threeStatus==='unavailable'?'⚠ تعذّر عرض تاج V2؛ تحقق من الدخول بحساب المالك':
            'جارٍ تحميل تاج V2…'}
          </p>}
        {mode==='live'&&studio.face.id===FIRST_GPU_LIVE_FILTER_ID&&
          <p dir="rtl" role="status" className="pointer-events-none absolute inset-x-4 top-[max(4.75rem,env(safe-area-inset-top))] z-20 rounded-lg bg-black/70 px-3 py-2 text-center text-[11px] text-cyan-100">
           {camera.threeStatus==='ready'?'✓ مجسم GPU الخاص مثبت بالرأس':
            camera.threeStatus==='unavailable'?'تعذّر عرض GLB الخاص؛ استخدم التاج أو الجوهرة للتجربة':
            'جارٍ تحميل GLB الخاص…'}
          </p>}
        {faceHint&&(
          <div className="pointer-events-none absolute inset-x-0 top-[max(4.75rem,env(safe-area-inset-top))] z-10 flex justify-center px-3">
            <span role="status" className="max-w-[85%] rounded-full border border-amber-200/25 bg-[#1a1c29]/80 px-3 py-1.5 text-center text-[11px] font-semibold text-amber-100 backdrop-blur-md">
              {faceHint}
            </span>
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 flex flex-col pb-[env(safe-area-inset-bottom)]">
          {isLive ? (
            <div className="flex flex-col gap-3 bg-gradient-to-t from-black/80 to-transparent p-4">
              <div dir="rtl" className="spak-depth-rest rounded-depth-md border border-cyan-300/20 bg-slate-950/65 px-3 py-2.5 text-white backdrop-blur-md">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span role="status" className="flex items-center gap-2 text-xs font-semibold text-cyan-200">
                    <span className={camera.vision==='tracking'?'h-2 w-2 rounded-full bg-emerald-400':'h-2 w-2 rounded-full bg-amber-400'}/>
                    {faceArSelected
                     ? `${selectedFaceName} · ${camera.vision!=='tracking'?'انتظار الوجه':
                         studio.face.id.startsWith('3d-')
                          ? camera.threeStatus==='ready'?'✓ الفلتر جاهز':camera.threeStatus==='unavailable'?'⚠ غير متاح':'جارٍ التجهيز'
                          : '✓ مؤثر ثنائي الأبعاد'}`
                     : camera.vision==='tracking'?'الصورة الأصلية · ✓ الوجه متتبَّع'
                       :camera.vision==='loading'?'تحميل التتبع…':'الصورة الأصلية · وجّه وجهك نحو الكاميرا'}
                  </span>
                  <button type="button" onClick={()=>setShowLiveMeshDetails(v=>!v)}
                   aria-expanded={showLiveMeshDetails}
                   className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/80">
                    {showLiveMeshDetails?'إخفاء تفاصيل الشبكة':'تفاصيل الشبكة'}
                  </button>
                </div>
                <label className="mt-2 flex items-center gap-2 border-t border-white/10 pt-2 text-[11px] text-slate-100">
                  <input type="checkbox" checked={smartPhoto} onChange={e=>setSmartPhoto(e.target.checked)}
                    aria-label="تفعيل الإضاءة الفوتوغرافية المتكيّفة"/>
                  إضاءة فوتوغرافية ذكية · معايرة محلية، دون تغيير ملامح الوجه
                </label>
                {showLiveMeshDetails&&<div className="mt-2 space-y-2 border-t border-white/10 pt-2 text-[11px] leading-5 text-slate-300">
                  <p>تتبّع {camera.vision==='tracking'?478:'—'} نقطة · FPS {camera.previewFps??'—'} ·
                   شبكة النحت الإضافية {liveMeshQa||liveFaceOptIn?'مفعّلة':'متوقفة لتوفير الأداء'}
                  </p>
                  <p>فلتر PBR يستخدم شبكة الوجه الأساسية، ولا يحتاج شبكة النحت أو رسم خطوطها.</p>
                  <p>الإضاءة: {liveLookActive?'تم تطبيق الإعداد المختار':'أصلية'}. هذه معاينة محلية، وليست بثًا عامًا.</p>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={liveMeshQa} onChange={e=>setLiveMeshQa(e.target.checked)}/>
                    إظهار خطوط الشبكة للفحص فقط
                  </label>
                </div>}
              </div>
              {showLiveSculptPanel&&<div dir="rtl" className="space-y-2 rounded-2xl border border-white/15 bg-black/70 p-3 text-white backdrop-blur-md">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex min-w-0 items-center gap-2 text-xs font-semibold">
                    <input type="checkbox" checked={liveFaceOptIn}
                      onChange={e=>{
                        setLiveFaceOptIn(e.target.checked)
                        if(e.target.checked)setShowLiveSculptPanel(true)
                      }}/>
                    تعديل ملامح الوجه
                  </label>
                  <button type="button"
                    onClick={()=>{setShowPanel(false);setShowLiveSculptPanel(v=>!v)}}
                    aria-expanded={showLiveSculptPanel}
                    className="rounded-lg bg-cyan-600/30 px-3 py-2 text-xs font-semibold text-cyan-100">
                    {showLiveSculptPanel?'إخفاء أدوات الضبط':'ضبط الفك · العين · الأنف'}
                  </button>
                </div>
                {liveFaceOptIn&&<p role="status" className={camera.liveMeshInfo?.warpActive
                 ?'text-[11px] text-emerald-300':'text-[11px] text-amber-200'}>
                  {!camera.liveMeshInfo?.tracking?'في انتظار تتبّع وجه واضح'
                   :camera.liveMeshInfo.warpActive
                     ?'✓ خريطة تعديل المثلثات محسوبة وجاهزة للعرض'
                     :'التتبّع نشط، لكن خريطة التعديل غير صالحة حاليًا؛ تظهر الصورة الأصلية'}
                </p>}
                {showLiveSculptPanel&&<div className="max-h-[30dvh] space-y-2 overflow-y-auto overscroll-contain border-t border-white/10 pt-2">
                  {!liveFaceOptIn&&<p className="text-[11px] text-white/65">فعّل تعديل الملامح لتجربة تأثيراتك المباشرة.</p>}
                  {sculptOptions.map(option=><label key={option.key} className="block text-xs text-white/90">
                    <span className="flex justify-between">
                      <span>{option.name}</span>
                      <span className="tabular-nums text-cyan-200">{Math.round(liveSculpt[option.key]*100)}%</span>
                    </span>
                    <input type="range" min={0} max={.65} step={.01}
                      value={liveSculpt[option.key]} disabled={!liveFaceOptIn}
                      onChange={e=>setLiveSculpt(prev=>({...prev,[option.key]:Number(e.target.value)}))}
                      className="h-7 w-full accent-cyan-400 disabled:opacity-40" aria-label={option.name}/>
                  </label>)}
                  <button type="button"
                    className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-rose-100"
                    onClick={()=>{setLiveFaceOptIn(false);setLiveSculpt({jaw:0,chin:0,eyes:0,nose:0})}}>
                    إعادة الوجه إلى صورته الأصلية
                  </button>
                </div>}
                <p className="text-[11px] text-white/55">اضغط مطولًا على زر العين بالأعلى للمقارنة قبل وبعد. المعاينة لا تنشر البث.</p>
              </div>}
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => {
                  setShowPanel(false)
                  setShowLiveSculptPanel(false)
                  setShowFaceTray(v=>!v)
                }} aria-expanded={showFaceTray}
                  className="min-w-0 flex-1 rounded-full bg-white/20 px-3 py-2.5 text-xs font-semibold text-white">
                  {showFaceTray?'إغلاق الفلاتر':'فلاتر الوجه 3D'}
                </button>
                <button type="button" onClick={() => {
                  setShowPanel(false)
                  setShowFaceTray(false)
                  setShowLiveSculptPanel(v=>!v)
                }} aria-expanded={showLiveSculptPanel}
                  className="rounded-full bg-cyan-700/50 px-3 py-2.5 text-xs font-semibold text-cyan-100">
                  {showLiveSculptPanel?'إغلاق النحت':'نحت'}
                </button>
                <button onClick={() => setIsLive(false)} className="rounded-full bg-[#ff3b30] px-4 py-2.5 text-xs font-bold text-white">
                  إنهاء المعاينة
                </button>
              </div>
              {showPanel && <StudioPanel state={studio} onChange={setStudio} captureFrame={camera.captureAnalysisFrame} tabs={['face', 'beauty', 'filters']} />}
            </div>
          ) : (
            <>
              {showPanel && !camera.recording &&
                <div className="max-h-[29dvh] overflow-y-auto rounded-t-3xl border-t border-white/10 bg-[#0b1022]/85 backdrop-blur-xl">
                  <div className="sticky top-0 z-10 flex justify-between bg-[#0b1022]/95 px-4 py-2 text-xs font-bold text-[#b9c9ff]">
                    <span>أدوات الاستوديو</span>
                    <button onClick={()=>{setShowPanel(false);setShowFaceTray(true)}}
                      className="rounded-full border border-white/15 px-3 py-1 text-white">إغلاق ×</button>
                  </div>
                  <StudioPanel state={studio} onChange={setStudio} captureFrame={camera.captureAnalysisFrame}/>
                </div>}

              <div className="flex flex-col gap-4 bg-black/60 px-6 pb-5 pt-4 backdrop-blur-xl">
                {mode === 'live' && (
                  <>
                  <div dir="rtl" className="space-y-2 rounded-xl border border-white/15 bg-slate-950/70 p-3">
                    <label className="block text-xs font-semibold text-white/85">إضاءة البث (لا تغيّر ملامح الوجه)</label>
                    <select value={liveLook} onChange={e=>setLiveLook(e.target.value as RealityLook)}
                     disabled={isLive}
                     className="w-full rounded-lg bg-white/10 p-2 text-sm text-white">
                      <option value="original" className="bg-slate-900">الصورة الأصلية</option>
                      <option value="natural-light" className="bg-slate-900">تحسين الإضاءة الطبيعي</option>
                      <option value="studio-glow" className="bg-slate-900">إضاءة استوديو ناعمة</option>
                    </select>
                    <label className="flex items-center gap-2 text-xs">
                     <input type="checkbox" checked={smartPhoto}
                      onChange={e=>setSmartPhoto(e.target.checked)}/>
                     تكيّف الضوء والألوان مع الكاميرا تلقائيًا (محلي، اختياري)
                    </label>
                    <label className="flex items-center gap-2 text-xs">
                     <input type="checkbox" checked={liveFaceOptIn}
                      onChange={e=>setLiveFaceOptIn(e.target.checked)} />
                     تفعيل أدوات تعديل شبكة وجهي عند المعاينة (اختياري)
                    </label>
                    <p className="text-[10px] text-white/50">إذا كان أحد مجسمات الوجه مفعّلًا، يبقى ظاهرًا ولا نستبدله تلقائيًا بفلتر نحت الوجه.</p>
                  </div>
                  <input
                    value={liveTitle}
                    onChange={(event) => setLiveTitle(event.target.value)}
                    placeholder={s('liveTitle')}
                    maxLength={80}
                    className="spak-depth-inset rounded-depth-md px-4 py-2.5 text-sm text-white outline-none placeholder:text-white/40"
                  />
                  </>
                )}
                <div className="flex items-center justify-between">
                  <span className="w-12" />
                  <button
                    onClick={handleShutter}
                    disabled={camera.status !== 'ready'}
                    className="spak-pressable relative flex h-20 w-20 items-center justify-center disabled:opacity-50"
                    aria-label={mode === 'live' ? 'بدء المعاينة المحلية' : modeLabel(mode)}
                  >
                    <svg className="absolute inset-0 -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
                      <circle cx="40" cy="40" r="37" fill="none" stroke="currentColor" strokeWidth="4" className="text-white/90" />
                      {camera.recording && (
                        <circle cx="40" cy="40" r="37" fill="none" stroke="#ff3b30" strokeWidth="4" strokeDasharray={232.5} strokeDashoffset={232.5 * (1 - progress)} />
                      )}
                    </svg>
                    {mode === 'live' ? (
                      <span className="spak-orb shadow-depth-raised flex h-16 w-16 items-center justify-center rounded-full bg-[#ff3b30] text-white">
                        <Radio className="h-7 w-7" />
                      </span>
                    ) : (
                      <span
                        className={cn(
                          'transition-all',
                          mode === 'photo' ? 'spak-orb shadow-depth-raised h-16 w-16 rounded-full bg-white' : camera.recording ? 'h-7 w-7 rounded-md bg-[#ff3b30]' : 'spak-orb shadow-depth-raised h-16 w-16 rounded-full bg-[#ff3b30]',
                        )}
                      />
                    )}
                  </button>
                  <span className="w-12 text-center text-[10px] text-white/50">
                    {camera.resolution ? `${Math.max(camera.resolution.width, camera.resolution.height)}p` : ''}
                  </span>
                </div>
                <div className="flex justify-center gap-5 overflow-x-auto scrollbar-hide" role="tablist">
                  {modes.map((value) => (
                    <button
                      key={value}
                      role="tab"
                      aria-selected={mode === value}
                      disabled={camera.recording}
                      onClick={() => setMode(value)}
                      className={cn('shrink-0 text-sm font-semibold transition-colors', mode === value ? 'text-white' : 'text-white/45')}
                    >
                      {modeLabel(value)}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {captured && (
          <div className="absolute inset-0 z-10 bg-black">
            {captured.kind === 'photo' ? (
              <img src={captured.url || "/placeholder.svg"} alt="" className="absolute inset-0 h-full w-full object-cover" />
            ) : (
              <video src={captured.url} autoPlay loop playsInline controls={false} className="absolute inset-0 h-full w-full object-cover" />
            )}
            {captured.kind==='photo'&&!storyEditing&&
              <button type="button" onClick={()=>setStoryEditing(true)}
                className="spak-pressable shadow-depth-raised absolute right-4 top-[max(4rem,env(safe-area-inset-top))] z-10 rounded-full border border-[#b7c8ff]/35 bg-[#2d4b9b]/85 px-5 py-2.5 text-sm font-bold text-white backdrop-blur-xl">
                ✨ تحويل إلى قصة
              </button>}
            <div className="absolute inset-x-0 top-0 p-4 pt-[max(1rem,env(safe-area-inset-top))]">
              <button onClick={() => { if (uploading) uploadAbortRef.current?.abort(); setCaptured(null) }} className="spak-pressable shadow-depth-raised flex h-10 w-10 items-center justify-center rounded-full bg-black/40 text-white" aria-label={s('retake')}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="absolute inset-x-0 bottom-0 flex flex-col gap-3 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
              {uploadMessage && (
                <p role="status" aria-live="polite" dir="rtl" className="rounded-xl bg-black/80 px-3 py-2 text-center text-sm text-white">{uploadMessage}</p>
              )}
              {uploading && (
                <div className="flex flex-col gap-1" role="status" aria-label="رفع الفيديو" dir="rtl">
                  <span className="text-xs text-white">جارٍ الرفع: {uploadProgress}%</span>
                  <div className="h-2 w-full rounded-full bg-white/20"><div className="h-full rounded-full bg-[#3155ff]" style={{ width: `${uploadProgress}%` }} /></div>
                </div>
              )}
              <div className="flex items-center justify-between gap-4">
              <a
                href={captured.url}
                download={`spaktok-${Date.now()}.${captured.kind === 'photo' ? 'jpg' : captured.blob.type.includes('mp4') ? 'mp4' : 'webm'}`}
                className="spak-pressable shadow-depth-raised flex items-center gap-2 rounded-full bg-white/15 px-5 py-3 text-sm font-semibold text-white backdrop-blur"
              >
                <Download className="h-5 w-5" />
                {s('save')}
              </a>
              <button
                type="button"
                onClick={() => {
                  if (uploadCompleted) onClose()
                  else if (captured.kind === 'video') void submitCapturedVideo()
                  else setUploadMessage('نشر الصور غير متاح حاليًا. يمكنك حفظ الصورة.')
                }}
                disabled={uploadChecking || uploading}
                className="spak-pressable shadow-depth-raised flex items-center gap-2 rounded-full bg-[#3155ff] px-5 py-3 text-sm font-bold text-white disabled:opacity-50"
              >
                <Send className="h-5 w-5" />
                {uploadCompleted ? 'إغلاق' : uploading ? `${uploadProgress}%` : uploadChecking ? 'تحقق...' : captured.kind === 'photo' ? 'نشر الصورة' : uploadEnabled ? 'رفع للمراجعة' : 'النشر قيد الإعداد'}
              </button>
              </div>
            </div>
            {captured.kind==='photo'&&storyEditing&&
              <StoryComposer imageUrl={captured.url} onBack={()=>setStoryEditing(false)}/>}
          </div>
        )}
      </div>
    </div>
  )
}
