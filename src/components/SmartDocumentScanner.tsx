import React, { useEffect, useRef, useState } from "react";
import {
  UploadCloud,
  ScanLine,
  Camera,
  QrCode,
  Copy,
  Check,
  X,
  ClipboardPaste,
  CheckCircle2,
  UserCheck,
  UserPlus,
  RotateCcw,
  Wifi,
} from "lucide-react";
import toast from "react-hot-toast";
import { supabase } from "../lib/supabase";
import { Customer } from "../store/useStore";
import {
  compressImageForBridge,
  scanDocumentImage,
  ExtractedDocumentData,
} from "../lib/gemini";
import { parseMRZString } from "../lib/mrzParser";

export interface SmartScanResult {
  extractedData: ExtractedDocumentData;
  matchedCustomer: Customer | null;
  imagePreview?: string;
  source: "upload" | "paste" | "camera" | "qr_bridge" | "mrz";
}

interface SmartDocumentScannerProps {
  language?: string;
  customers: Customer[];
  initialScanMode?: boolean;
  scannedResult: SmartScanResult | null;
  onResult: (result: SmartScanResult) => void;
  onClear: () => void;
  onFallbackManual?: () => void;
  compact?: boolean;
}

export function matchCustomerFromScan(
  customers: Customer[],
  data: ExtractedDocumentData,
): Customer | null {
  const cleanDocNum = (data.documentNumber || "").trim().toUpperCase();
  const fullAr = (data.fullNameArabic || "").trim();
  const fullEn = (data.fullNameEnglish || "").trim().toUpperCase();
  const combinedEn = `${data.givenNames || ""} ${data.surname || ""}`
    .trim()
    .toUpperCase();

  return (
    customers.find((c) => {
      const cPassport = (c.passport_number || "").trim().toUpperCase();
      const cNationalId = (c.national_id || "").trim().toUpperCase();
      const cNameUpper = (c.name || "").trim().toUpperCase();
      const cNameTrim = (c.name || "").trim();

      if (cleanDocNum.length > 3) {
        if (
          (cPassport &&
            (cPassport === cleanDocNum ||
              cPassport.includes(cleanDocNum) ||
              cleanDocNum.includes(cPassport))) ||
          (cNationalId &&
            (cNationalId === cleanDocNum ||
              cNationalId.includes(cleanDocNum) ||
              cleanDocNum.includes(cNationalId)))
        ) {
          return true;
        }
      }

      if (fullAr.length > 4 && cNameTrim && cNameTrim === fullAr) {
        return true;
      }

      if (
        fullEn.length > 4 &&
        cNameUpper &&
        (cNameUpper === fullEn || cNameUpper.includes(fullEn))
      ) {
        return true;
      }

      if (
        combinedEn.length > 4 &&
        cNameUpper &&
        (cNameUpper === combinedEn || cNameUpper.includes(combinedEn))
      ) {
        return true;
      }

      return false;
    }) || null
  );
}

