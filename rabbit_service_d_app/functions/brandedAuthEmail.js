const functions = require("firebase-functions");
const admin = require("firebase-admin");
const crypto = require("crypto");

const COOLDOWN_MS = 60 * 1000;

const BRAND_CONFIG = {
  trenoops: {
    key: "trenoops",
    name: "TrenoOps",
    headerTitle: "TRENOOPS",
    primaryColor: "#F96176",
    buttonTextColor: "#FFFFFF",
    badgeIconUrl: "https://www.trenoops.com/app_icon_new_logo.png",
    baseUrl: "https://www.trenoops.com",
    envFromKey: "RESEND_FROM_TRENOOPS",
    fromDefault: "TrenoOps <noreply@trenoops.com>",
    replyTo: "team@trenoops.com",
    verifySubject: "Verify your email address — TrenoOps",
    verifyHeading: "Verify your email address",
    verifyBody:
      "Welcome to TrenoOps! Please verify your email address to activate your account and get started.",
    verifyCta: "Verify Email Address",
    resetSubject: "Reset your password — TrenoOps",
    resetHeading: "Reset your password",
    resetBody:
      "We received a request to reset the password for your TrenoOps account. Click the button below to choose a new password.",
    resetCta: "Reset Password",
  },
  trenomechanic: {
    key: "trenomechanic",
    name: "Treno Mechanic",
    headerTitle: "TRENO MECHANIC",
    primaryColor: "#58BB87",
    buttonTextColor: "#FFFFFF",
    badgeIconUrl: "https://www.trenomechanic.com/icon.png",
    baseUrl: "https://www.trenomechanic.com",
    envFromKey: "RESEND_FROM_TRENOMECHANIC",
    fromDefault: "Treno Mechanic <noreply@trenomechanic.com>",
    replyTo: "team@trenoops.com",
    verifySubject: "Verify your email address — Treno Mechanic",
    verifyHeading: "Verify your email address",
    verifyBody:
      "Welcome to Treno Mechanic! Verify your email to activate your mechanic account.",
    verifyCta: "Verify Email Address",
    resetSubject: "Reset your password — Treno Mechanic",
    resetHeading: "Reset your password",
    resetBody:
      "We received a request to reset the password for your Treno Mechanic account. Click the button below to choose a new password.",
    resetCta: "Reset Password",
  },
};

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeBrand(rawBrand) {
  const val = String(rawBrand || "")
    .trim()
    .toLowerCase();
  if (
    val === "trenomechanic" ||
    val === "treno_mechanic" ||
    val === "mechanic"
  ) {
    return BRAND_CONFIG.trenomechanic;
  }
  return BRAND_CONFIG.trenoops;
}

function buildCustomActionUrl(firebaseLink, baseUrl) {
  const parsed = new URL(firebaseLink);
  const mode = parsed.searchParams.get("mode") || "";
  const oobCode = parsed.searchParams.get("oobCode") || "";

  if (!mode || !oobCode) {
    return firebaseLink;
  }

  const target = new URL("/auth/action", baseUrl);
  target.searchParams.set("mode", mode);
  target.searchParams.set("oobCode", oobCode);
  return target.toString();
}

