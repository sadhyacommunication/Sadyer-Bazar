"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ShieldCheck,
  Mail,
  Lock,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  ExternalLink,
  KeyRound,
} from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";
import { detectInAppWebView, runSourceAuthGuard } from "@/services/sourceApi";

function LoginPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { locale, isBn, href } = useI18n();

  const initialMode = searchParams.get("mode");
  const [viewMode, setViewMode] = useState<"signin" | "forgot" | "reset">(
    initialMode === "reset-password" ? "reset" : "signin"
  );
  const [inWebView, setInWebView] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [busy, setBusy] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const routeAfterAuth = useCallback(async () => {
    const res = await runSourceAuthGuard();
    if (!res.ok) {
      setError(res.error);
      setCheckingSession(false);
      return;
    }
    if (res.data.role === "admin") {
      router.replace("/admin");
      return;
    }
    if (res.data.role === "source") {
      router.replace(href("/source"));
      return;
    }
    router.replace(href("/become-a-source"));
  }, [router, href]);

  useEffect(() => {
    setInWebView(detectInAppWebView());
    const supabase = getSupabaseClient();
    if (!supabase) {
      setCheckingSession(false);
      return;
    }

    if (initialMode === "reset-password") {
      setCheckingSession(false);
      return;
    }

    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      if (data?.session) {
        void routeAfterAuth();
      } else {
        setCheckingSession(false);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY") {
        setViewMode("reset");
        setCheckingSession(false);
        return;
      }
      if (event === "SIGNED_IN" && session && viewMode !== "reset") {
        setCheckingSession(true);
        void routeAfterAuth();
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [initialMode, routeAfterAuth, viewMode]);

  const handleGoogleLogin = async () => {
    setError(null);
    setNotice(null);
    const supabase = getSupabaseClient();
    if (!supabase) {
      setError(isBn ? "অথেনটিকেশন সেবা বর্তমানে সংযুক্ত নয়।" : "Authentication service is not configured.");
      return;
    }
    setBusy(true);
    const redirectTo = `${window.location.origin}/${locale}/login`;
    const { error: oauthErr } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });
    if (oauthErr) {
      setError(oauthErr.message);
      setBusy(false);
    }
  };

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const supabase = getSupabaseClient();
    if (!supabase) {
      setError(isBn ? "অথেনটিকেশন সেবা বর্তমানে সংযুক্ত নয়।" : "Authentication service is not configured.");
      return;
    }
    setBusy(true);
    const { error: signErr } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (signErr) {
      setError(
        isBn
          ? "ইমেইল বা পাসওয়ার্ড সঠিক নয়। অনুগ্রহ করে আবার চেষ্টা করুন।"
          : "Invalid email or password. Please check your credentials and try again."
      );
      setBusy(false);
      return;
    }
    await routeAfterAuth();
    setBusy(false);
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setBusy(true);
    const redirectTo = `${window.location.origin}/${locale}/login?mode=reset-password`;
    const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
      email.trim().toLowerCase(),
      { redirectTo }
    );
    setBusy(false);
    if (resetErr) {
      setError(resetErr.message);
      return;
    }
    setNotice(
      isBn
        ? "যদি এই ইমেইলে অ্যাকাউন্ট থাকে, তবে পাসওয়ার্ড রিসেট লিংক পাঠানো হয়েছে। আপনার ইনবক্স ও স্প্যাম ফোল্ডার চেক করুন।"
        : "If an account exists for this email, a password reset link has been sent. Please check your inbox and spam folder."
    );
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (newPassword.length < 8) {
      setError(
        isBn ? "নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।" : "New password must be at least 8 characters."
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(isBn ? "দুটি পাসওয়ার্ড মেলেনি।" : "Passwords do not match.");
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setBusy(true);
    const { error: updErr } = await supabase.auth.updateUser({ password: newPassword });
    setBusy(false);
    if (updErr) {
      setError(updErr.message);
      return;
    }
    setNotice(
      isBn
        ? "পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে! সোর্স পোর্টালে নিয়ে যাওয়া হচ্ছে..."
        : "Password updated successfully! Redirecting to your portal..."
    );
    setViewMode("signin");
    await routeAfterAuth();
  };

  return (
    <div className="min-h-[75vh] bg-[#F6FBF8] py-10 sm:py-16 px-4">
      <div className="max-w-md mx-auto">
        <div className="bg-white rounded-3xl border border-emerald-100 shadow-[0_8px_30px_rgba(5,142,99,0.06)] overflow-hidden">
          <div className="bg-[#045D41] px-6 py-6 text-white">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-emerald-100 text-xs font-bold mb-3">
              <ShieldCheck className="w-4 h-4 text-amber-300" />
              <span>{isBn ? "ভেরিফায়েড সোর্স পোর্টাল" : "Verified Source Portal"}</span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight">
              {viewMode === "forgot"
                ? isBn
                  ? "পাসওয়ার্ড পুনরুদ্ধার"
                  : "Reset Your Password"
                : viewMode === "reset"
                  ? isBn
                    ? "নতুন পাসওয়ার্ড সেট করুন"
                    : "Set a New Password"
                  : isBn
                    ? "সোর্স অ্যাকাউন্ট লগইন"
                    : "Source Account Sign In"}
            </h1>
            <p className="text-sm text-emerald-100/90 mt-1">
              {isBn
                ? "গ্রামীণ খামারি ও উৎপাদকদের জন্য নিরাপদ লগইন। সাধারণ ক্রেতাদের অর্ডারের জন্য লগইন প্রয়োজন নেই।"
                : "Secure sign-in for rural producers and farmers. Customers do not need an account to order."}
            </p>
          </div>

          <div className="p-6 sm:p-7 space-y-5">
            {inWebView && viewMode === "signin" && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-950 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <ExternalLink className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    {isBn
                      ? "ফেসবুক / মেসেঞ্জার ব্রাউজার শনাক্ত হয়েছে"
                      : "Facebook / Messenger in-app browser detected"}
                  </span>
                </p>
                <p className="text-amber-900/90 leading-relaxed">
                  {isBn
                    ? "এই ব্রাউজারে Google লগইন ব্লক থাকতে পারে। নিচে ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করুন, অথবা Chrome/Safari-তে পেজটি খুলুন।"
                    : "Google Sign-In is often blocked inside in-app browsers. Use Email + Password below, or open this page in Chrome/Safari."}
                </p>
              </div>
            )}

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-800 font-medium flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900 font-medium flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                <span>{notice}</span>
              </div>
            )}

            {checkingSession ? (
              <div className="py-10 flex flex-col items-center gap-3 text-stone-500 text-sm">
                <Loader2 className="w-6 h-6 animate-spin text-[#058E63]" />
                <span>{isBn ? "আপনার সেশন যাচাই করা হচ্ছে..." : "Checking your session..."}</span>
              </div>
            ) : viewMode === "reset" ? (
              <form onSubmit={handleUpdatePassword} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    {isBn ? "নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)" : "New Password (min 8 chars)"}
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    {isBn ? "নতুন পাসওয়ার্ড নিশ্চিত করুন" : "Confirm New Password"}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 rounded-xl bg-[#058E63] hover:bg-[#047852] disabled:opacity-60 text-white font-bold text-sm transition cursor-pointer flex items-center justify-center gap-2"
                >
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{isBn ? "পাসওয়ার্ড আপডেট করুন" : "Update Password"}</span>
                </button>
              </form>
            ) : viewMode === "forgot" ? (
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    {isBn ? "নিবন্ধিত ইমেইল ঠিকানা" : "Registered Email Address"}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="farmer@example.com"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 rounded-xl bg-[#058E63] hover:bg-[#047852] disabled:opacity-60 text-white font-bold text-sm transition cursor-pointer flex items-center justify-center gap-2"
                >
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{isBn ? "রিসেট লিংক পাঠান" : "Send Password Reset Link"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setNotice(null);
                    setViewMode("signin");
                  }}
                  className="w-full text-xs font-bold text-stone-600 hover:text-[#058E63] py-1 cursor-pointer"
                >
                  {isBn ? "লগইনে ফিরে যান" : "Back to Sign In"}
                </button>
              </form>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleGoogleLogin}
                  className="w-full py-3 px-4 rounded-xl bg-white hover:bg-stone-50 border border-stone-300 text-stone-800 font-bold text-sm shadow-2xs transition cursor-pointer flex items-center justify-center gap-2.5"
                >
                  <span className="w-5 h-5 rounded-full bg-emerald-50 text-[#058E63] font-black text-xs flex items-center justify-center border border-emerald-200">
                    G
                  </span>
                  <span>
                    {isBn ? "Google দিয়ে লগইন করুন (সবচেয়ে সহজ)" : "Continue with Google (Recommended)"}
                  </span>
                </button>

                <div className="relative flex items-center justify-center">
                  <div className="border-t border-stone-200 w-full" />
                  <span className="bg-white px-3 text-[11px] font-bold text-stone-400 uppercase whitespace-nowrap">
                    {isBn ? "অথবা ইমেইল ও পাসওয়ার্ড" : "or Email & Password"}
                  </span>
                  <div className="border-t border-stone-200 w-full" />
                </div>

                <form onSubmit={handleEmailSignIn} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1.5">
                      {isBn ? "ইমেইল ঠিকানা" : "Email Address"}
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-stone-700">
                        {isBn ? "পাসওয়ার্ড" : "Password"}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setNotice(null);
                          setViewMode("forgot");
                        }}
                        className="text-xs font-semibold text-[#058E63] hover:underline cursor-pointer"
                      >
                        {isBn ? "পাসওয়ার্ড ভুলে গেছেন?" : "Forgot password?"}
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
                      <input
                        type="password"
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-3 rounded-xl bg-[#058E63] hover:bg-[#047852] disabled:opacity-60 text-white font-bold text-sm transition cursor-pointer flex items-center justify-center gap-2"
                  >
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ArrowRight className="w-4 h-4" />
                    )}
                    <span>{isBn ? "সোর্স পোর্টালে লগইন করুন" : "Sign In to Source Portal"}</span>
                  </button>
                </form>

                <div className="pt-4 border-t border-stone-100 text-center space-y-2">
                  <p className="text-xs text-stone-600">
                    {isBn ? "এখনো সোর্স হিসেবে নিবন্ধন করেননি?" : "New rural farmer or producer?"}
                  </p>
                  <LocaleLink
                    href="/become-a-source"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#045D41] text-xs font-extrabold border border-emerald-200 transition"
                  >
                    <span>{isBn ? "সোর্স হিসেবে আবেদন করুন" : "Apply to Join as a Source"}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </LocaleLink>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#058E63]" />
        </div>
      }
    >
      <LoginPageInner />
    </Suspense>
  );
}