export default function SmartDocumentScanner({
  language = "ar",
  customers,
  initialScanMode = false,
  scannedResult,
  onResult,
  onClear,
  onFallbackManual,
  compact = false,
}: SmartDocumentScannerProps) {
  const isFr = language === "fr";

  // Keep bridgeId fixed for the component's lifetime so QR connection never breaks on re-render
  const [bridgeId] = useState(
    () =>
      "b_" +
      Date.now().toString(36) +
      "_" +
      Math.random().toString(36).substring(2, 6),
  );
  const bridgeUrl = `${window.location.origin}/scan-bridge?bridge_id=${bridgeId}&lang=${isFr ? "fr" : "ar"}`;
  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=170x170&data=${encodeURIComponent(bridgeUrl)}`;

  const [showQrBridge, setShowQrBridge] = useState(false);
  const [bridgeConnected, setBridgeConnected] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [scanMode, setScanMode] = useState(initialScanMode);
  const [mrzInput, setMrzInput] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeProgress, setAnalyzeProgress] = useState(0);

  const scanInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // Keep latest customers & callbacks in refs for paste & broadcast listeners
  const customersRef = useRef(customers);
  customersRef.current = customers;
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  const processExtractedData = (
    extractedData: ExtractedDocumentData,
    source: SmartScanResult["source"],
    imagePreview?: string,
  ) => {
    const hasUsefulData =
      Boolean(extractedData.documentNumber) ||
      Boolean(extractedData.givenNames) ||
      Boolean(extractedData.surname) ||
      Boolean(extractedData.fullNameArabic) ||
      Boolean(extractedData.fullNameEnglish);

    if (!hasUsefulData) {
      toast.error(
        isFr
          ? "Impossible de lire les données clairement, veuillez saisir manuellement"
          : "لم نتمكن من العثور على بيانات واضحة، يرجى الإدخال يدوياً",
      );
      onFallbackManual?.();
      return;
    }

    const matchedCustomer = matchCustomerFromScan(
      customersRef.current,
      extractedData,
    );

    if (matchedCustomer) {
      toast.success(
        isFr
          ? `Client trouvé : ${matchedCustomer.name}`
          : `مطابق لعميل مسجل: ${matchedCustomer.name}`,
      );
    } else {
      toast.success(
        isFr
          ? "Données extraites — Nouveau client détecté"
          : "تم استخراج البيانات بنجاح — عميل جديد",
      );
    }

    setScanMode(false);
    setShowQrBridge(false);
    onResultRef.current({
      extractedData,
      matchedCustomer,
      imagePreview,
      source,
    });
  };

  // Channel 4: Supabase Realtime Broadcast listener for Mobile QR Bridge
  useEffect(() => {
    const channelName = `visa_bridge_${bridgeId}`;
    const channel = supabase.channel(channelName);

    channel
      .on("broadcast", { event: "scan_result" }, (payload) => {
        const data = payload?.payload;
        if (data?.extractedData) {
          processExtractedData(
            data.extractedData as ExtractedDocumentData,
            "qr_bridge",
            data.imagePreview,
          );
        }
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setBridgeConnected(true);
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setBridgeConnected(false);
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridgeId]);

  // Focus hidden MRZ input when scanMode is active
  useEffect(() => {
    if (scanMode && scanInputRef.current && !isAnalyzing) {
      scanInputRef.current.focus();
    }
  }, [scanMode, isAnalyzing]);

  const handleImage = async (
    file: File,
    source: "upload" | "paste" | "camera" = "upload",
  ) => {
    if (!file.type.startsWith("image/")) {
      toast.error(
        isFr
          ? "Veuillez sélectionner un fichier image uniquement"
          : "الرجاء اختيار ملف صورة فقط",
      );
      return;
    }

    setIsAnalyzing(true);
    setAnalyzeProgress(0);

    let currentProgress = 0;
    const progressInterval = setInterval(() => {
      currentProgress += Math.floor(Math.random() * 10) + 6;
      if (currentProgress > 90) currentProgress = 90;
      setAnalyzeProgress(currentProgress);
    }, 450);

    try {
      const compressed = await compressImageForBridge(file, 1200, 0.75);
      const extractedData = await scanDocumentImage(
        compressed.base64,
        compressed.mimeType,
      );
      processExtractedData(extractedData, source, compressed.dataUrl);
    } catch (err: any) {
      console.error("Smart scan error:", err);
      toast.error(
        (isFr ? "Erreur lors de l'analyse : " : "حدث خطأ أثناء تحليل الصورة: ") +
          (err?.message || (isFr ? "Erreur inconnue" : "خطأ غير معروف")),
      );
      onFallbackManual?.();
    } finally {
      clearInterval(progressInterval);
      setAnalyzeProgress(100);
      setTimeout(() => {
        setIsAnalyzing(false);
        setAnalyzeProgress(0);
      }, 500);
    }
  };

  // Channel 2: Global Clipboard Paste (Ctrl + V) for WhatsApp Web / Telegram Desktop images
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (isAnalyzing) return;
      const clipboardData = e.clipboardData;
      if (!clipboardData) return;

      if (clipboardData.files && clipboardData.files.length > 0) {
        const file = clipboardData.files[0];
        if (file.type.startsWith("image/")) {
          e.preventDefault();
          handleImage(file, "paste");
          return;
        }
      }

      if (clipboardData.items) {
        for (let i = 0; i < clipboardData.items.length; i++) {
          const item = clipboardData.items[i];
          if (item.type.startsWith("image/")) {
            const file = item.getAsFile();
            if (file) {
              e.preventDefault();
              handleImage(file, "paste");
              return;
            }
          }
        }
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => {
      window.removeEventListener("paste", handlePaste);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAnalyzing, isFr]);

  // Channel 5: Hardware MRZ Scanner
  const handleMrzKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const parsed = parseMRZString(mrzInput);
      setMrzInput("");
      if (parsed) {
        processExtractedData(parsed, "mrz");
      } else {
        toast.error(
          isFr
            ? "Lecture MRZ impossible, veuillez saisir manuellement"
            : "لم نتمكن من قراءة باركود MRZ بدقة، يرجى الإدخال يدوياً",
        );
      }
    }
  };

  // Channel 1: Drag & Drop handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleImage(e.dataTransfer.files[0], "upload");
    }
  };

  const handleCopyBridgeLink = async () => {
    try {
      await navigator.clipboard.writeText(bridgeUrl);
      setCopiedLink(true);
      toast.success(
        isFr ? "Lien direct copié !" : "تم نسخ الرابط المباشر بنجاح!",
      );
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error(isFr ? "Impossible de copier" : "تعذر النسخ");
    }
  };

  const getDocTypeBadge = (type: ExtractedDocumentData["documentType"]) => {
    switch (type) {
      case "passport":
        return isFr ? "🛂 Passeport" : "🛂 جواز سفر";
      case "national_id":
        return isFr ? "🪪 Carte d'identité" : "🪪 هوية وطنية";
      case "residency_visa":
        return isFr ? "📑 Résidence / Visa" : "📑 إقامة / تأشيرة";
      default:
        return isFr ? "📄 Document" : "📄 مستند";
    }
  };

  // AI Verified Card view when a document was scanned
  if (scannedResult && !isAnalyzing) {
    const { extractedData, matchedCustomer, imagePreview } = scannedResult;
    const displayName =
      matchedCustomer?.name ||
      extractedData.fullNameArabic ||
      extractedData.fullNameEnglish ||
      `${extractedData.givenNames} ${extractedData.surname}`.trim();

    return (
      <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/80 via-white to-blue-50/50 p-4 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 pb-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-600 text-white text-xs font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {isFr ? "AI Vérifié" : "تم التحقق بالذكاء الاصطناعي"}
            </span>
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-blue-100 text-blue-800 text-xs font-bold">
              {getDocTypeBadge(extractedData.documentType)}
            </span>
          </div>
          <button
            type="button"
            onClick={onClear}
            className="text-xs font-semibold text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {isFr ? "Annuler et scanner un autre" : "إلغاء وفحص مستند آخر"}
          </button>
        </div>

        {/* Smart Customer Match Badge */}
        {matchedCustomer ? (
          <div className="flex items-center gap-2 bg-emerald-100/80 border border-emerald-300 text-emerald-900 px-3 py-2 rounded-xl text-xs font-bold">
            <UserCheck className="w-4 h-4 shrink-0 text-emerald-700" />
            <span>
              {isFr
                ? `Client enregistré trouvé : ${matchedCustomer.name} (Dossier lié automatiquement)`
                : `مطابق لعميل مسجل: ${matchedCustomer.name} (تم ربط الحجز بملفه تلقائياً)`}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2 bg-blue-100/80 border border-blue-300 text-blue-900 px-3 py-2 rounded-xl text-xs font-bold">
            <UserPlus className="w-4 h-4 shrink-0 text-blue-700" />
            <span>
              {isFr
                ? `Nouveau client : ${displayName} (Sera enregistré automatiquement)`
                : `عميل جديد: ${displayName} (سيتم حفظه تلقائياً في قاعدة العملاء)`}
            </span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3 items-start">
          {imagePreview && (
            <img
              src={imagePreview}
              alt="Scanned preview"
              className="w-full sm:w-28 h-24 object-cover rounded-xl border border-slate-200 bg-white shrink-0"
            />
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 flex-1 w-full text-xs">
            {extractedData.fullNameEnglish && (
              <div className="bg-white p-2 rounded-lg border border-slate-200/80">
                <div className="text-[10px] text-slate-400 font-semibold">
                  {isFr ? "Nom (Latin)" : "الاسم بالإنجليزية"}
                </div>
                <div className="font-mono font-bold text-slate-800 truncate" dir="ltr">
                  {extractedData.fullNameEnglish}
                </div>
              </div>
            )}
            {extractedData.fullNameArabic && (
              <div className="bg-white p-2 rounded-lg border border-slate-200/80">
                <div className="text-[10px] text-slate-400 font-semibold">
                  {isFr ? "Nom (Arabe)" : "الاسم بالعربية"}
                </div>
                <div className="font-bold text-slate-800 truncate" dir="rtl">
                  {extractedData.fullNameArabic}
                </div>
              </div>
            )}
            <div className="bg-white p-2 rounded-lg border border-slate-200/80">
              <div className="text-[10px] text-slate-400 font-semibold">
                {isFr ? "N° Document" : "رقم المستند"}
              </div>
              <div className="font-mono font-bold text-blue-700 truncate" dir="ltr">
                {extractedData.documentNumber || "-"}
              </div>
            </div>
            {extractedData.nationality && (
              <div className="bg-white p-2 rounded-lg border border-slate-200/80">
                <div className="text-[10px] text-slate-400 font-semibold">
                  {isFr ? "Nationalité" : "الجنسية"}
                </div>
                <div className="font-semibold text-slate-700 truncate">
                  {extractedData.nationality}
                </div>
              </div>
            )}
            {extractedData.dob && (
              <div className="bg-white p-2 rounded-lg border border-slate-200/80">
                <div className="text-[10px] text-slate-400 font-semibold">
                  {isFr ? "Date de naissance" : "تاريخ الميلاد"}
                </div>
                <div className="font-mono font-semibold text-slate-700" dir="ltr">
                  {extractedData.dob}
                </div>
              </div>
            )}
            {extractedData.expiryDate && (
              <div className="bg-white p-2 rounded-lg border border-slate-200/80">
                <div className="text-[10px] text-slate-400 font-semibold">
                  {isFr ? "Expiration" : "تاريخ الانتهاء"}
                </div>
                <div className="font-mono font-semibold text-slate-700" dir="ltr">
                  {extractedData.expiryDate}
                </div>
              </div>
            )}
            {extractedData.gender && (
              <div className="bg-white p-2 rounded-lg border border-slate-200/80">
                <div className="text-[10px] text-slate-400 font-semibold">
                  {isFr ? "Sexe" : "الجنس"}
                </div>
                <div className="font-semibold text-slate-700">
                  {extractedData.gender === "M"
                    ? isFr
                      ? "Homme (M)"
                      : "ذكر (M)"
                    : isFr
                      ? "Femme (F)"
                      : "أنثى (F)"}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) handleImage(f, "upload");
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) handleImage(f, "camera");
        }}
      />
      {/* Hidden Hardware MRZ Keyboard Emulation Input */}
      <input
        ref={scanInputRef}
        type="text"
        value={mrzInput}
        onChange={(e) => setMrzInput(e.target.value)}
        onKeyDown={handleMrzKeyDown}
        className={`fixed top-0 left-0 w-1 h-1 opacity-0 ${scanMode ? "z-50" : "-z-10 pointer-events-none"}`}
        autoComplete="off"
      />

      {/* QR Bridge View */}
      {showQrBridge ? (
        <div className="p-5 rounded-2xl border-2 border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-emerald-50/50 shadow-sm relative">
          <button
            type="button"
            onClick={() => setShowQrBridge(false)}
            className={`absolute top-3 ${isFr ? "right-3" : "left-3"} p-1.5 rounded-full bg-white border border-slate-200 text-slate-500 hover:text-slate-700`}
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="bg-white p-2.5 rounded-2xl border border-indigo-100 shadow-sm shrink-0">
              <img
                src={qrImageUrl}
                alt="QR Bridge"
                width={170}
                height={170}
                className="w-[150px] h-[150px] sm:w-[170px] sm:h-[170px] rounded-lg"
              />
            </div>

            <div className="flex-1 text-center sm:text-start space-y-2.5">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold">
                <Wifi className="w-3.5 h-3.5" />
                {bridgeConnected
                  ? isFr
                    ? "Pont en direct prêt"
                    : "الجسر اللحظي جاهز للاستقبال"
                  : isFr
                    ? "Connexion au pont..."
                    : "جاري تجهيز القناة اللحظية..."}
              </div>
              <h4 className="font-bold text-slate-800 text-base">
                {isFr
                  ? "Scannez avec votre téléphone"
                  : "امسح الرمز بكاميرا هاتفك"}
              </h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isFr
                  ? "Aucune application ni connexion requise sur le mobile. Prenez la photo et elle sera envoyée ici instantanément."
                  : "افتح الكاميرا على هاتفك وامسح الرمز لفتح صفحة التصوير السريعة دون تسجيل دخول، وستصل البيانات هنا لحظياً."}
              </p>

              <div className="flex flex-wrap gap-2 justify-center sm:justify-start pt-1">
                <button
                  type="button"
                  onClick={handleCopyBridgeLink}
                  className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
                >
                  {copiedLink ? (
                    <Check className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Copy className="w-4 h-4 text-indigo-600" />
                  )}
                  {isFr ? "Copier le lien direct" : "نسخ الرابط المباشر"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Main Dropzone + 5-channel toolbar */
        <div
          className={`${compact ? "p-4" : "p-5"} rounded-2xl border-2 border-dashed transition-all duration-200 relative overflow-hidden ${
            dragActive
              ? "border-blue-500 bg-blue-50 scale-[1.01]"
              : isAnalyzing
                ? "border-emerald-500 bg-emerald-50"
                : scanMode
                  ? "border-purple-400 bg-purple-50"
                  : "border-slate-300 bg-slate-100/80 hover:border-slate-400"
          }`}
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
          onClick={() => {
            if (!isAnalyzing && !scanMode) {
              fileInputRef.current?.click();
            }
          }}
        >
          {isAnalyzing ? (
            <div className="flex flex-col items-center justify-center text-emerald-700 py-3">
              <div className="w-16 h-16 mb-3 relative">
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
                <div className="absolute inset-0 flex items-center justify-center font-bold text-emerald-600 text-base">
                  {analyzeProgress}%
                </div>
              </div>
              <h4 className="font-bold text-base mb-0.5">
                {isFr
                  ? "Analyse de l'image en cours..."
                  : "جاري تحليل المستند..."}
              </h4>
              <p className="text-xs opacity-80">
                {isFr
                  ? "Extraction intelligente des données (Passeport / ID)"
                  : "يتم استخراج البيانات بدقة بالذكاء الاصطناعي"}
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center text-center cursor-pointer">
              <div className="flex items-center gap-3 mb-2">
                <div
                  className={`p-3 rounded-full ${scanMode ? "bg-purple-100 text-purple-600" : "bg-white shadow-sm text-blue-500"}`}
                >
                  <UploadCloud className={compact ? "w-6 h-6" : "w-7 h-7"} />
                </div>
              </div>

              <h4 className="font-bold text-slate-800 text-sm sm:text-base mb-1">
                {isFr
                  ? "Glissez-déposez le passeport/ID ou collez (Ctrl+V)"
                  : "اسحب وأفلت صورة الجواز/الهوية أو الصقها مباشرة (Ctrl + V)"}
              </h4>
              <p className="text-slate-500 text-xs mb-3 flex items-center justify-center gap-1.5 flex-wrap">
                <ClipboardPaste className="w-3.5 h-3.5 text-slate-400" />
                <span>
                  {isFr
                    ? "Cliquez pour importer, collez depuis WhatsApp/Telegram, ou utilisez :"
                    : "انقر لاختيار ملف، أو انسخ الصورة من واتساب والصقها، أو استخدم القنوات السريعة:"}
                </span>
              </p>

              {/* Multi-channel Action Buttons */}
              <div
                className="flex flex-wrap items-center justify-center gap-2 w-full"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => setShowQrBridge(true)}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm flex items-center gap-1.5 transition-colors"
                >
                  <QrCode className="w-4 h-4" />
                  {isFr ? "Scanner via Téléphone (QR)" : "مسح بكاميرا الهاتف (QR)"}
                </button>

                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm flex items-center gap-1.5 transition-colors md:hidden"
                >
                  <Camera className="w-4 h-4" />
                  {isFr ? "Caméra directe" : "تصوير مباشر"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setScanMode((prev) => !prev);
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 ${
                    scanMode
                      ? "bg-purple-600 hover:bg-purple-700 text-white animate-pulse"
                      : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <ScanLine className="w-4 h-4" />
                  {scanMode
                    ? isFr
                      ? "Lecteur MRZ actif..."
                      : "قارئ MRZ يعمل (جاهز)..."
                    : isFr
                      ? "Lecteur MRZ filaire"
                      : "قارئ MRZ السلكي"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
