import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

interface VehicleHint {
  id: string;
  vehicleNumber: string;
  vehicleType?: string;
  companyName?: string;
  engineName?: string;
  vin?: string;
}

interface ServiceHint {
  sId: string;
  sName: string;
  vType?: string;
  subServices?: string[];
}

export interface ExtractedServiceMatch {
  sId: string;
  sName: string;
  subServices: string[];
}

export interface ExtractedRecordPayload {
  matchedVehicleId: string;
  extractedVehicleNumber: string;
  extractedVin: string;
  date: string;
  miles: string;
  hours: string;
  workshopName: string;
  invoice: string;
  invoiceAmount: string;
  paymentStatus: "Unpaid" | "Partially Paid" | "Paid";
  paidAmount: string;
  paymentMethod: string;
  matchedServices: ExtractedServiceMatch[];
  otherServiceName: string;
  description: string;
  confidence: "high" | "medium" | "low";
  warnings: string[];
}

const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);

function normalizeToken(val: string): string {
  return (val || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function normalizeDateToMmDdYyyy(rawDate: string): string {
  const trimmed = (rawDate || "").trim();
  if (!trimmed) return "";

  const mmDdYyyy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  let parsed: Date | null = null;
  if (mmDdYyyy) {
    const mm = Number(mmDdYyyy[1]);
    const dd = Number(mmDdYyyy[2]);
    const yyyy = Number(mmDdYyyy[3]);
    parsed = new Date(yyyy, mm - 1, dd);
  } else {
    const isoMatch = trimmed.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
    if (isoMatch) {
      parsed = new Date(
        Number(isoMatch[1]),
        Number(isoMatch[2]) - 1,
        Number(isoMatch[3])
      );
    } else {
      const candidate = new Date(trimmed);
      if (!isNaN(candidate.getTime())) parsed = candidate;
    }
  }

  if (!parsed || isNaN(parsed.getTime())) return "";

  const today = new Date();
  today.setHours(23, 59, 59, 999);
  if (parsed > today) {
    parsed = new Date();
  }

  const mm = String(parsed.getMonth() + 1).padStart(2, "0");
  const dd = String(parsed.getDate()).padStart(2, "0");
  const yyyy = parsed.getFullYear();
  return `${mm}-${dd}-${yyyy}`;
}

function sanitizeNumericString(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  const cleaned = String(raw).replace(/[^0-9.]/g, "").trim();
  if (!cleaned) return "";
  const parts = cleaned.split(".");
  const normalized =
    parts.length > 2 ? `${parts[0]}.${parts.slice(1).join("")}` : cleaned;
  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0) return "";
  return normalized;
}

async function verifyFirebaseIdToken(idToken: string): Promise<boolean> {
  const apiKey = process.env.NEXT_PUBLIC_F_API_KEY;
  if (!apiKey || !idToken) return false;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return false;
    const data = await res.json();
    return Array.isArray(data?.users) && data.users.length > 0;
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  try {
    const anthropicApiKey = process.env.ANTHROPIC_API_KEY?.trim();
    if (!anthropicApiKey) {
      return NextResponse.json(
        {
          error:
            "Anthropic API key is not configured on the server. Add ANTHROPIC_API_KEY to your environment variables.",
        },
        { status: 503 }
      );
    }

    // Verify logged-in Firebase user token
    const authHeader = req.headers.get("authorization") || "";
    const idToken = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";
    const isAuthenticated = await verifyFirebaseIdToken(idToken);
    if (!isAuthenticated) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in to use AI record extraction." },
        { status: 401 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "No image or PDF file was uploaded." },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { error: "Uploaded file is empty." },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { error: "File is too large. Maximum allowed size is 15 MB." },
        { status: 400 }
      );
    }

    const rawMime = (file.type || "").toLowerCase();
    const fileNameLower = (file.name || "").toLowerCase();
    const isPdf =
      rawMime === "application/pdf" || fileNameLower.endsWith(".pdf");
    const isImage =
      ALLOWED_IMAGE_TYPES.has(rawMime) ||
      /\.(jpe?g|png|webp|gif)$/i.test(fileNameLower);

    if (!isPdf && !isImage) {
      return NextResponse.json(
        {
          error:
            "Unsupported file type. Please upload a JPG, PNG, WEBP, GIF image or a PDF file.",
        },
        { status: 400 }
      );
    }

    let vehicles: VehicleHint[] = [];
    let services: ServiceHint[] = [];
    let workshops: string[] = [];

    try {
      const vehiclesRaw = formData.get("vehicles");
      if (typeof vehiclesRaw === "string") {
        vehicles = JSON.parse(vehiclesRaw);
      }
      const servicesRaw = formData.get("services");
      if (typeof servicesRaw === "string") {
        services = JSON.parse(servicesRaw);
      }
      const workshopsRaw = formData.get("workshops");
      if (typeof workshopsRaw === "string") {
        workshops = JSON.parse(workshopsRaw);
      }
    } catch {
      // Non-fatal; extraction can proceed with empty hints
    }

    const arrayBuffer = await file.arrayBuffer();
    const base64Data = Buffer.from(arrayBuffer).toString("base64");

    const mediaType = isPdf
      ? "application/pdf"
      : rawMime === "image/jpg"
      ? "image/jpeg"
      : rawMime || "image/jpeg";

    const contentBlock = isPdf
      ? {
          type: "document",
          source: {
            type: "base64",
            media_type: "application/pdf",
            data: base64Data,
          },
        }
      : {
          type: "image",
          source: {
            type: "base64",
            media_type: mediaType,
            data: base64Data,
          },
        };

    const systemPrompt = [
      "You are an expert commercial trucking fleet maintenance invoice parser.",
      "Extract maintenance / repair service record fields accurately from the uploaded invoice image or PDF.",
      "You MUST call the submit_extracted_service_record tool once with structured values.",
      "Rules:",
      "- Unit & Checkbox Selection: When a form shows both Tractor # and Trailer # (e.g., Love's / Speedco), prioritize whichever row has a ticked/checked box (✓, ☑, [x]) and cross-check against VIN and complaint text. Never pick an unchecked tractor unit when trailer is checked.",
      "- Match vehicleNumber / unit # OR VIN (extractedVin) against fleetVehicles when possible.",
      "- Vehicle Type Service Matching: Pick services from serviceCatalog whose vType aligns with the detected vehicle's vehicleType ('Truck' vs 'Trailer').",
      "- Sub-services: Include subServices ONLY when explicitly clear from invoice line items or service comments. If a matched service has subServices in catalog but the document does NOT specify which sub-service applies, return subServices: [] and NEVER guess.",
      "- If repairs are not listed in serviceCatalog, put a concise label in otherServiceName.",
      "- Payment Detection: Set paymentStatus to 'Paid' if the invoice shows payment completed (e.g. 'PAID', 'CREDIT CARD CUSTOMER', 'PAY TYPE: Credit Card / Debit / Cash / Check', 'Balance Due: $0.00', or amount paid equals total); 'Partially Paid' if partial payment was made with remaining balance > 0; otherwise 'Unpaid'. Set paidAmount (equals invoiceAmount when Paid) and paymentMethod concisely.",
      "- Workshop Name: Match knownWorkshops when possible; otherwise extract a concise shop name (e.g. \"Love's Truck Care - Cedar City, UT\") without corporate legal D/B/A boilerplate.",
      "- Exclude generic warranty disclaimers from description; keep only line items, labor/parts summary, and technician notes.",
      "- Output date strictly as MM-DD-YYYY.",
      "- Output invoiceAmount and paidAmount as plain numeric decimal strings without currency symbols or commas (e.g. '425.75').",
      "- Output miles or hours as plain integer strings without commas or units.",
      "- Never guess missing values; leave blank string '' and explain in warnings.",
    ].join("\n");

    const userPromptText = JSON.stringify(
      {
        instruction:
          "Extract the service record details from this maintenance/repair invoice document and match against these fleet vehicles and services.",
        fleetVehicles: vehicles.slice(0, 200),
        serviceCatalog: services.slice(0, 250),
        knownWorkshops: workshops.slice(0, 100),
      },
      null,
      2
    );

    const model = process.env.ANTHROPIC_MODEL?.trim() || "claude-sonnet-5-6";

    const anthropicRes = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": anthropicApiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        system: systemPrompt,
        tools: [
          {
            name: "submit_extracted_service_record",
            description:
              "Submit structured trucking service record details extracted from an invoice photo or PDF.",
            input_schema: {
              type: "object",
              properties: {
                matchedVehicleId: {
                  type: "string",
                  description:
                    "Firestore vehicle id from fleetVehicles if matched, otherwise empty string.",
                },
                extractedVehicleNumber: {
                  type: "string",
                  description:
                    "Vehicle / Truck / Trailer / Unit number printed on the active/checked section of the invoice.",
                },
                extractedVin: {
                  type: "string",
                  description:
                    "17-character VIN for the serviced unit if printed, otherwise empty string.",
                },
                date: {
                  type: "string",
                  description: "Invoice or service date in MM-DD-YYYY format.",
                },
                miles: {
                  type: "string",
                  description:
                    "Odometer / miles reading if Truck, plain digits only without commas.",
                },
                hours: {
                  type: "string",
                  description:
                    "Engine / reefer hours reading if Trailer, plain digits only without commas.",
                },
                workshopName: {
                  type: "string",
                  description:
                    "Concise repair shop, vendor, or service provider name.",
                },
                invoice: {
                  type: "string",
                  description: "Invoice or work order number.",
                },
                invoiceAmount: {
                  type: "string",
                  description:
                    "Grand total / invoice amount as a plain decimal number without $ or commas.",
                },
                paymentStatus: {
                  type: "string",
                  enum: ["Paid", "Partially Paid", "Unpaid"],
                  description:
                    "Payment status inferred from PAID stamp, PAY TYPE, BILL TO, Balance Due, or receipt details.",
                },
                paidAmount: {
                  type: "string",
                  description:
                    "Amount already paid as plain decimal number (equals invoiceAmount when Paid, empty when Unpaid).",
                },
                paymentMethod: {
                  type: "string",
                  description:
                    "Payment method if shown (e.g. 'Credit Card', 'Cash', 'Check', 'Comdata', 'EFS'), otherwise empty string.",
                },
                matchedServices: {
                  type: "array",
                  description:
                    "Services matched from serviceCatalog.",
                  items: {
                    type: "object",
                    properties: {
                      sId: { type: "string" },
                      sName: { type: "string" },
                      subServices: {
                        type: "array",
                        items: { type: "string" },
                      },
                    },
                    required: ["sName", "subServices"],
                  },
                },
                otherServiceName: {
                  type: "string",
                  description:
                    "Custom service name if a major repair item is not in serviceCatalog.",
                },
                description: {
                  type: "string",
                  description:
                    "Concise summary of line items, labor, and parts replaced.",
                },
                confidence: {
                  type: "string",
                  enum: ["high", "medium", "low"],
                },
                warnings: {
                  type: "array",
                  items: { type: "string" },
                },
              },
              required: [
                "matchedVehicleId",
                "extractedVehicleNumber",
                "extractedVin",
                "date",
                "miles",
                "hours",
                "workshopName",
                "invoice",
                "invoiceAmount",
                "paymentStatus",
                "paidAmount",
                "paymentMethod",
                "matchedServices",
                "otherServiceName",
                "description",
                "confidence",
                "warnings",
              ],
            },
          },
        ],
        tool_choice: {
          type: "auto",
        },
        messages: [
          {
            role: "user",
            content: [
              contentBlock,
              {
                type: "text",
                text: userPromptText,
              },
            ],
          },
        ],
      }),
    });

    if (!anthropicRes.ok) {
      const errBody = await anthropicRes.text();
      console.error("Anthropic API error:", anthropicRes.status, errBody);
      let detailedError =
        "AI extraction failed while communicating with Anthropic. Please verify your API key and document.";
      try {
        const parsedErr = JSON.parse(errBody);
        const apiMsg = parsedErr?.error?.message;
        if (typeof apiMsg === "string" && apiMsg.trim()) {
          detailedError = `Anthropic error (${anthropicRes.status}): ${apiMsg}`;
        }
      } catch {
        // Keep fallback error message if response body is not JSON
      }
      return NextResponse.json(
        { error: detailedError },
        { status: anthropicRes.status === 401 ? 401 : 502 }
      );
    }

    const anthropicJson = await anthropicRes.json();
    const contentBlocks = Array.isArray(anthropicJson?.content)
      ? anthropicJson.content
      : [];
    const toolUseBlock = contentBlocks.find(
      (block: { type?: string; name?: string }) =>
        block.type === "tool_use" &&
        block.name === "submit_extracted_service_record"
    );

    let rawInput: Partial<ExtractedRecordPayload> | null =
      toolUseBlock?.input && typeof toolUseBlock.input === "object"
        ? (toolUseBlock.input as Partial<ExtractedRecordPayload>)
        : null;

    // Fallback in case the model outputs raw JSON text under tool_choice: auto
    if (!rawInput) {
      const textBlock = contentBlocks.find(
        (block: { type?: string; text?: string }) =>
          block.type === "text" && typeof block.text === "string"
      );
      if (textBlock?.text) {
        const jsonMatch = textBlock.text.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          try {
            rawInput = JSON.parse(jsonMatch[0]) as Partial<ExtractedRecordPayload>;
          } catch {
            // Keep null so error below handles it cleanly
          }
        }
      }
    }

    if (!rawInput) {
      return NextResponse.json(
        { error: "AI did not return structured record data." },
        { status: 502 }
      );
    }
    const warnings: string[] = Array.isArray(rawInput.warnings)
      ? rawInput.warnings.map((w) => String(w || "").trim()).filter(Boolean)
      : [];

    // Post-process & verify vehicle match (ID -> Vehicle # -> VIN fallback)
    let matchedVehicleId = String(rawInput.matchedVehicleId || "").trim();
    const extractedVehicleNumber = String(
      rawInput.extractedVehicleNumber || ""
    ).trim();
    const extractedVin = String(rawInput.extractedVin || "").trim();

    if (
      matchedVehicleId &&
      !vehicles.some((v) => v.id === matchedVehicleId)
    ) {
      matchedVehicleId = "";
    }

    if (!matchedVehicleId && extractedVehicleNumber) {
      const targetToken = normalizeToken(extractedVehicleNumber);
      const found = vehicles.find(
        (v) => normalizeToken(v.vehicleNumber) === targetToken
      );
      if (found) matchedVehicleId = found.id;
    }

    if (!matchedVehicleId && extractedVin) {
      const targetVin = normalizeToken(extractedVin);
      if (targetVin.length >= 6) {
        const foundByVin = vehicles.find(
          (v) => v.vin && normalizeToken(v.vin) === targetVin
        );
        if (foundByVin) matchedVehicleId = foundByVin.id;
      }
    }

    const matchedVehicle = matchedVehicleId
      ? vehicles.find((v) => v.id === matchedVehicleId)
      : undefined;

    if (!matchedVehicleId) {
      warnings.push(
        extractedVehicleNumber
          ? `Unit "${extractedVehicleNumber}" did not match an existing fleet vehicle. Please select the vehicle manually.`
          : "Vehicle could not be detected on this document. Please select a vehicle."
      );
    }

    // Post-process & verify catalog service matches (prefer matching vehicleType when available)
    const matchedServices: ExtractedServiceMatch[] = [];
    const rawMatches = Array.isArray(rawInput.matchedServices)
      ? rawInput.matchedServices
      : [];
    const resolvedVehicleTypeLower = (matchedVehicle?.vehicleType || "")
      .trim()
      .toLowerCase();

    rawMatches.forEach((m) => {
      const byId = m?.sId
        ? services.find((s) => s.sId === m.sId)
        : undefined;
      const matchingNameSameType =
        m?.sName && resolvedVehicleTypeLower
          ? services.find(
              (s) =>
                s.sName.trim().toLowerCase() === m.sName.trim().toLowerCase() &&
                (s.vType || "").trim().toLowerCase() === resolvedVehicleTypeLower
            )
          : undefined;
      const byNameAnyType = m?.sName
        ? services.find(
            (s) =>
              s.sName.trim().toLowerCase() === m.sName.trim().toLowerCase()
          )
        : undefined;

      const candidate =
        byId &&
        (!resolvedVehicleTypeLower ||
          !byId.vType ||
          byId.vType.trim().toLowerCase() === resolvedVehicleTypeLower)
          ? byId
          : matchingNameSameType || byId || byNameAnyType;

      if (!candidate) return;

      const allowedSubs = candidate.subServices || [];
      const matchedSubs = Array.isArray(m.subServices)
        ? m.subServices
            .map((sub) =>
              allowedSubs.find(
                (a) =>
                  a.trim().toLowerCase() === String(sub).trim().toLowerCase()
              )
            )
            .filter((s): s is string => Boolean(s))
        : [];

      if (!matchedServices.some((x) => x.sId === candidate.sId)) {
        matchedServices.push({
          sId: candidate.sId,
          sName: candidate.sName,
          subServices: matchedSubs,
        });
      }
    });

    const sanitizedInvoiceAmount = sanitizeNumericString(
      rawInput.invoiceAmount
    );
    const rawPayStatus = String(rawInput.paymentStatus || "")
      .trim()
      .toLowerCase();
    const paymentStatus: "Unpaid" | "Partially Paid" | "Paid" =
      rawPayStatus === "paid"
        ? "Paid"
        : rawPayStatus.includes("partial")
        ? "Partially Paid"
        : "Unpaid";

    let sanitizedPaidAmount = sanitizeNumericString(rawInput.paidAmount);
    if (paymentStatus === "Paid" && !sanitizedPaidAmount) {
      sanitizedPaidAmount = sanitizedInvoiceAmount;
    } else if (paymentStatus === "Unpaid") {
      sanitizedPaidAmount = "";
    }

    const sanitizedPayload: ExtractedRecordPayload = {
      matchedVehicleId,
      extractedVehicleNumber,
      extractedVin,
      date: normalizeDateToMmDdYyyy(String(rawInput.date || "")),
      miles: sanitizeNumericString(rawInput.miles).split(".")[0] || "",
      hours: sanitizeNumericString(rawInput.hours).split(".")[0] || "",
      workshopName: String(rawInput.workshopName || "").trim(),
      invoice: String(rawInput.invoice || "").trim().slice(0, 15),
      invoiceAmount: sanitizedInvoiceAmount,
      paymentStatus,
      paidAmount: sanitizedPaidAmount,
      paymentMethod: String(rawInput.paymentMethod || "").trim(),
      matchedServices,
      otherServiceName: String(rawInput.otherServiceName || "").trim(),
      description: String(rawInput.description || "").trim(),
      confidence:
        rawInput.confidence === "high" ||
        rawInput.confidence === "medium" ||
        rawInput.confidence === "low"
          ? rawInput.confidence
          : "medium",
      warnings: Array.from(new Set(warnings)),
    };

    return NextResponse.json({ data: sanitizedPayload });
  } catch (err) {
    console.error("Extract record error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error while extracting record.",
      },
      { status: 500 }
    );
  }
}
