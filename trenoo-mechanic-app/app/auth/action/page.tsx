"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  applyActionCode,
  confirmPasswordReset,
  verifyPasswordResetCode,
} from "firebase/auth";
import { auth } from "@/lib/firebase";
import { CheckCircle2, AlertCircle, Lock, Eye, EyeOff, Loader2 } from "lucide-react";

type ActionStatus = "loading" | "verified" | "reset_ready" | "reset_done" | "error";

function MechanicAuthActionContent() {
  const searchParams = useSearchParams();
  const mode = searchParams.get("mode") || "";
  const oobCode = searchParams.get("oobCode") || "";

  const [status, setStatus] = useState<ActionStatus>("loading");
  const [message, setMessage] = useState<string>("Verifying your link...");
  const [accountEmail, setAccountEmail] = useState<string>("");
  const [newPassword, setNewPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string>("");

  useEffect(() => {
    let active = true;

    async function handleAction() {
      if (!oobCode || !mode) {
        if (!active) return;
        setStatus("error");
        setMessage("This link is invalid or incomplete. Please request a new link.");
        return;
      }

      if (mode === "verifyEmail") {
        try {
          await applyActionCode(auth, oobCode);
          if (!active) return;
          setStatus("verified");
          setMessage(
            "Your email address has been verified successfully. You can now log in to your Treno Mechanic account."
          );
        } catch (err: any) {
          if (!active) return;
          setStatus("error");
          const code = String(err?.code || "");
          if (code === "auth/expired-action-code") {
            setMessage(
              "This verification link has expired. Please return to login to request a new verification email."
            );
          } else if (code === "auth/invalid-action-code") {
            setMessage(
              "This verification link has already been used or is invalid. Try logging in directly."
            );
          } else {
            setMessage(
              err?.message || "We could not verify your email with this link."
            );
          }
        }
        return;
      }

      if (mode === "resetPassword") {
        try {
          const email = await verifyPasswordResetCode(auth, oobCode);
          if (!active) return;
          setAccountEmail(email);
          setStatus("reset_ready");
          setMessage("Enter a new password for your Treno Mechanic account.");
        } catch (err: any) {
          if (!active) return;
          setStatus("error");
          setMessage(
            err?.code === "auth/expired-action-code"
              ? "This password reset link has expired. Please request a new one."
              : "This password reset link is invalid or has already been used."
          );
        }
        return;
      }

      setStatus("error");
      setMessage("Unsupported action link.");
    }

    handleAction();
    return () => {
      active = false;
    };
  }, [mode, oobCode]);

  const handlePasswordResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    if (newPassword.length < 6) {
      setFormError("Password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setFormError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await confirmPasswordReset(auth, oobCode, newPassword);
      setStatus("reset_done");
      setMessage(
        "Your password has been updated. You can now log in with your new password."
      );
    } catch (err: any) {
      setFormError(
        err?.message || "Failed to update password. Please request a new link."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-white to-gray-100 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-gray-200 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-gray-100 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#58BB87] flex items-center justify-center shrink-0">
            <img
              src="/icon.png"
              alt="Treno Mechanic"
              className="w-7 h-7 object-contain rounded"
            />
          </div>
          <span className="text-lg font-extrabold tracking-wide text-gray-900">
            TRENO MECHANIC
          </span>
        </div>

        <div className="p-6 sm:p-8">
          {status === "loading" && (
            <div className="text-center space-y-4 py-6">
              <Loader2 className="w-10 h-10 text-[#58BB87] animate-spin mx-auto" />
              <h1 className="text-lg font-bold text-gray-900">Please wait...</h1>
              <p className="text-sm text-gray-600">{message}</p>
            </div>
          )}

          {(status === "verified" || status === "reset_done") && (
            <div className="text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-emerald-50 text-[#58BB87] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h1 className="text-xl font-bold text-gray-900">
                {status === "verified" ? "Email Verified" : "Password Updated"}
              </h1>
              <p className="text-sm text-gray-600 leading-relaxed">{message}</p>
              <div className="pt-2">
                <Link
                  href="/login"
                  className="block w-full py-3 px-4 rounded-xl bg-[#58BB87] hover:bg-[#49a675] text-white font-bold text-sm transition"
                >
                  Continue to Login
                </Link>
              </div>
            </div>
          )}

          {status === "reset_ready" && (
            <form onSubmit={handlePasswordResetSubmit} className="space-y-4">
              <div className="flex items-center gap-2.5 mb-2">
                <div className="w-10 h-10 rounded-full bg-emerald-50 text-[#58BB87] flex items-center justify-center">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-lg font-bold text-gray-900">
                    Reset Password
                  </h1>
                  {accountEmail && (
                    <p className="text-xs text-gray-500">{accountEmail}</p>
                  )}
                </div>
              </div>

              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                  New Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full px-3.5 py-2.5 pr-10 rounded-lg border border-gray-300 bg-gray-50 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#58BB87]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                  Confirm Password
                </label>
                <input
                  type={showPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-gray-300 bg-gray-50 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#58BB87]"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 rounded-xl bg-[#58BB87] hover:bg-[#49a675] text-white font-bold text-sm transition disabled:opacity-60"
              >
                {submitting ? "Updating Password..." : "Update Password"}
              </button>
            </form>
          )}

          {status === "error" && (
            <div className="text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto">
                <AlertCircle className="w-8 h-8" />
              </div>
              <h1 className="text-xl font-bold text-gray-900">
                Link Invalid or Expired
              </h1>
              <p className="text-sm text-gray-600 leading-relaxed">{message}</p>
              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <Link
                  href="/login"
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#58BB87] hover:bg-[#49a675] text-white font-bold text-sm text-center transition"
                >
                  Go to Login
                </Link>
                {mode === "resetPassword" && (
                  <Link
                    href="/forgot-password"
                    className="flex-1 py-2.5 px-4 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 font-semibold text-sm text-center transition"
                  >
                    Request New Link
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function MechanicAuthActionPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-gray-50">
          <Loader2 className="w-8 h-8 text-[#58BB87] animate-spin" />
        </div>
      }
    >
      <MechanicAuthActionContent />
    </Suspense>
  );
}
