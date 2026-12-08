"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";
import type { ActivityLogEntry } from "@/lib/marketplace/types";
import { adminGetActivityLogs } from "@/services/sourceApi";

export default function ActivityLogPanel() {
  const [source, setSource] = useState<"all" | "audit" | "transition" | "security">("all");
  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await adminGetActivityLogs(source, 120);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setLogs(res.data.result.logs || []);
  }, [source]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter((l) =>
      [l.eventKey, l.targetId, l.actorLabel, l.summary, JSON.stringify(l.metadata || {})]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [logs, search]);

  return (
    <div className="bg-white rounded-3xl border border-stone-200/90 p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: "all", label: "All Events" },
              { key: "audit", label: "Admin Audit Log" },
              { key: "transition", label: "Status Transitions" },
              { key: "security", label: "Security Events" },
            ] as const
          ).map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setSource(f.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                source === f.key
                  ? "bg-[#0F3D2E] text-white"
                  : "bg-stone-100 text-stone-700 hover:bg-stone-200"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search action, actor, ID..."
              className="pl-8 pr-3 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs w-56"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadLogs()}
            disabled={loading}
            className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-xs text-red-900 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2 text-stone-400 text-xs">
          <Loader2 className="w-6 h-6 animate-spin text-[#0F3D2E]" />
          <span>Loading immutable audit &amp; security logs...</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-12 text-center text-xs text-stone-500">
          <Activity className="w-8 h-8 mx-auto text-stone-300 mb-2" />
          No audit or security records match this filter.
        </div>
      ) : (
        <div className="divide-y divide-stone-100 border border-stone-200 rounded-2xl overflow-hidden">
          {filtered.map((log) => {
            const isCrit = log.severity === "critical";
            const isWarn = log.severity === "warning";
            return (
              <div
                key={log.id}
                className={`p-3.5 text-xs space-y-1 ${isCrit ? "bg-rose-50/60" : "bg-white"}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                        log.logType === "security"
                          ? isCrit
                            ? "bg-rose-600 text-white"
                            : isWarn
                              ? "bg-amber-100 text-amber-900"
                              : "bg-sky-100 text-sky-900"
                          : log.logType === "transition"
                            ? "bg-indigo-100 text-indigo-900"
                            : "bg-emerald-100 text-emerald-900"
                      }`}
                    >
                      {log.logType === "security" && <ShieldAlert className="w-3 h-3 inline mr-1" />}
                      {log.logType}
                    </span>
                    <span className="font-mono font-extrabold text-stone-900">
                      {log.eventKey}
                    </span>
                    {log.targetId && (
                      <span className="font-mono text-[11px] text-stone-500 bg-stone-100 px-1.5 py-0.5 rounded">
                        {log.targetId}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] font-mono text-stone-400">
                    {new Date(log.createdAt).toLocaleString("en-BD")}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-600">
                  <span>
                    Actor: <strong className="text-stone-800">{log.actorLabel}</strong>
                    {log.summary ? ` · ${log.summary}` : ""}
                  </span>
                </div>

                {log.metadata && Object.keys(log.metadata).length > 0 && (
                  <pre className="text-[10px] font-mono text-stone-500 bg-stone-50 rounded-lg px-2.5 py-1.5 overflow-x-auto">
                    {JSON.stringify(log.metadata)}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
