import React, { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Camera,
  Image as ImageIcon,
  CheckCircle2,
  AlertCircle,
  Wifi,
  WifiOff,
  Loader2,
  RotateCcw,
  Compass,
  ShieldCheck,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import {
  compressImageForBridge,
  scanDocumentImage,
  ExtractedDocumentData,
} from "../lib/gemini";

type ConnectionStatus = "connecting" | "connected" | "error";

export default function ScanBridge() {
  const [searchParams] = useSearchParams();
  const bridgeId = searchParams.get("bridge_id")?.trim() || "";
  const initialLang = searchParams.get("lang") === "fr" ? "fr" : "ar";

  const [language, setLanguage] = useState<"ar" | "fr">(initialLang);
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>("connecting");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeProgress, setAnalyzeProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successData, setSuccessData] = useState<{
    extractedData: ExtractedDocumentData;
    imagePreview: string;
  } | null>(null);

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!bridgeId) return;

    const channelName = `visa_bridge_${bridgeId}`;
    const channel = supabase.channel(channelName, {
      config: {
        broadcast: { ack: true },
      },
    });

    channelRef.current = channel;

    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        setConnectionStatus("connected");
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        setConnectionStatus("error");
      } else {
        setConnectionStatus("connecting");
      }
    });

    return () => {
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [bridgeId]);

  const handleFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setErrorMsg(
        language === "fr"
          ? "Veuillez sélectionner un fichier image valide."
          : "الرجاء اختيار ملف صورة صالح فقط.",
      );
      return;
    }

    setErrorMsg(null);
    setIsAnalyzing(true);
    setAnalyzeProgress(0);

    let currentProgress = 0;
    const progressInterval = setInterval(() => {
      currentProgress += Math.floor(Math.random() * 12) + 6;
      if (currentProgress > 90) currentProgress = 90;
      setAnalyzeProgress(currentProgress);
    }, 350);

    try {
      const compressed = await compressImageForBridge(file, 1200, 0.75);
      const extractedData = await scanDocumentImage(
        compressed.base64,
        compressed.mimeType,
      );

      if (!channelRef.current || connectionStatus !== "connected") {
        throw new Error(
          language === "fr"
            ? "La connexion avec l'ordinateur n'est pas active."
            : "الاتصال بجهاز الكمبيوتر غير نشط حالياً.",
        );
      }

      await channelRef.current.send({
        type: "broadcast",
        event: "scan_result",
        payload: {
          extractedData,
          imagePreview: compressed.dataUrl,
        },
      });

      clearInterval(progressInterval);
      setAnalyzeProgress(100);

      setTimeout(() => {
        setIsAnalyzing(false);
        setAnalyzeProgress(0);
        setSuccessData({
          extractedData,
          imagePreview: compressed.dataUrl,
        });
      }, 500);
    } catch (err: any) {
      clearInterval(progressInterval);
      setIsAnalyzing(false);
      setAnalyzeProgress(0);
      setErrorMsg(
        err?.message ||
          (language === "fr"
            ? "Une erreur est survenue lors de l'analyse."
            : "حدث خطأ أثناء تحليل الصورة أو إرسالها."),
      );
    }
  };

  const docTypeBadge = (type: ExtractedDocumentData["documentType"]) => {
    if (type === "passport") {
      return language === "fr" ? "🛂 Passeport" : "🛂 جواز سفر";
    }
    if (type === "national_id") {
      return language === "fr" ? "🪪 Carte d'identité" : "🪪 هوية وطنية";
    }
    if (type === "residency_visa") {
      return language === "fr" ? "📑 Résidence / Visa" : "📑 إقامة / تأشيرة";
    }
    return language === "fr" ? "📄 Document" : "📄 مستند";
  };

  if (!bridgeId) {
    return (
      <div
        className="min-h-screen bg-slate-900 text-white flex items-center justify-center p-6"
        dir={language === "ar" ? "rtl" : "ltr"}
      >
        <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 max-w-sm w-full text-center space-y-4 shadow-2xl">
          <div className="w-14 h-14 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center mx-auto">
            <AlertCircle className="w-8 h-8" />
          </div>
          <h1 className="text-xl font-bold">
            {language === "fr" ? "Lien de pont invalide" : "رابط الجسر غير صالح"}
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            {language === "fr"
              ? "Identifiant de pont (bridge_id) manquant. Veuillez scanner à nouveau le code QR affiché sur l'ordinateur."
              : "معرف الجسر (bridge_id) مفقود من الرابط. يرجى إعادة مسح رمز الـ QR من شاشة الكمبيوتر."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen bg-slate-50 text-slate-800 flex flex-col"
      dir={language === "ar" ? "rtl" : "ltr"}
    >
      {/* Top Header */}
      <header className="bg-slate-900 text-white px-4 py-3.5 flex items-center justify-between shadow-md">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center">
            <Compass className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="font-bold text-sm leading-tight">
              {language === "fr" ? "Scanner Mobile Bosla" : "الماسح الذكي للهاتف"}
            </div>
            <div className="text-[11px] text-slate-400">
              {language === "fr"
                ? "Pont direct vers l'ordinateur"
                : "جسر البث اللحظي للكمبيوتر"}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLanguage((l) => (l === "ar" ? "fr" : "ar"))}
            className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200"
          >
            {language === "ar" ? "FR" : "عربي"}
          </button>

          <div
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
              connectionStatus === "connected"
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                : connectionStatus === "error"
                  ? "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                  : "bg-amber-500/20 text-amber-300 border border-amber-500/30"
            }`}
          >
            {connectionStatus === "connected" ? (
              <>
                <Wifi className="w-3.5 h-3.5" />
                <span>{language === "fr" ? "Connecté" : "متصل"}</span>
              </>
            ) : connectionStatus === "error" ? (
              <>
                <WifiOff className="w-3.5 h-3.5" />
                <span>{language === "fr" ? "Erreur" : "تعذر الاتصال"}</span>
              </>
            ) : (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>
                  {language === "fr" ? "Connexion..." : "جاري الاتصال"}
                </span>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hidden Inputs */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileSelected}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileSelected}
      />

      {/* Main Content */}
      <main className="flex-1 flex flex-col items-center justify-center p-5 max-w-md mx-auto w-full">
        {isAnalyzing ? (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-lg p-8 w-full flex flex-col items-center text-center">
            <div className="w-24 h-24 mb-5 relative">
              <svg
                className="w-full h-full transform -rotate-90"
                viewBox="0 0 36 36"
              >
                <path
                  className="text-emerald-100"
                  strokeWidth="3"
                  stroke="currentColor"
                  fill="none"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
                <path
                  className="text-emerald-500 transition-all duration-300 ease-out"
                  strokeDasharray={`${analyzeProgress}, 100`}
                  strokeWidth="3"
                  strokeLinecap="round"
                  stroke="currentColor"
                  fill="none"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center font-extrabold text-emerald-600 text-xl">
                {analyzeProgress}%
              </div>
            </div>
            <h2 className="text-lg font-bold text-slate-800 mb-1">
              {language === "fr"
                ? "Analyse et envoi au PC..."
                : "جاري التحليل والإرسال للكمبيوتر..."}
            </h2>
            <p className="text-sm text-slate-500">
              {language === "fr"
                ? "Extraction intelligente des données du document"
                : "يتم استخراج البيانات بدقة عبر الذكاء الاصطناعي"}
            </p>
          </div>
        ) : successData ? (
          <div className="bg-white rounded-3xl border border-emerald-200 shadow-lg p-6 w-full space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div>
                <h2 className="font-bold text-slate-800 text-base">
                  {language === "fr"
                    ? "Données envoyées au PC !"
                    : "تم إرسال البيانات للكمبيوتر بنجاح!"}
                </h2>
                <span className="inline-block mt-1 px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-xs font-bold border border-emerald-200">
                  {docTypeBadge(successData.extractedData.documentType)}
                </span>
              </div>
            </div>

            {successData.imagePreview && (
              <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100 max-h-40 flex items-center justify-center">
                <img
                  src={successData.imagePreview}
                  alt="Scanned document"
                  className="max-h-40 object-contain"
                />
              </div>
            )}

            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-2.5 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">
                  {language === "fr" ? "Nom complet :" : "الاسم:"}
                </span>
                <span className="font-bold text-slate-800 text-end">
                  {successData.extractedData.fullNameArabic ||
                    successData.extractedData.fullNameEnglish ||
                    `${successData.extractedData.givenNames} ${successData.extractedData.surname}`.trim()}
                </span>
              </div>
              {successData.extractedData.fullNameEnglish && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">
                    {language === "fr" ? "Nom (Latin) :" : "الاسم اللاتيني:"}
                  </span>
                  <span className="font-mono font-semibold text-slate-700" dir="ltr">
                    {successData.extractedData.fullNameEnglish}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">
                  {language === "fr" ? "N° Document :" : "رقم المستند:"}
                </span>
                <span className="font-mono font-bold text-blue-700" dir="ltr">
                  {successData.extractedData.documentNumber || "-"}
                </span>
              </div>
              {successData.extractedData.nationality && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">
                    {language === "fr" ? "Nationalité :" : "الجنسية:"}
                  </span>
                  <span className="font-semibold text-slate-700">
                    {successData.extractedData.nationality}
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setSuccessData(null);
                setErrorMsg(null);
              }}
              className="w-full py-3.5 px-4 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-bold rounded-2xl flex items-center justify-center gap-2 shadow-md transition-all"
            >
              <RotateCcw className="w-5 h-5" />
              {language === "fr"
                ? "Scanner un autre document"
                : "تصوير مستند آخر"}
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-lg p-6 w-full space-y-5 text-center">
            <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-100">
              <ShieldCheck className="w-8 h-8" />
            </div>

            <div>
              <h1 className="text-xl font-bold text-slate-800 mb-1.5">
                {language === "fr"
                  ? "Capturer un Passeport ou ID"
                  : "تصوير الجواز أو البطاقة"}
              </h1>
              <p className="text-sm text-slate-500 leading-relaxed">
                {language === "fr"
                  ? "Prenez une photo claire du document. Les données apparaîtront instantanément sur l'écran de votre ordinateur."
                  : "التقط صورة واضحة لجواز السفر أو بطاقة التعريف أو التأشيرة، وستظهر البيانات فوراً على شاشة الكمبيوتر."}
              </p>
            </div>

            {errorMsg && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl p-3.5 text-sm font-medium flex items-start gap-2 text-start">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="space-y-3 pt-1">
              <button
                type="button"
                disabled={connectionStatus !== "connected"}
                onClick={() => cameraInputRef.current?.click()}
                className="w-full py-4 px-5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-bold rounded-2xl flex items-center justify-center gap-3 shadow-md shadow-emerald-600/20 transition-all active:scale-[0.99]"
              >
                <Camera className="w-6 h-6" />
                <span>
                  {language === "fr"
                    ? "Prendre une photo (Caméra)"
                    : "التقاط بكاميرا الهاتف"}
                </span>
              </button>

              <button
                type="button"
                disabled={connectionStatus !== "connected"}
                onClick={() => galleryInputRef.current?.click()}
                className="w-full py-3.5 px-5 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 font-semibold rounded-2xl flex items-center justify-center gap-3 border border-slate-200 transition-all"
              >
                <ImageIcon className="w-5 h-5 text-slate-500" />
                <span>
                  {language === "fr"
                    ? "Choisir depuis la galerie / fichiers"
                    : "اختيار من الاستوديو أو الملفات"}
                </span>
              </button>
            </div>

            <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-400">
              {language === "fr"
                ? `ID de session : ${bridgeId}`
                : `معرف الجلسة اللحظية: ${bridgeId}`}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
