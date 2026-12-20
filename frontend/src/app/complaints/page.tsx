"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { StatusBadge, getStatusLabel } from "@/components/StatusBadge";
import { fetchComplaints } from "@/lib/api";
import type { Complaint, ComplaintStatus } from "@/lib/types";

const FILTER_STATUSES: Array<ComplaintStatus | "all"> = [
  "all",
  "submitted",
  "verified",
  "assigned",
  "in_progress",
  "completed",
];

export default function ComplaintsListPage() {
  const router = useRouter();
  const { user, token, isLoading } = useAuth();
  const [statusFilter, setStatusFilter] = useState<ComplaintStatus | "all">("all");
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const requestKey = token ? `${token}:${statusFilter}` : null;
  const loadingList = Boolean(requestKey) && loadedKey !== requestKey;

  useEffect(() => {
    if (!isLoading && !token) {
      router.replace("/login");
    }
  }, [isLoading, token, router]);

  useEffect(() => {
    if (!token || !requestKey) return;
    let cancelled = false;
    fetchComplaints(
      token,
      statusFilter === "all" ? undefined : { status: statusFilter }
    )
      .then((data) => {
        if (!cancelled) {
          setComplaints(data);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load complaints");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [token, statusFilter, requestKey]);

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              {user?.role === "resident" ? "My Complaints" : "Village Complaints Queue"}
            </h1>
            <p className="text-sm text-slate-600">
              {user?.role === "resident"
                ? "Track progress on issues you have submitted."
                : "Review, verify, and update village service requests."}
            </p>
          </div>
          <Link
            href="/complaints/new"
            className="inline-flex min-h-10 items-center rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800"
          >
            + Report Issue
          </Link>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {FILTER_STATUSES.map((status) => {
            const active = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-teal-700 text-white"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                }`}
              >
                {status === "all" ? "All" : getStatusLabel(status)}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {loadingList ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading complaints...
          </div>
        ) : complaints.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="text-sm font-semibold text-slate-800">
              No complaints found
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {statusFilter === "all"
                ? "Submit a new village service issue to get started."
                : "No complaints match this status filter."}
            </p>
            <Link
              href="/complaints/new"
              className="mt-4 inline-flex min-h-10 items-center rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              Report an Issue
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {complaints.map((complaint) => (
              <Link
                key={complaint.id}
                href={`/complaints/${complaint.id}`}
                className="block rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-teal-300"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h2 className="text-sm font-bold text-slate-900">
                      {complaint.title}
                    </h2>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                      {complaint.description}
                    </p>
                  </div>
                  <StatusBadge status={complaint.status} />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                  <span>{complaint.department_name || "General"}</span>
                  {complaint.location_details && (
                    <span>• {complaint.location_details}</span>
                  )}
                  {user?.role !== "resident" && complaint.submitter_name && (
                    <span>• By {complaint.submitter_name}</span>
                  )}
                  <span>
                    • {new Date(complaint.created_at).toLocaleDateString()}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
