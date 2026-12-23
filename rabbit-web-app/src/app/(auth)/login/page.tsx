"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { sendBrandedAuthEmail } from "@/lib/services/brandedAuthEmail";
import {
  doc,
  getDoc,
  collection,
  query,
  where,
  getDocs,
} from "firebase/firestore";
import { Button } from "@nextui-org/react";
import { auth, db } from "../../../lib/firebase";
import toast from "react-hot-toast";
import { useAuth } from "@/contexts/AuthContexts";
import { LoginFormValues } from "@/types/types";
import {
  isAllowedAdminEmail,
  isSubscriptionBypassedEmail,
} from "@/lib/adminConfig";
import {
  checkHasActiveSubscription,
  isUserTeamMember,
  isUserOwner,
} from "@/lib/services/subscriptionService";

interface AuthErrorPayload {
  code?: string;
  message?: string;
}

const getAuthErrorMessage = (error: unknown): string => {
  if (typeof error === "object" && error !== null && "code" in error) {
    const authError = error as AuthErrorPayload;
    switch (authError.code) {
      case "auth/invalid-credential":
      case "auth/wrong-password":
        return "Invalid email or password. Please check your credentials and try again.";
      case "auth/user-not-found":
        return "No account found with this email. Please check your email or sign up.";
      case "auth/invalid-email":
        return "Please enter a valid email address.";
      case "auth/user-disabled":
        return "This account has been disabled. Please contact support.";
      case "auth/too-many-requests":
        return "Too many failed login attempts. Please try again later or reset your password.";
      case "auth/network-request-failed":
        return "Network connection error. Please check your internet connection.";
      default:
        return authError.message || "Failed to log in. Please try again.";
    }
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Invalid email or password. Please try again.";
};

const Login: React.FC = () => {
  const [formValues, setFormValues] = useState<LoginFormValues>({
    email: "",
    password: "",
  });
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const router = useRouter();

  const {
    user,
    userData,
    isSubscriptionActive,
    isOwner,
    isTeamMember,
    isLoading: isAuthLoading,
  } = useAuth() || {
    user: null,
    userData: null,
    isSubscriptionActive: false,
    isOwner: false,
    isTeamMember: false,
    isLoading: true,
  };

  useEffect(() => {
    // CRITICAL: Do NOT redirect while auth state or company owner profile is still resolving!
    if (isAuthLoading || (user && !userData)) return;

    if (user) {
      if (user.phoneNumber || user.isAnonymous) {
        router.push("/my-jobs");
      } else if (user.emailVerified) {
        if (!isSubscriptionActive) {
          if (isTeamMember) {
            // Team member without active owner subscription
            // Do NOT redirect to /choose-plan!
            return;
          }
          router.push("/choose-plan");
        } else {
          router.push("/records");
        }
      }
    }
  }, [
    router,
    user,
    userData,
    isOwner,
    isTeamMember,
    isSubscriptionActive,
    isAuthLoading,
  ]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    if (errorMessage) {
      setErrorMessage(null);
    }
    setFormValues((prevValues) => ({
      ...prevValues,
      [name]: value,
    }));
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const { email, password } = formValues;
      const userCredential = await signInWithEmailAndPassword(
        auth,
        email.trim(),
        password
      );
      const user = userCredential.user;

      if (user) {
        if (!user.emailVerified) {
          let verifyMsg =
            "Email not verified. Please verify your email. If you haven’t received the mail, please also check your Spam folder.";
          try {
            const res = await sendBrandedAuthEmail({
              type: "verifyEmail",
              email: user.email || email.trim(),
            });
            if (res.rateLimited) {
              verifyMsg = res.message;
            }
          } catch (err) {
            console.warn("Could not send email verification:", err);
          } finally {
            await signOut(auth);
            setIsLoading(false);
          }
          toast.dismiss();
          toast.error(verifyMsg, {
            id: "auth-login-error",
            duration: 7500,
          });
          setErrorMessage(verifyMsg);
          return;
        }

        const mechanicsDocRef = doc(db, "Mechanics", user.uid);
        const usersDocRef = doc(db, "Users", user.uid);

        const [mechanicDoc, userDoc] = await Promise.all([
          getDoc(mechanicsDocRef),
          getDoc(usersDocRef),
        ]);

        // 🚫 Restrict genuine Mechanic logins (ignore incomplete stub docs with only fcmToken/lastActive)
        const mechanicData = mechanicDoc.exists() ? mechanicDoc.data() : null;
        const isValidMechanic = Boolean(
          mechanicDoc.exists() &&
            mechanicData &&
            mechanicData.uid === user.uid &&
            (String(mechanicData.email || "").trim() ||
              String(mechanicData.userName || "").trim())
        );

        if (isValidMechanic) {
          const mechanicMsg =
            "This email is registered with the Mechanic app. Please try with another email.";
          toast.dismiss();
          toast.error(mechanicMsg, {
            id: "auth-login-error",
            duration: 7500,
          });
          setErrorMessage(mechanicMsg);
          await signOut(auth);
          setIsLoading(false);
          return;
        }

        // ✅ Check Users collection
        if (userDoc.exists()) {
          const userData = userDoc.data();

          if (userData?.uid === user.uid) {
            // 🚫 Restrict Driver role
            if (userData.role === "Driver") {
              const driverMsg =
                "Access restricted! Drivers can only log in using the mobile app.";
              toast.dismiss();
              toast.error(driverMsg, {
                id: "auth-login-error",
                duration: 7500,
              });
              setErrorMessage(driverMsg);
              await signOut(auth);
              setIsLoading(false);
              return;
            }

            // 🚫 Check if account is deactivated
            if (userData.status === "deactivated") {
              const deactMsg =
                "Your account is deactivated. Please contact your office.";
              toast.dismiss();
              toast.error(deactMsg, {
                id: "auth-login-error",
                duration: 7500,
              });
              setErrorMessage(deactMsg);
              await signOut(auth);
              router.push("/contact-us");
              return;
            }

            // ✅ Active user logic
            const isBypassed =
              isSubscriptionBypassedEmail(user.email) ||
              isSubscriptionBypassedEmail(email) ||
              isSubscriptionBypassedEmail(userData?.email);

            // 1. Direct check: Does the user themselves directly have an active plan?
            let hasActiveSub =
              checkHasActiveSubscription(userData) || isBypassed;

            // 2. Client-side check on subscriptionPurchases and Users/{uid}/subscriptions
            if (!hasActiveSub) {
              try {
                const [purchSnap, subSnap] = await Promise.all([
                  getDocs(
                    query(
                      collection(db, "subscriptionPurchases"),
                      where("userId", "==", user.uid)
                    )
                  ),
                  getDocs(collection(db, "Users", user.uid, "subscriptions")),
                ]);

                const hasActivePurch = purchSnap.docs.some((d) => {
                  const s = String(d.data()?.status || "").toLowerCase();
                  return s !== "cancelled" && s !== "expired";
                });
                const hasActiveSubDoc = subSnap.docs.some((d) => {
                  const s = String(d.data()?.status || "").toLowerCase();
                  return s !== "cancelled" && s !== "expired";
                });

                if (hasActivePurch || hasActiveSubDoc) {
                  hasActiveSub = true;
                }
              } catch (subErr) {
                console.warn(
                  "Client fallback subscription check warning:",
                  subErr
                );
              }
            }

            // 3. If not detected directly on user doc, attempt automatic Stripe / DB sync
            if (!hasActiveSub) {
              try {
                const syncRes = await fetch(
                  "/api/stripe/sync-user-subscription",
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      ownerUid: user.uid,
                      email: user.email || email,
                    }),
                  }
                );
                if (syncRes.ok) {
                  const syncData = await syncRes.json();
                  if (syncData.active) {
                    hasActiveSub = true;
                  }
                }
              } catch (syncErr) {
                console.warn(
                  "Auto-sync subscription error during login:",
                  syncErr
                );
              }
            }

            // 4. If direct user has active sub, proceed immediately to /records
            if (hasActiveSub) {
              toast.dismiss();
              toast.success("Login Successful");
              router.push("/records");
              return;
            }

            // 5. If user is a team member, check their company owner's status
            const isMember = isUserTeamMember(userData, user.uid);

            if (isMember) {
              const ownerUid = userData.createdBy;
              let isOwnerActive = isBypassed;

              if (!isOwnerActive && ownerUid && ownerUid !== user.uid) {
                try {
                  const ownerDocSnap = await getDoc(doc(db, "Users", ownerUid));
                  if (ownerDocSnap.exists()) {
                    const ownerData = ownerDocSnap.data();
                    isOwnerActive = checkHasActiveSubscription(ownerData);
                  }
                } catch (err) {
                  console.error(
                    "Error checking owner subscription on login:",
                    err
                  );
                }
              }

              if (isOwnerActive) {
                toast.dismiss();
                toast.success("Login Successful");
                router.push("/records");
                return;
              } else {
                // Company owner has NOT purchased or activated a plan.
                // A team member cannot purchase a plan.
                const inactiveMsg =
                  "Your company owner does not have an active subscription plan. Please contact your company administrator to activate a subscription.";
                toast.dismiss();
                toast.error(inactiveMsg, {
                  id: "auth-login-error",
                  duration: 8000,
                });
                setErrorMessage(inactiveMsg);
                await signOut(auth);
                setIsLoading(false);
                return;
              }
            }

            // 6. Unsubscribed Owner:
            toast.dismiss();
            toast.success("Login Successful");
            router.push("/choose-plan");
          } else {
            const mismatchMsg = "User mismatch. Please try again.";
            toast.dismiss();
            toast.error(mismatchMsg, {
              id: "auth-login-error",
              duration: 7500,
            });
            setErrorMessage(mismatchMsg);
            await signOut(auth);
          }
        } else {
          const notFoundMsg = "User not found in system. Please sign up.";
          toast.dismiss();
          toast.error(notFoundMsg, {
            id: "auth-login-error",
            duration: 7500,
          });
          setErrorMessage(notFoundMsg);
          await signOut(auth);
          router.push("/sign-up");
        }
      }
    } catch (error: unknown) {
      const customMessage = getAuthErrorMessage(error);
      toast.dismiss();
      toast.error(customMessage, {
        id: "auth-login-error",
        duration: 7500,
      });
      setErrorMessage(customMessage);
      console.error("Login error:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const togglePasswordVisibility = () => {
    setShowPassword(!showPassword);
  };

  return (
    <div className="flex items-center justify-center mt-10 mb-5">
      <div className="w-full max-w-md p-8 space-y-4 bg-white rounded-lg shadow-lg">
        <h2 className="text-2xl font-bold text-center text-gray-800">Login</h2>

        {errorMessage && (
          <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg flex items-start gap-2 animate-shake">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-5 w-5 text-red-500 shrink-0 mt-0.5"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path
                fillRule="evenodd"
                d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
                clipRule="evenodd"
              />
            </svg>
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          {/* Email Input */}
          <div className="form-control w-full">
            <label htmlFor="email" className="label">
              <span className="label-text text-gray-700">Email</span>
            </label>
            <input
              type="email"
              id="email"
              name="email"
              value={formValues.email}
              onChange={handleChange}
              className="input input-bordered w-full bg-gray-50 text-gray-900"
              required
            />
          </div>

          {/* Password Input */}
          <div className="form-control w-full">
            <label htmlFor="password" className="label">
              <span className="label-text text-gray-700">Password</span>
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                id="password"
                name="password"
                value={formValues.password}
                onChange={handleChange}
                className="input input-bordered w-full bg-gray-50 text-gray-900 pr-10"
                required
              />
              <button
                type="button"
                className="absolute inset-y-0 right-0 flex items-center pr-3"
                onClick={togglePasswordVisibility}
              >
                {showPassword ? (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={1.5}
                    stroke="currentColor"
                    className="w-5 h-5 text-gray-500"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88"
                    />
                  </svg>
                ) : (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={1.5}
                    stroke="currentColor"
                    className="w-5 h-5 text-gray-500"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z"
                    />
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                    />
                  </svg>
                )}
              </button>
            </div>
          </div>

          {/** Forgot password link */}
          <div className="text-right mb-4">
            <Link
              href="/forgot-password"
              className="text-sm text-[#F96176] hover:underline"
            >
              Forgot password?
            </Link>
          </div>

          {/* Submit Button */}
          <Button
            type="submit"
            className="btn w-full"
            isLoading={isLoading}
            isDisabled={isLoading}
            style={{
              backgroundColor: "#F96176",
              borderColor: "#F96176",
              color: "white",
            }}
          >
            Login
          </Button>
        </form>

        {/* Sign-up Link */}
        <p className="text-sm text-center text-gray-600 mt-4">
          Don’t have an account?{" "}
          <Link
            href="/sign-up"
            className="font-medium text-[#F96176] hover:underline"
          >
            Sign up
          </Link>
        </p>
      </div>
    </div>
  );
};

export default Login;
