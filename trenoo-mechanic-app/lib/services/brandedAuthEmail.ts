import { httpsCallable } from "firebase/functions";
import {
  sendEmailVerification,
  sendPasswordResetEmail,
} from "firebase/auth";
import { auth, functions } from "@/lib/firebase";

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
  const cleanEmail = params.email.trim();
  try {
    const callable = httpsCallable(functions, "sendBrandedAuthEmail");
    const response = await callable({
      type: params.type,
      email: cleanEmail,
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

    // Fallback to standard Firebase Auth email if Cloud Function is not yet deployed or errored
    console.warn(
      "[sendBrandedAuthEmail] Cloud Function fallback triggered:",
      code,
      message
    );
    if (params.type === "verifyEmail" && auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
      return {
        success: true,
        alreadyVerified: false,
        rateLimited: false,
        message: "Verification email sent successfully.",
      };
    }
    if (params.type === "resetPassword" && cleanEmail) {
      await sendPasswordResetEmail(auth, cleanEmail);
      return {
        success: true,
        alreadyVerified: false,
        rateLimited: false,
        message: "Password reset email sent successfully.",
      };
    }

    throw err;
  }
}
