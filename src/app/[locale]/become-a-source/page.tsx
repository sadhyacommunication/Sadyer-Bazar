"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  Upload,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Loader2,
  Phone,
  MapPin,
  Lock,
  ExternalLink,
  Leaf,
  UserCheck,
} from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";
import TurnstileWidget from "@/components/security/TurnstileWidget";
import { BD_64_DISTRICTS, DEFAULT_PILOT_DISTRICTS } from "@/lib/marketplace/bdDistricts";
import { prepareSafeUploadImage, type PreparedImageResult } from "@/lib/marketplace/imagePrep";
import {
  detectInAppWebView,
  fetchPublicServiceableDistricts,
  runSourceAuthGuard,
  signupSourceEmail,
  submitSourceApplication,
  uploadSourceImage,
} from "@/services/sourceApi";

export default function BecomeASourcePage() {
  const router = useRouter();
  const { locale, isBn, href } = useI18n();

  const [inWebView, setInWebView] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [serviceableDistricts, setServiceableDistricts] = useState<string[]>([
    ...DEFAULT_PILOT_DISTRICTS,
  ]);

  // Step 1: Account Creation (Email+Password fallback)
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authConfirmPassword, setAuthConfirmPassword] = useState("");
  const [authTurnstile, setAuthTurnstile] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  // Step 2: 9-Field Source Registration Application
  const [fullName, setFullName] = useState("");
  const [fullNameBn, setFullNameBn] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [businessNameBn, setBusinessNameBn] = useState("");
  const [mobile, setMobile] = useState("");
  const [district, setDistrict] = useState("Bogura");
  const [upazila, setUpazila] = useState("");
  const [unionName, setUnionName] = useState("");
  const [village, setVillage] = useState("");
  const [bio, setBio] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [submitTurnstile, setSubmitTurnstile] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);

  // Prepared EXIF-stripped local previews
  const [avatarImg, setAvatarImg] = useState<PreparedImageResult | null>(null);
  const [nidFrontImg, setNidFrontImg] = useState<PreparedImageResult | null>(null);
  const [nidBackImg, setNidBackImg] = useState<PreparedImageResult | null>(null);
  const [prepBusy, setPrepBusy] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSelectedDistrictServiceable = useMemo(
    () => serviceableDistricts.some((d) => d.toLowerCase() === district.toLowerCase()),
    [serviceableDistricts, district]
  );

  const checkSignedInState = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setCheckingAuth(false);
      return;
    }
    const { data } = await supabase.auth.getSession();
    if (!data?.session) {
      setSignedInEmail(null);
      setCheckingAuth(false);
      return;
    }
    const guard = await runSourceAuthGuard();
    if (!guard.ok) {
      setSignedInEmail(data.session.user.email ?? "");
      setCheckingAuth(false);
      return;
    }
    if (guard.data.role === "admin") {
      router.replace("/admin");
      return;
    }
    if (guard.data.role === "source") {
      router.replace(href("/source"));
      return;
    }
    setSignedInEmail(data.session.user.email ?? "");
    setCheckingAuth(false);
  }, [router, href]);

  useEffect(() => {
    setInWebView(detectInAppWebView());
    void fetchPublicServiceableDistricts().then(setServiceableDistricts);
    void checkSignedInState();

    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { data: authSub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "SIGNED_OUT") {
        void checkSignedInState();
      }
    });
    return () => {
      authSub.subscription.unsubscribe();
    };
  }, [checkSignedInState]);

  // Revoke local object URLs on replacement/unmount to prevent memory leaks on mobile devices
  useEffect(() => {
    return () => {
      if (avatarImg?.previewUrl) URL.revokeObjectURL(avatarImg.previewUrl);
    };
  }, [avatarImg]);

  useEffect(() => {
    return () => {
      if (nidFrontImg?.previewUrl) URL.revokeObjectURL(nidFrontImg.previewUrl);
    };
  }, [nidFrontImg]);

  useEffect(() => {
    return () => {
      if (nidBackImg?.previewUrl) URL.revokeObjectURL(nidBackImg.previewUrl);
    };
  }, [nidBackImg]);

  const handleGoogleContinue = async () => {
    setError(null);
    const supabase = getSupabaseClient();
    if (!supabase) {
      setError(isBn ? "অথেনটিকেশন সেবা সংযুক্ত নয়।" : "Authentication is not configured.");
      return;
    }
    setAuthBusy(true);
    const redirectTo = `${window.location.origin}/${locale}/become-a-source`;
    const { error: oauthErr } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });
    if (oauthErr) {
      setError(oauthErr.message);
      setAuthBusy(false);
    }
  };

  const handleEmailSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (authPassword.length < 8) {
      setError(isBn ? "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।" : "Password must be at least 8 characters.");
      return;
    }
    if (authPassword !== authConfirmPassword) {
      setError(isBn ? "পাসওয়ার্ড দুটি মেলেনি।" : "Passwords do not match.");
      return;
    }
    setAuthBusy(true);
    const res = await signupSourceEmail({
      email: authEmail.trim().toLowerCase(),
      password: authPassword,
      turnstileToken: authTurnstile || undefined,
      websiteHoneypot: honeypot || undefined,
    });
    if (!res.ok) {
      setError(res.error);
      setTurnstileReset((v) => v + 1);
      setAuthBusy(false);
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setAuthBusy(false);
      return;
    }
    const { error: signErr } = await supabase.auth.signInWithPassword({
      email: authEmail.trim().toLowerCase(),
      password: authPassword,
    });
    if (signErr) {
      setError(signErr.message);
      setAuthBusy(false);
      return;
    }
    setAuthBusy(false);
    setTurnstileReset((v) => v + 1);
    await checkSignedInState();
  };

  const handleImagePick = async (
    kind: "avatar" | "nid_front" | "nid_back",
    file: File | undefined
  ) => {
    if (!file) return;
    setError(null);
    setPrepBusy(kind);
    try {
      const prepared = await prepareSafeUploadImage(file, {
        maxBytes: kind === "avatar" ? 3 * 1024 * 1024 : 5 * 1024 * 1024,
        maxDimension: kind === "avatar" ? 900 : 1800,
        blurThreshold: kind === "avatar" ? 25 : 45,
      });
      if (kind === "avatar") setAvatarImg(prepared);
      if (kind === "nid_front") setNidFrontImg(prepared);
      if (kind === "nid_back") setNidBackImg(prepared);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process image.");
    } finally {
      setPrepBusy(null);
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!nidFrontImg || !nidBackImg) {
      setError(
        isBn
          ? "এনআইডি কার্ডের সামনের এবং পেছনের উভয় দিকের স্পষ্ট ছবি আপলোড করুন।"
          : "Please upload clear photos of both the front and back of your NID card."
      );
      return;
    }
    if (!acceptedTerms) {
      setError(
        isBn
          ? "আবেদন জমা দিতে সোর্স শর্তাবলি এবং এনআইডি যাচাইকরণ সম্মতিতে টিক দিন।"
          : "Please accept the Source Terms and NID verification consent to continue."
      );
      return;
    }

    setSubmitting(true);
    try {
      // 1. Upload EXIF-stripped images via single-use signed URLs
      let profilePhotoPath = "";
      if (avatarImg) {
        const up = await uploadSourceImage("profile_photo", avatarImg.blob, avatarImg.contentType);
        if (!up.ok) throw new Error(up.error);
        profilePhotoPath = up.path;
      }

      const [frontUp, backUp] = await Promise.all([
        uploadSourceImage("nid_front", nidFrontImg.blob, nidFrontImg.contentType),
        uploadSourceImage("nid_back", nidBackImg.blob, nidBackImg.contentType),
      ]);
      if (!frontUp.ok) throw new Error(frontUp.error);
      if (!backUp.ok) throw new Error(backUp.error);

      // 2. Submit application (server validates magic bytes + computes SHA-256 + creates pending row)
      const res = await submitSourceApplication({
        fullName: fullName.trim(),
        fullNameBn: fullNameBn.trim(),
        businessName: businessName.trim(),
        businessNameBn: businessNameBn.trim(),
        profilePhotoPath,
        village: village.trim(),
        unionName: unionName.trim(),
        upazila: upazila.trim(),
        district: district.trim(),
        mobile: mobile.trim(),
        nidFrontPath: frontUp.path,
        nidBackPath: backUp.path,
        bio: bio.trim(),
        acceptedTerms: true,
        termsVersion: "v1.0",
        turnstileToken: submitTurnstile || undefined,
        websiteHoneypot: honeypot || undefined,
      });

      if (!res.ok) {
        setTurnstileReset((v) => v + 1);
        throw new Error(res.error);
      }

      router.replace(href("/source"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit application.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[80vh] bg-[#F6FBF8] py-8 sm:py-12 px-4">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Clean Emerald Retail Banner */}
        <div className="bg-[#045D41] text-white rounded-3xl p-6 sm:p-8 shadow-sm">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-emerald-100 text-xs font-bold mb-3">
            <Leaf className="w-4 h-4 text-amber-300" />
            <span>
              {isBn
                ? "পাইলট ক্যাটাগরি: খাঁটি ঘি • খেজুরের গুড় • দেশি ডিম"
                : "Pilot Categories: Pure Ghee • Date-Palm Jaggery • Deshi Eggs"}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            {isBn
              ? "সাধ্যের বাজারে সোর্স হিসেবে যোগ দিন"
              : "Join Sadhyer Bazar as a Verified Source"}
          </h1>
          <p className="text-sm text-emerald-100/90 mt-2 max-w-2xl leading-relaxed">
            {isBn
              ? "আপনি আপনার গ্রামের খাঁটি পণ্য ও আপনার নির্ধারিত মূল্য জমা দেবেন। আমরা সরাসরি আপনার কাছ থেকে সংগ্রহ করে শহরের ক্রেতার ঘরে পৌঁছে দেব এবং আপনাকে আপনার নির্ধারিত সম্পূর্ণ মূল্য পরিশোধ করব।"
              : "Submit your authentic village products at your own price. We collect directly from you, handle city delivery, and pay you your listed source price reliably."}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-5 pt-5 border-t border-white/15 text-xs">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{isBn ? "১. আবেদন ও ফোন যাচাই" : "1. Apply & Manual Phone Check"}</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{isBn ? "২. নিরাপদ এনআইডি ভল্ট" : "2. Private Encrypted NID Vault"}</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{isBn ? "৩. অনুমোদনের পর পণ্য বিক্রি" : "3. Sell After Owner Approval"}</span>
            </div>
          </div>
        </div>

        {/* Main Card */}
        <div className="bg-white rounded-3xl border border-emerald-100 shadow-[0_8px_30px_rgba(5,142,99,0.05)] p-6 sm:p-8 space-y-6">
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs sm:text-sm text-red-800 font-medium flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {checkingAuth ? (
            <div className="py-14 flex flex-col items-center gap-3 text-stone-500 text-sm">
              <Loader2 className="w-6 h-6 animate-spin text-[#058E63]" />
              <span>{isBn ? "প্রস্তুত হচ্ছে..." : "Preparing registration form..."}</span>
            </div>
          ) : !signedInEmail ? (
            /* STEP 1: ACCOUNT AUTH */
            <div className="space-y-6">
              <div>
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#058E63]">
                  {isBn ? "ধাপ ১ / ২ — অ্যাকাউন্ট তৈরি বা লগইন" : "Step 1 of 2 — Create or Sign In to Your Account"}
                </span>
                <h2 className="text-xl font-extrabold text-stone-900 mt-1">
                  {isBn
                    ? "প্রথমে আপনার গুগল বা ইমেইল অ্যাকাউন্ট যুক্ত করুন"
                    : "First, connect your Google or Email account"}
                </h2>
                <p className="text-xs text-stone-500 mt-1">
                  {isBn
                    ? "ইমেইল কনফার্মেশন লিংক ছাড়াই দ্রুত অ্যাকাউন্ট তৈরি হবে। অনুমোদনের আগে আমাদের টিম ফোনে কথা বলে যাচাই করবে।"
                    : "No inbox confirmation link needed. All verification happens manually via our Owner review and phone call."}
                </p>
              </div>

              {inWebView && (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <ExternalLink className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      {isBn
                        ? "ফেসবুক / মেসেঞ্জার ব্রাউজার ব্যবহার করছেন?"
                        : "Opened inside Facebook or Messenger?"}
                    </span>
                  </p>
                  <p className="text-amber-900/90">
                    {isBn
                      ? "Google লগইন কাজ না করলে নিচের ইমেইল ও পাসওয়ার্ড ফর্ম ব্যবহার করুন, অথবা Chrome/Safari-তে খুলুন।"
                      : "Google blocks sign-in inside in-app browsers. Use the Email + Password option below or open in Chrome/Safari."}
                  </p>
                </div>
              )}

              <button
                type="button"
                disabled={authBusy}
                onClick={handleGoogleContinue}
                className="w-full py-3.5 px-4 rounded-xl bg-white hover:bg-stone-50 border-2 border-emerald-200 text-stone-900 font-bold text-sm transition cursor-pointer flex items-center justify-center gap-2.5"
              >
                <span className="w-6 h-6 rounded-full bg-emerald-50 text-[#058E63] font-black text-xs flex items-center justify-center border border-emerald-200">
                  G
                </span>
                <span>
                  {isBn
                    ? "Google দিয়ে শুরু করুন (সবচেয়ে সহজ)"
                    : "Continue with Google (Fastest)"}
                </span>
              </button>

              <div className="relative flex items-center justify-center">
                <div className="border-t border-stone-200 w-full" />
                <span className="bg-white px-3 text-[11px] font-bold text-stone-400 uppercase whitespace-nowrap">
                  {isBn ? "অথবা ইমেইল ও পাসওয়ার্ড দিয়ে অ্যাকাউন্ট করুন" : "or Register with Email & Password"}
                </span>
                <div className="border-t border-stone-200 w-full" />
              </div>

              <form onSubmit={handleEmailSignup} className="space-y-4">
                {/* Hidden Honeypot */}
                <input
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  className="hidden"
                  aria-hidden="true"
                />
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    {isBn ? "ইমেইল ঠিকানা *" : "Email Address *"}
                  </label>
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1.5">
                      {isBn ? "পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর) *" : "Password (min 8 chars) *"}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1.5">
                      {isBn ? "পাসওয়ার্ড নিশ্চিত করুন *" : "Confirm Password *"}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={authConfirmPassword}
                      onChange={(e) => setAuthConfirmPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
                    />
                  </div>
                </div>

                <TurnstileWidget onToken={setAuthTurnstile} resetTrigger={turnstileReset} />

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 rounded-xl bg-[#058E63] hover:bg-[#047852] disabled:opacity-60 text-white font-bold text-sm transition cursor-pointer flex items-center justify-center gap-2"
                >
                  {authBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {isBn ? "পরবর্তী ধাপে যান (আবেদন ফর্ম)" : "Continue to Application Form"}
                  </span>
                </button>
              </form>

              <p className="text-xs text-stone-500 text-center">
                {isBn ? "আগেই অ্যাকাউন্ট তৈরি করেছেন?" : "Already have a source account?"}{" "}
                <LocaleLink href="/login" className="text-[#058E63] font-bold hover:underline">
                  {isBn ? "এখানে লগইন করুন" : "Sign in here"}
                </LocaleLink>
              </p>
            </div>
          ) : (
            /* STEP 2: 9-FIELD APPLICATION FORM */
            <form onSubmit={handleSubmitApplication} className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-stone-100">
                <div>
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#058E63]">
                    {isBn ? "ধাপ ২ / ২ — সোর্স ও এনআইডি যাচাইকরণ ফর্ম" : "Step 2 of 2 — Source & NID Verification Details"}
                  </span>
                  <h2 className="text-xl font-extrabold text-stone-900 mt-1">
                    {isBn ? "আপনার পরিচয় ও ঠিকানা পূরণ করুন" : "Complete Your Producer Profile"}
                  </h2>
                </div>
                <span className="text-xs px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                  {signedInEmail}
                </span>
              </div>

              {/* Hidden Honeypot */}
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
                className="hidden"
                aria-hidden="true"
              />

              {/* 1 & 2. Name & Optional Farm Name */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    {isBn ? "পূর্ণ নাম (ইংরেজি — এনআইডি অনুযায়ী) *" : "Full Name (English — matching NID) *"}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Md. Karim Mia"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    {isBn ? "পূর্ণ নাম (বাংলা — ঐচ্ছিক)" : "Full Name (Bangla — Optional)"}
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={fullNameBn}
                    onChange={(e) => setFullNameBn(e.target.value)}
                    placeholder={isBn ? "যেমন: মোঃ করিম মিয়া" : "Optional local script name"}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    {isBn ? "খামার বা প্রতিষ্ঠানের নাম (ঐচ্ছিক)" : "Farm / Producer Name (Optional)"}
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="e.g. Sariakandi Agro Farm"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-[#058E63]" />
                      {isBn ? "মোবাইল নম্বর (কল দিয়ে যাচাই করা হবে) *" : "Mobile Number (Verified by Phone Call) *"}
                    </span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm font-mono focus:outline-none focus:border-[#058E63]"
                  />
                  <p className="text-[11px] text-stone-500 mt-1">
                    {isBn
                      ? "এটি প্রোফাইল নম্বর (কখনো ক্রেতাকে দেখানো হবে না); আমাদের টিম সরাসরি কল করে যাচাই করবে।"
                      : "Private contact only (never shown publicly); our team will call to verify."}
                  </p>
                </div>
              </div>

              {/* 3. Structured Address (64 BD Districts + Serviceable Zone Badge) */}
              <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-stone-700 flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-[#058E63]" />
                    <span>{isBn ? "উৎপাদন স্থানের পূর্ণ ঠিকানা" : "Structured Production Address"}</span>
                  </h3>
                  {isSelectedDistrictServiceable ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 text-[11px] font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {isBn ? "পাইলট সংগ্রহ এলাকাভুক্ত" : "Active Pilot Collection Zone"}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {isBn ? "বর্তমান পাইলট এলাকার বাইরে (তবুও আবেদন করতে পারবেন)" : "Outside Current Pilot Zone (Still Welcome to Apply)"}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">
                      {isBn ? "জেলা (৬৪ জেলা) *" : "District (All 64 Districts) *"}
                    </label>
                    <select
                      required
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
                    >
                      {BD_64_DISTRICTS.map((d) => (
                        <option key={d.name} value={d.name}>
                          {isBn ? `${d.nameBn} (${d.name})` : d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">
                      {isBn ? "উপজেলা / থানা *" : "Upazila / Thana *"}
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={100}
                      value={upazila}
                      onChange={(e) => setUpazila(e.target.value)}
                      placeholder={isBn ? "যেমন: সারিয়াকান্দি" : "e.g. Sariakandi"}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">
                      {isBn ? "ইউনিয়ন / পৌরসভা *" : "Union / Pourashava *"}
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={100}
                      value={unionName}
                      onChange={(e) => setUnionName(e.target.value)}
                      placeholder={isBn ? "যেমন: ফুলবাড়ী" : "e.g. Fulbari"}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">
                      {isBn ? "গ্রাম / মহল্লা *" : "Village / Area *"}
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={100}
                      value={village}
                      onChange={(e) => setVillage(e.target.value)}
                      placeholder={isBn ? "যেমন: চর চন্দনবাইশা" : "e.g. Char Chandanbaisha"}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
                    />
                  </div>
                </div>
              </div>

              {/* 4. Profile Photo + Private NID Front & Back Uploads */}
              <div className="space-y-4">
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-stone-700 flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-[#058E63]" />
                    <span>{isBn ? "ছবি ও এনআইডি যাচাইকরণ (সম্পূর্ণ গোপন ভল্ট)" : "Photo & Private NID Verification"}</span>
                  </h3>
                  <p className="text-[11px] text-stone-500 mt-1">
                    {isBn
                      ? "অনুমোদনের পর শুধু আপনার মুখের ছবি, নাম ও ঠিকানা ক্রেতারা দেখতে পারবেন। এনআইডি ও মোবাইল নম্বর কখনোই প্রকাশ করা হয় না এবং ছবি আপলোডের আগে লোকেশন তথ্য (EXIF) স্বয়ংক্রিয়ভাবে মুছে ফেলা হয়।"
                      : "Only your photo, name, and address are shown publicly after approval. NID photos and mobile numbers are strictly private, EXIF metadata is stripped automatically, and we never store your NID number."}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {/* Profile Photo */}
                  <label className="block rounded-2xl border-2 border-dashed border-stone-200 hover:border-[#058E63] p-4 text-center cursor-pointer transition bg-stone-50/50">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => void handleImagePick("avatar", e.target.files?.[0])}
                    />
                    {avatarImg ? (
                      <div className="space-y-2">
                        <img
                          src={avatarImg.previewUrl}
                          alt="Profile preview"
                          className="w-20 h-20 rounded-full object-cover mx-auto border border-emerald-200"
                        />
                        <p className="text-[11px] font-bold text-emerald-700">
                          {isBn ? "প্রোফাইল ছবি প্রস্তুত" : "Profile photo ready"}
                        </p>
                      </div>
                    ) : (
                      <div className="py-3 space-y-1.5">
                        {prepBusy === "avatar" ? (
                          <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#058E63]" />
                        ) : (
                          <Upload className="w-6 h-6 mx-auto text-stone-400" />
                        )}
                        <p className="text-xs font-bold text-stone-700">
                          {isBn ? "আপনার স্পষ্ট ছবি" : "Your Profile Photo"}
                        </p>
                        <p className="text-[10px] text-stone-500">
                          {isBn ? "JPG/PNG/WebP • সর্বোচ্চ ৩ MB" : "JPG/PNG/WebP • max 3 MB"}
                        </p>
                      </div>
                    )}
                  </label>

                  {/* NID Front */}
                  <label className="block rounded-2xl border-2 border-dashed border-emerald-200 hover:border-[#058E63] p-4 text-center cursor-pointer transition bg-emerald-50/30">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => void handleImagePick("nid_front", e.target.files?.[0])}
                    />
                    {nidFrontImg ? (
                      <div className="space-y-2">
                        <img
                          src={nidFrontImg.previewUrl}
                          alt="NID front preview"
                          className="w-full h-20 rounded-lg object-cover border border-emerald-200"
                        />
                        <p className="text-[11px] font-bold text-emerald-800">
                          {isBn ? "এনআইডি সামনের দিক *" : "NID Front Ready *"}
                        </p>
                        {nidFrontImg.isBlurryWarning && (
                          <p className="text-[10px] text-amber-800 bg-amber-100 rounded-md px-2 py-1 font-semibold">
                            {isBn
                              ? "ছবিটি একটু ঝাপসা মনে হচ্ছে — আরও পরিষ্কার ছবি তুললে যাচাই দ্রুত হবে।"
                              : "Photo looks slightly blurry — a sharper photo speeds up verification."}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="py-3 space-y-1.5">
                        {prepBusy === "nid_front" ? (
                          <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#058E63]" />
                        ) : (
                          <Upload className="w-6 h-6 mx-auto text-[#058E63]" />
                        )}
                        <p className="text-xs font-bold text-stone-800">
                          {isBn ? "এনআইডি সামনের দিক *" : "NID Front Photo *"}
                        </p>
                        <p className="text-[10px] text-stone-500">
                          {isBn ? "প্রাইভেট ভল্ট • সর্বোচ্চ ৫ MB" : "Private Vault • max 5 MB"}
                        </p>
                      </div>
                    )}
                  </label>

                  {/* NID Back */}
                  <label className="block rounded-2xl border-2 border-dashed border-emerald-200 hover:border-[#058E63] p-4 text-center cursor-pointer transition bg-emerald-50/30">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => void handleImagePick("nid_back", e.target.files?.[0])}
                    />
                    {nidBackImg ? (
                      <div className="space-y-2">
                        <img
                          src={nidBackImg.previewUrl}
                          alt="NID back preview"
                          className="w-full h-20 rounded-lg object-cover border border-emerald-200"
                        />
                        <p className="text-[11px] font-bold text-emerald-800">
                          {isBn ? "এনআইডি পেছনের দিক *" : "NID Back Ready *"}
                        </p>
                        {nidBackImg.isBlurryWarning && (
                          <p className="text-[10px] text-amber-800 bg-amber-100 rounded-md px-2 py-1 font-semibold">
                            {isBn
                              ? "ছবিটি একটু ঝাপসা মনে হচ্ছে — স্পষ্ট ছবি দিন।"
                              : "Photo looks slightly blurry — consider retaking."}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="py-3 space-y-1.5">
                        {prepBusy === "nid_back" ? (
                          <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#058E63]" />
                        ) : (
                          <Upload className="w-6 h-6 mx-auto text-[#058E63]" />
                        )}
                        <p className="text-xs font-bold text-stone-800">
                          {isBn ? "এনআইডি পেছনের দিক *" : "NID Back Photo *"}
                        </p>
                        <p className="text-[10px] text-stone-500">
                          {isBn ? "প্রাইভেট ভল্ট • সর্বোচ্চ ৫ MB" : "Private Vault • max 5 MB"}
                        </p>
                      </div>
                    )}
                  </label>
                </div>
              </div>

              {/* Short Producer Bio */}
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">
                  {isBn
                    ? "আপনার পণ্য ও খামার সম্পর্কে সংক্ষিপ্ত বিবরণ (ঐচ্ছিক)"
                    : "Short Story About Your Farm / Products (Optional)"}
                </label>
                <textarea
                  rows={3}
                  maxLength={600}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder={
                    isBn
                      ? "যেমন: আমাদের বাড়িতে দেশি গরুর দুধ থেকে খাঁটি গাওয়া ঘি ও শীতকালে খেজুরের গুড় তৈরি করি..."
                      : "e.g. We produce pure hand-churned desi cow ghee and free-range village eggs..."
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
                />
              </div>

              {/* Mandatory Consent & Anti-Direct-Selling Terms (P5) */}
              <label className="flex items-start gap-3 p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-1 w-4 h-4 accent-[#058E63] shrink-0"
                />
                <span className="text-xs text-stone-700 leading-relaxed">
                  {isBn
                    ? "আমি সম্মত হচ্ছি যে আমার এনআইডি ছবি শুধুমাত্র সাধ্যের বাজার মালিকের পরিচয় যাচাইয়ের জন্য নিরাপদ প্রাইভেট ভল্টে সংরক্ষিত থাকবে (যাচাই শেষে মুছে ফেলার সুবিধা সহ), অনুমোদনের পর আমার ছবি, নাম ও ঠিকানা ওয়েবসাইটে প্রদর্শিত হবে, এবং আমি প্ল্যাটফর্মের ক্রেতাদের সাথে সরাসরি বাইরে পণ্য লেনদেন (বাইপাস) করব না।"
                    : "I consent to Sadhyer Bazar securely storing my NID photos in a private vault solely for Owner identity verification (eligible for purge after verification), publishing my photo, name, and address after approval, and I agree to the Source Terms including not bypassing Sadhyer Bazar to sell directly to platform customers."}
                </span>
              </label>

              <TurnstileWidget onToken={setSubmitTurnstile} resetTrigger={turnstileReset} />

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 rounded-xl bg-[#058E63] hover:bg-[#047852] disabled:opacity-60 text-white font-extrabold text-sm shadow-sm transition cursor-pointer flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {submitting
                    ? isBn
                      ? "নিরাপদভাবে আপলোড ও জমা হচ্ছে..."
                      : "Uploading Securely & Submitting..."
                    : isBn
                      ? "যাচাইকরণের জন্য আবেদন জমা দিন"
                      : "Submit Application for Verification"}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
