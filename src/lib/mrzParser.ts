import { ExtractedDocumentData } from "./gemini";

function formatMrzDate(
  yymmdd: string,
  mode: "dob" | "expiry",
): string {
  if (!/^\d{6}$/.test(yymmdd)) return "";
  const yy = parseInt(yymmdd.substring(0, 2), 10);
  const mm = yymmdd.substring(2, 4);
  const dd = yymmdd.substring(4, 6);
  const currentYY = new Date().getFullYear() % 100;

  let fullYear: number;
  if (mode === "dob") {
    fullYear = yy > currentYY ? 1900 + yy : 2000 + yy;
  } else {
    fullYear = yy >= 70 ? 1900 + yy : 2000 + yy;
  }
  return `${fullYear}-${mm}-${dd}`;
}

export function parseMRZString(mrzText: string): ExtractedDocumentData | null {
  const text = mrzText.replace(/\s+/g, "").toUpperCase();
  if (text.length < 60) return null;

  const pIndex = text.search(/[PIAC]/);
  if (pIndex === -1) return null;

  const mrzData = text.substring(pIndex);
  if (mrzData.length < 60) return null;

  let givenNames = "";
  let surname = "";
  let documentNumber = "";
  let issuingCountry = "";
  let nationality = "";
  let dob = "";
  let expiryDate = "";
  let gender: "M" | "F" | "" = "";
  let documentType: ExtractedDocumentData["documentType"] = "other";

  if (mrzData[0] === "P") {
    documentType = "passport";
    const line1 = mrzData.substring(0, 44);
    const line2 = mrzData.substring(44, 88);

    issuingCountry = line1.substring(2, 5).replace(/</g, "").trim();
    const nameData = line1.substring(5).split("<<");
    surname = (nameData[0] || "")
      .replace(/</g, " ")
      .replace(/[^A-Z ]/g, "")
      .trim();
    givenNames = (nameData[1] || "")
      .replace(/</g, " ")
      .replace(/[^A-Z ]/g, "")
      .trim();

    documentNumber = line2
      .substring(0, 9)
      .replace(/</g, "")
      .replace(/O/g, "0")
      .trim();

    if (line2.length >= 27) {
      nationality = line2.substring(10, 13).replace(/</g, "").trim();
      dob = formatMrzDate(line2.substring(13, 19), "dob");
      const g = line2.charAt(20);
      gender = g === "M" || g === "F" ? g : "";
      expiryDate = formatMrzDate(line2.substring(21, 27), "expiry");
    }
  } else {
    documentType = mrzData[0] === "A" || mrzData[0] === "C" ? "residency_visa" : "national_id";
    const line1 = mrzData.substring(0, 30);
    const line2 = mrzData.substring(30, 60);
    const line3 = mrzData.substring(60, 90);

    issuingCountry = line1.substring(2, 5).replace(/</g, "").trim();
    documentNumber = line1
      .substring(5, 14)
      .replace(/</g, "")
      .replace(/O/g, "0")
      .trim();

    if (line2.length >= 18) {
      dob = formatMrzDate(line2.substring(0, 6), "dob");
      const g = line2.charAt(7);
      gender = g === "M" || g === "F" ? g : "";
      expiryDate = formatMrzDate(line2.substring(8, 14), "expiry");
      nationality = line2.substring(15, 18).replace(/</g, "").trim();
    }

    const nameData = line3.split("<<");
    surname = (nameData[0] || "")
      .replace(/</g, " ")
      .replace(/[^A-Z ]/g, "")
      .trim();
    givenNames = (nameData[1] || "")
      .replace(/</g, " ")
      .replace(/[^A-Z ]/g, "")
      .trim();
  }

  if (!surname && !givenNames && !documentNumber) {
    return null;
  }

  const fullNameEnglish = `${givenNames} ${surname}`.trim();
  return {
    documentType,
    givenNames,
    surname,
    fullNameArabic: "",
    fullNameEnglish,
    documentNumber,
    nationality,
    dob,
    expiryDate,
    gender,
    issuingCountry,
  };
}