function buildAuthEmailHtml({ brand, mode, recipientName, actionUrl }) {
  const isReset = mode === "resetPassword";
  const heading = isReset ? brand.resetHeading : brand.verifyHeading;
  const bodyCopy = isReset ? brand.resetBody : brand.verifyBody;
  const ctaLabel = isReset ? brand.resetCta : brand.verifyCta;
  const footerNotice = isReset
    ? "If you didn't request a password reset, you can safely ignore this email."
    : "If you didn't create this account, you can safely ignore this email.";

  const greeting = recipientName
    ? `Hello ${escapeHtml(recipientName)},`
    : "Hello,";

  const safeActionUrl = escapeHtml(actionUrl);

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(heading)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f3f4f6;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#ffffff;border-radius:16px;border:1px solid #e5e7eb;overflow:hidden;">
            <!-- Brand Header -->
            <tr>
              <td style="padding:22px 28px;border-bottom:1px solid #e5e7eb;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td style="vertical-align:middle;padding-right:12px;">
                      <div style="width:40px;height:40px;border-radius:10px;background-color:${
                        brand.primaryColor
                      };text-align:center;line-height:40px;">
                        <img src="${escapeHtml(
                          brand.badgeIconUrl
                        )}" alt="${escapeHtml(
    brand.name
  )}" width="26" height="26" style="vertical-align:middle;border-radius:6px;display:inline-block;" />
                      </div>
                    </td>
                    <td style="vertical-align:middle;">
                      <span style="font-size:18px;font-weight:800;letter-spacing:0.6px;color:#1f2937;">
                        ${escapeHtml(brand.headerTitle)}
                      </span>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <!-- Main Content -->
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 14px 0;font-size:22px;line-height:1.3;font-weight:700;color:#111827;">
                  ${escapeHtml(heading)}
                </h1>
                <p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;color:#4b5563;">
                  ${greeting}
                </p>
                <p style="margin:0 0 22px 0;font-size:15px;line-height:1.6;color:#4b5563;">
                  ${escapeHtml(bodyCopy)}
                </p>

                <!-- CTA Button -->
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 20px 0;">
                  <tr>
                    <td align="center" style="border-radius:10px;background-color:${
                      brand.primaryColor
                    };">
                      <a href="${safeActionUrl}" target="_blank" style="display:block;padding:14px 24px;font-size:16px;font-weight:700;color:${
    brand.buttonTextColor
  };text-decoration:none;border-radius:10px;text-align:center;">
                        ${escapeHtml(ctaLabel)}
                      </a>
                    </td>
                  </tr>
                </table>

                <p style="margin:0;font-size:13px;line-height:1.5;color:#6b7280;">
                  ${escapeHtml(footerNotice)}
                </p>
              </td>
            </tr>

            <!-- Footer -->
            <tr>
              <td align="center" style="padding:18px 28px;border-top:1px solid #e5e7eb;background-color:#fafafa;">
                <p style="margin:0;font-size:12px;color:#6b7280;">
                  © 2026 Regal Application LLC. All Rights Reserved.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function buildAuthEmailText({ brand, mode, recipientName, actionUrl }) {
  const isReset = mode === "resetPassword";
  const bodyCopy = isReset ? brand.resetBody : brand.verifyBody;
  const ctaLabel = isReset ? brand.resetCta : brand.verifyCta;
  const greeting = recipientName ? `Hello ${recipientName},` : "Hello,";

  return `${greeting}\n\n${bodyCopy}\n\n${ctaLabel}: ${actionUrl}\n\n© 2026 Regal Application LLC. All Rights Reserved.`;
}

async function resolveDisplayName(db, userRecord, providedName, brandKey) {
  const directName = String(
    providedName || userRecord?.displayName || ""
  ).trim();
  if (directName) return directName;
  if (!userRecord?.uid) return "";

  const collectionOrder =
    brandKey === "trenomechanic"
      ? ["Mechanics", "Users"]
      : ["Users", "Mechanics"];

  for (const colName of collectionOrder) {
    try {
      const snap = await db.collection(colName).doc(userRecord.uid).get();
      if (snap.exists) {
        const docData = snap.data() || {};
        const nameCandidate = String(
          docData.userName || docData.name || docData.workshopName || ""
        ).trim();
        if (nameCandidate) return nameCandidate;
      }
    } catch (err) {
      console.warn(
        `[brandedAuthEmail] Name lookup skipped for ${colName}:`,
        err.message
      );
    }
  }
  return "";
}

async function sendViaResend({ from, to, replyTo, subject, html, text }) {
  const apiKey = String(process.env.RESEND_API_KEY || "").trim();
  if (!apiKey) {
    return { sent: false, reason: "missing_api_key" };
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [to],
      reply_to: replyTo,
      subject,
      html,
      text,
    }),
  });

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`Resend HTTP ${response.status}: ${errBody}`);
  }

  const json = await response.json();
  return { sent: true, id: json?.id || null };
}

