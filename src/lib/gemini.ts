export type ScannedDocumentType =
  | "passport"
  | "national_id"
  | "residency_visa"
  | "other";

export interface ExtractedDocumentData {
  documentType: ScannedDocumentType;
  givenNames: string;
  surname: string;
  fullNameArabic: string;
  fullNameEnglish: string;
  documentNumber: string;
  nationality: string;
  dob: string;
  expiryDate: string;
  gender: "M" | "F" | "";
  issuingCountry: string;
}

export interface CompressedImageResult {
  dataUrl: string;
  base64: string;
  mimeType: string;
}

/**
 * Compresses and resizes an image file using canvas so max dimension <= 1200px
 * and outputs JPEG at 0.75 quality for fast AI upload and Realtime broadcast.
 */
export function compressImageForBridge(
  file: File,
  maxDimension = 1200,
  quality = 0.75,
): Promise<CompressedImageResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Failed to read image file"));
        return;
      }

      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas context unavailable"));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const mimeType = "image/jpeg";
        const dataUrl = canvas.toDataURL(mimeType, quality);
        const base64 = dataUrl.split(",")[1] || "";
        resolve({ dataUrl, base64, mimeType });
      };
      img.onerror = () => reject(new Error("Invalid image file"));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error("Failed to read image file"));
    reader.readAsDataURL(file);
  });
}

export async function scanDocumentImage(
  imageBase64: string,
  mimeType = "image/jpeg",
): Promise<ExtractedDocumentData> {
  const response = await fetch("/api/gemini/scan-document", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ imageBase64, mimeType }),
  });

  const rawText = await response.text();
  let payload: any = {};
  try {
    payload = rawText ? JSON.parse(rawText) : {};
  } catch {
    payload = {};
  }
  if (!response.ok) {
    throw new Error(
      payload?.error || `Failed to analyze document (HTTP ${response.status})`,
    );
  }

  const raw = payload?.data || {};
  const validTypes: ScannedDocumentType[] = [
    "passport",
    "national_id",
    "residency_visa",
    "other",
  ];
  const documentType: ScannedDocumentType = validTypes.includes(raw.documentType)
    ? raw.documentType
    : "other";

  const givenNames = String(raw.givenNames || "").trim();
  const surname = String(raw.surname || "").trim();
  const fullNameEnglish =
    String(raw.fullNameEnglish || "").trim() ||
    `${givenNames} ${surname}`.trim();
  const fullNameArabic = String(raw.fullNameArabic || "").trim();
  const documentNumber = String(raw.documentNumber || "")
    .trim()
    .toUpperCase();
  const rawGender = String(raw.gender || "")
    .trim()
    .toUpperCase();
  const gender: "M" | "F" | "" =
    rawGender === "M" || rawGender === "F" ? rawGender : "";

  return {
    documentType,
    givenNames,
    surname,
    fullNameArabic,
    fullNameEnglish,
    documentNumber,
    nationality: String(raw.nationality || "").trim(),
    dob: String(raw.dob || "").trim(),
    expiryDate: String(raw.expiryDate || "").trim(),
    gender,
    issuingCountry: String(raw.issuingCountry || "").trim(),
  };
}

export async function generateText(prompt: string): Promise<string> {
  try {
    const response = await fetch("/api/gemini/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt }),
    });
    const rawText = await response.text();
    let payload: any = {};
    try {
      payload = rawText ? JSON.parse(rawText) : {};
    } catch {
      payload = {};
    }
    if (!response.ok) {
      throw new Error(
        payload?.error || `Gemini API error (HTTP ${response.status})`,
      );
    }
    return payload?.text || "";
  } catch (error) {
    console.error("Gemini API Error:", error);
    return "حدث خطأ أثناء الاتصال بالذكاء الاصطناعي.";
  }
}
