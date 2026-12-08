import { GoogleGenAI, Type } from "@google/genai";

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "20mb",
    },
  },
};

function getApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in your server environment variables.",
    );
  }
  return apiKey;
}

function parseJsonResponse(text: string | undefined) {
  let jsonStr = (text || "{}").trim();
  if (jsonStr.startsWith("```json")) {
    jsonStr = jsonStr
      .replace(/^```json\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  } else if (jsonStr.startsWith("```")) {
    jsonStr = jsonStr
      .replace(/^```\s*/, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return JSON.parse(jsonStr);
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const body =
      typeof req.body === "string"
        ? JSON.parse(req.body || "{}")
        : req.body || {};
    const { imageBase64, mimeType } = body;

    if (!imageBase64 || typeof imageBase64 !== "string") {
      return res.status(400).json({ error: "Missing imageBase64 payload." });
    }

    const ai = new GoogleGenAI({ apiKey: getApiKey() });
    const safeMimeType =
      typeof mimeType === "string" && mimeType.startsWith("image/")
        ? mimeType
        : "image/jpeg";

    const requestPayload = {
      contents: {
        parts: [
          {
            inlineData: {
              data: imageBase64,
              mimeType: safeMimeType,
            },
          },
          {
            text: `Analyze this identity document, passport, or residency/visa card carefully.
Extract all fields accurately:
- documentType: classify as 'passport', 'national_id', 'residency_visa', or 'other'.
- givenNames: first and middle names as shown on the document.
- surname: family name / last name.
- fullNameArabic: the full name in Arabic script (if written in Arabic on the document, extract it exactly; if only written in Latin script, accurately transliterate it into Arabic).
- fullNameEnglish: the full name in Latin characters (uppercase or title case as on document).
- documentNumber: the passport number, national ID number (NNI), or residency/visa number (clean without extra spaces).
- nationality: nationality in Arabic or standard country name if visible, or empty string if absent.
- dob: date of birth in strict YYYY-MM-DD format (or empty string if absent).
- expiryDate: document expiry date in strict YYYY-MM-DD format (or empty string if absent).
- gender: 'M' for male, 'F' for female, or '' if unclear.
- issuingCountry: issuing country name or ISO code if visible, or empty string.`,
          },
        ],
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            documentType: {
              type: Type.STRING,
              description:
                "Classification of document: passport, national_id, residency_visa, or other",
            },
            givenNames: {
              type: Type.STRING,
              description: "First and middle names as shown on the document",
            },
            surname: {
              type: Type.STRING,
              description: "Surname / family name",
            },
            fullNameArabic: {
              type: Type.STRING,
              description:
                "Full name in Arabic script (extracted or accurately transliterated)",
            },
            fullNameEnglish: {
              type: Type.STRING,
              description: "Full name in Latin script",
            },
            documentNumber: {
              type: Type.STRING,
              description:
                "Passport, National ID (NNI), or Residency/Visa number",
            },
            nationality: {
              type: Type.STRING,
              description: "Nationality of the document holder",
            },
            dob: {
              type: Type.STRING,
              description: "Date of birth in YYYY-MM-DD format",
            },
            expiryDate: {
              type: Type.STRING,
              description: "Expiry date in YYYY-MM-DD format",
            },
            gender: {
              type: Type.STRING,
              description: "'M', 'F', or ''",
            },
            issuingCountry: {
              type: Type.STRING,
              description: "Issuing country",
            },
          },
          required: ["documentType", "givenNames", "surname", "documentNumber"],
        },
      },
    };

    const primaryModel = process.env.GEMINI_MODEL || "gemini-4-hydrogen";
    let response;
    try {
      response = await ai.models.generateContent({
        model: primaryModel,
        ...requestPayload,
      });
    } catch (modelErr: any) {
      const msg = String(modelErr?.message || "");
      const isModelNotFound =
        modelErr?.status === 404 ||
        msg.includes("404") ||
        msg.toLowerCase().includes("not found") ||
        msg.toLowerCase().includes("is not supported");
      if (isModelNotFound && primaryModel !== "gemini-2.5-flash") {
        response = await ai.models.generateContent({
          model: "gemini-2.5-flash",
          ...requestPayload,
        });
      } else {
        throw modelErr;
      }
    }

    const parsed = parseJsonResponse(response.text);
    return res.status(200).json({ data: parsed });
  } catch (err: any) {
    console.error("Scan document error:", err);
    const status = Number(err?.status) || 500;
    return res
      .status(status >= 400 && status < 600 ? status : 500)
      .json({
        error: err?.message || "Failed to analyze document image.",
      });
  }
}
