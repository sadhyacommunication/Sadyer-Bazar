"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { AdminTeamMember } from "@/lib/marketplace/types";
import { adminListTeam, adminManageModerator } from "@/services/sourceApi";

interface TeamAndMfaPanelProps {
  onShowToast: (msg: string) => void;
}

interface EnrolledFactor {
  id: string;
  friendly_name?: string;
  status: string;
}

export default function TeamAndMfaPanel({ onShowToast }: TeamAndMfaPanelProps) {
  // Team roster state
  const [members, setMembers] = useState<AdminTeamMember[]>([]);
  const [loadingTeam, setLoadingTeam] = useState(true);
  const [teamError, setTeamError] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [addingMod, setAddingMod] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  // Optional Owner TOTP 2FA state (native Supabase Auth MFA)
  const [mfaLoading, setMfaLoading] = useState(true);
  const [factors, setFactors] = useState<EnrolledFactor[]>([]);
  const [enrolling, setEnrolling] = useState(false);
  const [enrollData, setEnrollData] = useState<{
    factorId: string;
    qrCode: string;
    secret: string;
  } | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [verifyingTotp, setVerifyingTotp] = useState(false);
  const [mfaError, setMfaError] = useState<string | null>(null);

  const loadTeam = useCallback(async () => {
    setLoadingTeam(true);
    setTeamError(null);
    const res = await adminListTeam();
    setLoadingTeam(false);
    if (!res.ok) {
      setTeamError(res.error);
      return;
    }
    setMembers(res.data.result.members || []);
  }, []);

  const loadMfaFactors = useCallback(async () => {
    setMfaLoading(true);
    setMfaError(null);
    const supabase = getSupabaseBrowserClient();
    if (!supabase?.auth?.mfa) {
      setMfaLoading(false);
      return;
    }
    try {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) {
        setMfaError(error.message);
      } else {
        setFactors((data?.totp || []) as EnrolledFactor[]);
      }
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : "Could not check 2FA status");
    } finally {
      setMfaLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTeam();
    void loadMfaFactors();
  }, [loadTeam, loadMfaFactors]);

  const handleAddModerator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim()) return;
    setAddingMod(true);
    const res = await adminManageModerator({
      teamAction: "upsert_moderator",
      email: newEmail.trim().toLowerCase(),
      displayName: newName.trim(),
    });
    setAddingMod(false);
    if (!res.ok) {
      onShowToast(`Could not add moderator: ${res.error}`);
      return;
    }
    onShowToast(`Moderator access granted for ${newEmail.trim()}.`);
    setNewEmail("");
    setNewName("");
    await loadTeam();
  };

  const handleToggleMember = async (m: AdminTeamMember) => {
    const action = m.isActive ? "deactivate" : "reactivate";
    setBusyUid(m.userId);
    const res = await adminManageModerator({
      teamAction: action,
      targetUserId: m.userId,
    });
    setBusyUid(null);
    if (!res.ok) {
      onShowToast(`Update failed: ${res.error}`);
      return;
    }
    onShowToast(`${m.email} has been ${action}d.`);
    await loadTeam();
  };

  const handleEnrollTotp = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase?.auth?.mfa) return;
    setMfaError(null);
    setEnrolling(true);
    try {
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Sadhyer Bazar Owner Authenticator",
      });
      if (error || !data) {
        setMfaError(error?.message || "Could not start 2FA enrollment");
        return;
      }
      setEnrollData({
        factorId: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
      });
    } finally {
      setEnrolling(false);
    }
  };

  const handleVerifyTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollData || totpCode.trim().length !== 6) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase?.auth?.mfa) return;
    setMfaError(null);
    setVerifyingTotp(true);
    try {
      const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({
        factorId: enrollData.factorId,
      });
      if (chErr || !challenge) {
        setMfaError(chErr?.message || "Challenge failed");
        return;
      }
      const { error: verErr } = await supabase.auth.mfa.verify({
        factorId: enrollData.factorId,
        challengeId: challenge.id,
        code: totpCode.trim(),
      });
      if (verErr) {
        setMfaError(verErr.message);
        return;
      }
      onShowToast("Owner TOTP 2FA enabled successfully!");
      setEnrollData(null);
      setTotpCode("");
      await loadMfaFactors();
    } finally {
      setVerifyingTotp(false);
    }
  };

  const handleUnenroll = async (factorId: string) => {
    if (!window.confirm("Remove this 2FA authenticator from your Owner account?")) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase?.auth?.mfa) return;
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    if (error) {
      setMfaError(error.message);
      return;
    }
    onShowToast("Authenticator factor removed.");
    await loadMfaFactors();
  };

  return (
    <div className="space-y-6">
      {/* SECTION A: TEAM & MODERATOR MANAGEMENT */}
      <div className="bg-white rounded-3xl border border-stone-200/90 p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-stone-900 flex items-center gap-2">
              <Users className="w-5 h-5 text-[#0F3D2E]" />
              <span>Team &amp; Scoped Moderator Access (S8 RBAC)</span>
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              Moderators can pre-review product content, coordinate Collection List pickups, and
              update delivery logistics — strictly blocked (403 + RLS) from source prices, pricing,
              NIDs, payouts, holds, complaints, and profit reports.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadTeam()}
            disabled={loadingTeam}
            className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingTeam ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>

        <form
          onSubmit={handleAddModerator}
          className="rounded-2xl bg-emerald-50/60 border border-emerald-200 p-4 flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-[200px]">
            <label className="block text-[11px] font-extrabold text-stone-700 mb-1">
              Staff Email (must exist in Supabase Auth → Users) *
            </label>
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="ops.staff@sadhyerbazar.com"
              className="w-full px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs"
            />
          </div>
          <div className="w-full sm:w-52">
            <label className="block text-[11px] font-extrabold text-stone-700 mb-1">
              Display Name
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Dhaka Field Coordinator"
              className="w-full px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={addingMod}
            className="px-4 py-2 rounded-xl bg-[#0F3D2E] hover:bg-[#165b44] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {addingMod ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
            <span>Add Moderator</span>
          </button>
        </form>

        {teamError && (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-3.5 text-xs text-red-900 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{teamError}</span>
          </div>
        )}

        {loadingTeam ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-stone-400">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Loading team members...</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-stone-200 text-[10px] uppercase text-stone-500">
                  <th className="py-2 pr-3">Member</th>
                  <th className="py-2 px-3">Role</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 pl-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {members.map((m) => (
                  <tr key={m.userId}>
                    <td className="py-3 pr-3">
                      <p className="font-bold text-stone-900">{m.displayName || m.email}</p>
                      <p className="text-[11px] font-mono text-stone-500">{m.email}</p>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          m.role === "owner"
                            ? "bg-[#0F3D2E] text-amber-300"
                            : "bg-indigo-100 text-indigo-900"
                        }`}
                      >
                        {m.role}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          m.isActive
                            ? "bg-emerald-100 text-emerald-900"
                            : "bg-stone-200 text-stone-600"
                        }`}
                      >
                        {m.isActive ? "Active" : "Deactivated"}
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      {m.role === "moderator" ? (
                        <button
                          type="button"
                          disabled={busyUid === m.userId}
                          onClick={() => void handleToggleMember(m)}
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold cursor-pointer disabled:opacity-50 ${
                            m.isActive
                              ? "bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200"
                              : "bg-emerald-100 hover:bg-emerald-200 text-emerald-900"
                          }`}
                        >
                          {m.isActive ? "Deactivate" : "Reactivate"}
                        </button>
                      ) : (
                        <span className="text-[11px] text-stone-400 font-semibold">Protected Owner</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* SECTION B: OPTIONAL OWNER ADMIN TOTP 2FA */}
      <div className="bg-white rounded-3xl border border-stone-200/90 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-stone-900 flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-[#0F3D2E]" />
              <span>Optional Owner Admin 2FA (Authenticator App TOTP)</span>
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              Optional extra protection for your Owner account using Google Authenticator or Authy.
              Village sources never need 2FA.
            </p>
          </div>
          {!enrollData && (
            <button
              type="button"
              disabled={enrolling}
              onClick={() => void handleEnrollTotp()}
              className="px-4 py-2 rounded-xl bg-[#0F3D2E] hover:bg-[#165b44] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {enrolling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5 text-amber-300" />}
              <span>Set Up Authenticator App</span>
            </button>
          )}
        </div>

        {mfaError && (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-3.5 text-xs text-red-900 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{mfaError}</span>
          </div>
        )}

        {mfaLoading ? (
          <p className="text-xs text-stone-400">Checking enrolled 2FA authenticators...</p>
        ) : factors.length > 0 ? (
          <div className="space-y-2">
            {factors.map((f) => (
              <div
                key={f.id}
                className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  <span className="font-extrabold text-emerald-950">
                    {f.friendly_name || "Authenticator App"} ({f.status})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleUnenroll(f.id)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </button>
              </div>
            ))}
          </div>
        ) : !enrollData ? (
          <p className="text-xs text-stone-500">
            No TOTP authenticator enrolled yet. Click &ldquo;Set Up Authenticator App&rdquo; above
            if you want 6-digit 2FA codes on sign-in.
          </p>
        ) : null}

        {enrollData && (
          <form
            onSubmit={handleVerifyTotp}
            className="rounded-2xl bg-stone-50 border border-stone-200 p-4 flex flex-col sm:flex-row items-center gap-5"
          >
            <img
              src={enrollData.qrCode}
              alt="TOTP QR Code"
              className="w-40 h-40 rounded-2xl bg-white p-2 border border-stone-200 shrink-0"
            />
            <div className="space-y-3 flex-1">
              <p className="text-xs text-stone-700 font-semibold">
                1. Scan this QR code in Google Authenticator / Authy, or enter secret:{" "}
                <code className="font-mono font-black bg-white px-2 py-0.5 rounded border border-stone-200">
                  {enrollData.secret}
                </code>
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="6-digit code"
                  className="w-36 px-3 py-2 rounded-xl bg-white border border-stone-200 font-mono font-black text-sm tracking-widest"
                />
                <button
                  type="submit"
                  disabled={verifyingTotp || totpCode.length !== 6}
                  className="px-4 py-2 rounded-xl bg-[#0F3D2E] hover:bg-[#165b44] disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer"
                >
                  {verifyingTotp ? "Verifying..." : "Verify & Enable 2FA"}
                </button>
                <button
                  type="button"
                  onClick={() => setEnrollData(null)}
                  className="px-3 py-2 rounded-xl bg-white border border-stone-200 text-stone-600 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
