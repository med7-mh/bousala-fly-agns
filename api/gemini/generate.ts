import { GoogleGenAI } from "@google/genai";

function getApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in your server environment variables.",
    );
  }
  return apiKey;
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
    const { prompt } = body;

    if (!prompt || typeof prompt !== "string") {
      return res.status(400).json({ error: "Missing prompt." });
    }

    const ai = new GoogleGenAI({ apiKey: getApiKey() });
    const primaryModel = process.env.GEMINI_MODEL || "gemini-4-hydrogen";

    let response;
    try {
      response = await ai.models.generateContent({
        model: primaryModel,
        contents: prompt,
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
          contents: prompt,
        });
      } else {
        throw modelErr;
      }
    }

    return res.status(200).json({ text: response.text || "" });
  } catch (err: any) {
    console.error("Gemini generate error:", err);
    const status = Number(err?.status) || 500;
    return res
      .status(status >= 400 && status < 600 ? status : 500)
      .json({
        error: err?.message || "Failed to generate text.",
      });
  }
}
