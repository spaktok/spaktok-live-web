'use client'

import {useState} from 'react'
import Link from 'next/link'
import {SafeLiveCamera} from '@/components/spaktok/safe-live-camera'

/** Public, permission-gated LOCAL camera QA entry.
 * No authentication bypass for account APIs. Only mounts getUserMedia after
 * explicit user action; does not transmit, publish, save or upload any stream.
 */
export default function LiveStudioPreviewPage(){
 const [open,setOpen]=useState(false)
 if(open)return <SafeLiveCamera privatePreview initialMode="live" initialFaceFxId="3d-royal-crown-v2" onClose={()=>setOpen(false)}/>
 return <main dir="rtl" className="min-h-dvh bg-[#070a12] px-5 py-14 text-white">
  <section className="spak-depth-modal mx-auto max-w-xl space-y-6 rounded-depth-xl p-6 sm:p-9">
   <p className="text-sm font-semibold tracking-wider text-cyan-300">SpakTok Reality • Local Live QA</p>
   <h1 className="text-3xl font-bold leading-snug">تجربة تاج V2 الأصلي فقط — دون بديل هندسي</h1>
   <p className="text-sm leading-7 text-slate-300">
    هذه المعاينة تطلب ملف تاج V2 الأصلي الخاص بحساب المالك. عند فشل التحميل يُعرض الوجه دون تاج، ولا يُستخدم التاج القديم أو رسم هندسي بديل. لا تبدأ الكاميرا إلا بموافقتك.
   </p>
   <div className="rounded-xl border border-amber-300/20 bg-amber-300/5 p-4 text-sm leading-7 text-amber-100">
    <strong>معاينة محلية فقط:</strong> لا يبدأ بث للجمهور، ولا تُرسل صور الوجه أو نقاط التتبع إلى خادم
    من خلال هذه التجربة. لا تعمل كل المزايا الحسابية قبل تهيئة البنية الخلفية.
   </div>
   <div className="rounded-xl border border-amber-300/25 bg-amber-400/10 p-4 text-sm leading-7 text-amber-100" role="note">
    <strong>مهم بخصوص تاج V2 الخاص:</strong> لا يكفي فتح رابط المعاينة التجريبية. يجب تسجيل الدخول أولًا بحساب المالك على نطاق الإنتاج الذي أُعدّت عليه خدمات الحسابات. لن يمنح تسجيل الدخول للحساب العادي إذن الوصول إلى تاج المالك الخاص.
    <a href="https://v0-spaktok-elite-app.vercel.app/" className="mt-2 block font-bold text-cyan-200 underline">فتح تطبيق Spaktok الرئيسي لتسجيل الدخول</a>
   </div>
   <button type="button" onClick={()=>setOpen(true)}
    className="spak-pressable shadow-depth-raised w-full rounded-depth-md bg-gradient-to-l from-amber-600 to-yellow-400 px-6 py-4 text-center text-base font-bold text-slate-950">
    👑 جرّب تاجك الأصلي V2 على الوجه — نسخة التطوير الخاصة
   </button>
   <p className="text-xs leading-6 text-slate-400">
    إذا لم يظهر طلب السماح بالكاميرا داخل متصفح التطبيق، افتح هذا الرابط في Chrome،
    ثم اسمح باستخدام الكاميرا من إعدادات الموقع. تحتاج الكاميرا إلى HTTPS.
   </p>
   <Link href="/avatar-studio" className="spak-pressable shadow-depth-rest block rounded-depth-md border border-violet-400/40 bg-violet-700/20 px-4 py-3 text-center text-sm font-semibold text-violet-100">
    Avatar Studio — استيراد شخصية 3D وتحريكها بتعابير الوجه
   </Link>
   <Link href="/reality-studio" className="block text-center text-sm font-semibold text-cyan-300 underline">
    العودة إلى استوديو المجسمات والمؤثرات
   </Link>
  </section>
 </main>
}