function createSendBrandedAuthEmailHandler({ db, transporter }) {
  return functions.https.onCall(async (data, context) => {
    const rawType = String(data?.type || "").trim();
    const mode =
      rawType === "resetPassword" || rawType === "verifyEmail" ? rawType : "";

    if (!mode) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "type must be 'verifyEmail' or 'resetPassword'."
      );
    }

    const brand = normalizeBrand(data?.brand);
    let targetEmail = String(data?.email || "")
      .trim()
      .toLowerCase();

    let userRecord = null;
    if (mode === "verifyEmail" && context.auth?.uid) {
      try {
        userRecord = await admin.auth().getUser(context.auth.uid);
        if (userRecord.email) {
          targetEmail = userRecord.email.toLowerCase();
        }
      } catch (err) {
        console.warn(
          "[brandedAuthEmail] Could not load context.auth user:",
          err.message
        );
      }
    }

    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "A valid email address is required."
      );
    }

    if (!userRecord) {
      try {
        userRecord = await admin.auth().getUserByEmail(targetEmail);
      } catch (err) {
        if (err && err.code === "auth/user-not-found") {
          if (mode === "resetPassword") {
            return {
              success: true,
              message:
                "If an account exists for this email, a password reset link has been sent.",
            };
          }
          throw new functions.https.HttpsError(
            "not-found",
            "No account found for that email address."
          );
        }
        throw new functions.https.HttpsError(
          "internal",
          err?.message || "Failed to look up account."
        );
      }
    }

    if (mode === "verifyEmail" && userRecord.emailVerified) {
      return {
        success: true,
        alreadyVerified: true,
        message: "Your email address is already verified.",
      };
    }

    // Enforce per-email per-mode cooldown to prevent spam and rate-limit burn
    const cooldownKey = `${mode}_${crypto
      .createHash("sha256")
      .update(targetEmail)
      .digest("hex")}`;
    const cooldownRef = db.collection("authEmailCooldowns").doc(cooldownKey);
    const nowMs = Date.now();

    const cooldownSnap = await cooldownRef.get();
    if (cooldownSnap.exists) {
      const lastSentMs = Number(cooldownSnap.data()?.lastSentMs || 0);
      const elapsed = nowMs - lastSentMs;
      if (elapsed < COOLDOWN_MS) {
        const waitSec = Math.max(1, Math.ceil((COOLDOWN_MS - elapsed) / 1000));
        throw new functions.https.HttpsError(
          "resource-exhausted",
          `Please wait ${waitSec} seconds before requesting another email. Check your Inbox or Spam folder in the meantime.`
        );
      }
    }

    const emailForLink = userRecord.email || targetEmail;
    let rawFirebaseLink = "";
    try {
      rawFirebaseLink =
        mode === "verifyEmail"
          ? await admin.auth().generateEmailVerificationLink(emailForLink)
          : await admin.auth().generatePasswordResetLink(emailForLink);
    } catch (linkErr) {
      const linkErrCode = String(linkErr?.code || "");
      const linkErrMsg = String(linkErr?.message || "");
      const isTooManyAttempts =
        linkErrCode === "auth/too-many-requests" ||
        linkErrMsg.includes("TOO_MANY_ATTEMPTS_TRY_LATER");

      if (isTooManyAttempts) {
        try {
          await cooldownRef.set({
            email: targetEmail,
            mode,
            brand: brand.key,
            provider: "rate_limited",
            lastSentMs: nowMs,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        } catch (_) {}
        throw new functions.https.HttpsError(
          "resource-exhausted",
          "Too many verification attempts right now. Please check your Inbox or Spam folder for a recent email, or wait a few minutes and try again."
        );
      }

      console.error("[brandedAuthEmail] generateLink failed:", linkErrCode, linkErrMsg);
      throw new functions.https.HttpsError(
        "internal",
        linkErrMsg || "Failed to generate auth action link."
      );
    }

    const actionUrl = buildCustomActionUrl(rawFirebaseLink, brand.baseUrl);
    const recipientName = await resolveDisplayName(
      db,
      userRecord,
      data?.name,
      brand.key
    );

    const subject =
      mode === "resetPassword" ? brand.resetSubject : brand.verifySubject;
    const html = buildAuthEmailHtml({
      brand,
      mode,
      recipientName,
      actionUrl,
    });
    const text = buildAuthEmailText({
      brand,
      mode,
      recipientName,
      actionUrl,
    });

    const fromAddress =
      String(process.env[brand.envFromKey] || "").trim() || brand.fromDefault;

    let providerUsed = "resend";
    try {
      const resendResult = await sendViaResend({
        from: fromAddress,
        to: emailForLink,
        replyTo: brand.replyTo,
        subject,
        html,
        text,
      });

      if (!resendResult.sent) {
        providerUsed = "smtp";
      }
    } catch (resendErr) {
      console.error(
        "[brandedAuthEmail] Resend delivery failed:",
        resendErr.message
      );
      providerUsed = "smtp";
    }

    if (providerUsed === "smtp") {
      if (!transporter || !process.env.EMAIL_USER) {
        throw new functions.https.HttpsError(
          "failed-precondition",
          "Email delivery service is not configured."
        );
      }
      try {
        await transporter.sendMail({
          from: `"${brand.name}" <${process.env.EMAIL_USER}>`,
          replyTo: brand.replyTo,
          to: emailForLink,
          subject,
          html,
          text,
        });
      } catch (smtpErr) {
        console.error("[brandedAuthEmail] SMTP delivery failed:", smtpErr);
        throw new functions.https.HttpsError(
          "failed-precondition",
          smtpErr?.message || "Failed to send email via SMTP."
        );
      }
    }

    try {
      await cooldownRef.set({
        email: targetEmail,
        mode,
        brand: brand.key,
        provider: providerUsed,
        lastSentMs: nowMs,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    } catch (cooldownErr) {
      console.warn(
        "[brandedAuthEmail] Failed to record cooldown:",
        cooldownErr?.message
      );
    }

    return {
      success: true,
      alreadyVerified: false,
      provider: providerUsed,
      message:
        mode === "resetPassword"
          ? "Password reset email sent successfully."
          : "Verification email sent successfully.",
    };
  });
}

module.exports = {
  createSendBrandedAuthEmailHandler,
};
