import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: "20mb" }));

function getServerGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

app.post("/api/gemini/scan-document", async (req, res) => {
  try {
    const { imageBase64, mimeType } = req.body || {};
    if (!imageBase64 || typeof imageBase64 !== "string") {
      return res.status(400).json({ error: "Missing imageBase64 payload." });
    }

    const ai = getServerGeminiClient();
    const safeMimeType =
      typeof mimeType === "string" && mimeType.startsWith("image/")
        ? mimeType
        : "image/jpeg";

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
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
              description: "Passport, National ID (NNI), or Residency/Visa number",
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
    });

    let jsonStr = (response.text || "{}").trim();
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

    const parsed = JSON.parse(jsonStr);
    return res.json({ data: parsed });
  } catch (err: any) {
    console.error("Scan document error:", err);
    const status = err?.status || 500;
    return res.status(status >= 400 && status < 600 ? status : 500).json({
      error: err?.message || "Failed to analyze document image.",
    });
  }
});

app.post("/api/gemini/generate", async (req, res) => {
  try {
    const { prompt } = req.body || {};
    if (!prompt || typeof prompt !== "string") {
      return res.status(400).json({ error: "Missing prompt." });
    }

    const ai = getServerGeminiClient();
    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
    });

    return res.json({ text: response.text || "" });
  } catch (err: any) {
    console.error("Gemini generate error:", err);
    const status = err?.status || 500;
    return res.status(status >= 400 && status < 600 ? status : 500).json({
      error: err?.message || "Failed to generate text.",
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
