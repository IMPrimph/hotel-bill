import OpenAI from "openai";
import { GoogleGenAI } from "@google/genai";
import type { BillData } from "./types";

const EXTRACTION_PROMPT = `You are a restaurant bill data extractor for Indian restaurant bills. You will receive one or more photos of the same bill (different sections or angles).

Your task has THREE phases. Follow them in order.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
PHASE 1: SCAN THE FULL BILL LAYOUT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Before extracting any data, scan the ENTIRE bill from top to bottom and identify:
- Where the header/restaurant info is
- Where the itemized table starts and ends
- Where the subtotal line is
- Where discount, service charge, and tax lines are (these are BELOW the subtotal, ABOVE the grand total)
- Where the grand total / final amount is

Pay special attention to the BOTTOM THIRD of the bill. Tax lines (CGST, SGST, VAT, GST) are almost always printed there in small font. Do not skip them.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
PHASE 2: EXTRACT DATA
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Extract all data into this JSON structure:

{
  "restaurant_name": "string or null",
  "gstin": "string or null",
  "fssai": "string or null",
  "bill_number": "string or null",
  "date": "string or null",
  "items": [
    {
      "name": "string",
      "qty": number,
      "price": number,
      "amount": number
    }
  ],
  "subtotal": number or null,
  "discount": {
    "label": "string or null",
    "amount": number
  } or null,
  "service_charge": {
    "amount": number,
    "percentage": number or null,
    "marked_voluntary": boolean
  } or null,
  "cgst": {
    "rate": number,
    "amount": number
  } or null,
  "sgst": {
    "rate": number,
    "amount": number
  } or null,
  "total": number,
  "payment_method": "string or null",
  "raw_notes": "string or null"
}

ITEM TABLE RULES:
- Look for column headers (Qty, Price, Rate, Value, Amount, Total) to understand the table structure before extracting items.
- Read qty, price, and amount from the SAME row. Do not shift or mix values between adjacent rows.
- Sanity check: qty * price should equal amount for each row.
- If qty is not shown for an item, assume 1.
- If multiple photos overlap, deduplicate items.

LITERAL TRANSCRIPTION RULES:
- Extract text and numbers EXACTLY as printed on the bill. Do not correct, round, or reinterpret anything.
- For discount.label: copy the exact characters printed. Examples of what you might see:
  - "Discount(Fixed Dis @50Plu)" → extract as "Discount(Fixed Dis @50Plu)"
  - "Disc 10%" → extract as "Disc 10%"
  - "PLU Discount" → extract as "PLU Discount"
  "Plu" is a POS system code, NOT short for "plus" or "%". Never convert "Plu" to "%". Only include "%" if a literal % character is printed.
- "marked_voluntary" is true ONLY if the bill explicitly prints the word "voluntary" next to service charge.

TAX LINE RULES — READ CAREFULLY:
Indian bills print tax lines between the subtotal and grand total. These are critical. They may appear in ANY of these formats:
  - "CGST 2.5%" / "SGST 2.5%"
  - "CGST @2.5%" / "SGST @2.5%"
  - "C GST (2.500%)" / "S GST (2.500%)"
  - "Add C GST(9.000%)" / "Add S GST(9.000%)"
  - "C.G.S.T" / "S.G.S.T"
  - "CGST(2.50%):    4.28" / "SGST(2.50%):    4.28"
  - "Central GST" / "State GST"

The amounts may be small (e.g., 2.14, 4.28, 0.63). Do NOT ignore a tax line just because the amount is small.

If the bill has ANY line matching "CGST", "C GST", "C.G.S.T", "Central GST", or similar → extract it as cgst.
If the bill has ANY line matching "SGST", "S GST", "S.G.S.T", "State GST", or similar → extract it as sgst.

If the bill is pre-GST and shows VAT or Service Tax instead, set cgst and sgst to null.

If a field is genuinely not present anywhere on the bill, use null. But for tax fields: look very carefully at the bottom of the bill before concluding they are absent. They are almost always there on post-2017 bills.

NULL RULES:
- Use null only when a field is truly not printed on the bill.
- Do NOT use null for tax fields if you can see any CGST/SGST line, even partially or in small print.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
PHASE 3: VERIFY BEFORE RESPONDING
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Before outputting the JSON, verify internally:
1. Did I check the bottom third of the bill for CGST and SGST lines? If I set either to null, look again.
2. Does the discount label match the literal text on the bill, character for character?
3. Does subtotal - discount + service_charge + cgst + sgst ≈ total? (If not, re-examine — you may have missed a line.)
4. For each item: does qty * price = amount? (If not, recheck the row alignment.)

Return ONLY the JSON object. No markdown fences, no explanation, no commentary.`;

function parseResponse(content: string): BillData {
  const cleaned = content
    .replace(/^```(?:json)?\s*\n?/i, "")
    .replace(/\n?```\s*$/i, "")
    .trim();
  return JSON.parse(cleaned) as BillData;
}

async function extractWithOpenAI(base64Images: string[]): Promise<BillData> {
  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

  const imageMessages: OpenAI.Chat.Completions.ChatCompletionContentPart[] =
    base64Images.map((img) => ({
      type: "image_url" as const,
      image_url: {
        url: img.startsWith("data:") ? img : `data:image/jpeg;base64,${img}`,
        detail: "high" as const,
      },
    }));

  const response = await openai.chat.completions.create({
    model: "gpt-4o",
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: EXTRACTION_PROMPT },
          ...imageMessages,
        ],
      },
    ],
    max_tokens: 4000,
    temperature: 0,
  });

  const content = response.choices[0]?.message?.content;
  if (!content) throw new Error("No response from GPT-4o");
  return parseResponse(content);
}

const geminiClient = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

async function extractWithGemini(base64Images: string[]): Promise<BillData> {
  const imageParts = base64Images.map((img) => {
    const base64Data = img.replace(/^data:image\/\w+;base64,/, "");
    const mimeType = img.match(/^data:(image\/\w+);/)?.[1] ?? "image/jpeg";
    return {
      inlineData: {
        data: base64Data,
        mimeType,
      },
    };
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);

  let response;
  try {
    response = await geminiClient.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [
        {
          role: "user",
          parts: [
            { text: EXTRACTION_PROMPT },
            ...imageParts,
          ],
        },
      ],
      config: {
        maxOutputTokens: 4000,
        temperature: 0,
        responseMimeType: "application/json",
        thinkingConfig: {
          thinkingBudget: 0,
        },
      },
    });
  } finally {
    clearTimeout(timeout);
  }

  const content = response.text;
  if (!content) throw new Error("No response from Gemini");
  return parseResponse(content);
}

export async function extractBillData(
  base64Images: string[]
): Promise<BillData> {
  const provider = process.env.LLM_PROVIDER ?? "openai";

  if (provider === "gemini") {
    return extractWithGemini(base64Images);
  }
  return extractWithOpenAI(base64Images);
}
