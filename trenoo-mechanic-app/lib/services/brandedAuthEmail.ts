import { httpsCallable } from "firebase/functions";
import { functions } from "@/lib/firebase";

export type BrandedAuthEmailType = "verifyEmail" | "resetPassword";

export interface SendBrandedAuthEmailParams {
  type: BrandedAuthEmailType;
  email: string;
  name?: string;
}

export interface SendBrandedAuthEmailResult {
  success: boolean;
  alreadyVerified: boolean;
  rateLimited: boolean;
  message: string;
}

export async function sendBrandedAuthEmail(
  params: SendBrandedAuthEmailParams
): Promise<SendBrandedAuthEmailResult> {
  try {
    const callable = httpsCallable(functions, "sendBrandedAuthEmail");
    const response = await callable({
      type: params.type,
      email: params.email.trim(),
      name: params.name?.trim() || "",
      brand: "trenomechanic",
    });

    const data = (response.data || {}) as Partial<SendBrandedAuthEmailResult>;
    return {
      success: Boolean(data.success ?? true),
      alreadyVerified: Boolean(data.alreadyVerified),
      rateLimited: false,
      message: String(data.message || "Email sent successfully."),
    };
  } catch (err: any) {
    const code = String(err?.code || "");
    const message = String(err?.message || "Failed to send email.");
    if (code.includes("resource-exhausted")) {
      return {
        success: false,
        alreadyVerified: false,
        rateLimited: true,
        message,
      };
    }
    throw err;
  }
}
