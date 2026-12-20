"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { StatusBadge } from "@/components/StatusBadge";
import { fetchComplaints, fetchDepartments } from "@/lib/api";
import type { Complaint, Department } from "@/lib/types";

export default function HomePage() {
  const { user, token, isLoading } = useAuth();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [deptError, setDeptError] = useState<string | null>(null);

  useEffect(() => {
    fetchDepartments("thiruchitrambalam")
      .then(setDepartments)
      .catch((err: unknown) => {
        setDeptError(
          err instanceof Error ? err.message : "Could not load village departments"
        );
      });
  }, []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetchComplaints(token)
      .then((data) => {
        if (!cancelled) setComplaints(data);
      })
      .catch(() => {
        // Handled on dedicated complaints page
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const visibleComplaints = token ? complaints : [];
  const activeCount = visibleComplaints.filter((c) => c.status !== "completed").length;
  const completedCount = visibleComplaints.filter((c) => c.status === "completed").length;

  return (
    <AppShell>
      <div className="space-y-6">
        <section className="rounded-2xl bg-gradient-to-br from-teal-700 to-teal-900 p-6 text-white shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-100">
            Villupuram District • Tamil Nadu
          </p>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight">
            {user ? `Vanakkam, ${user.name}` : "Thiruchitrambalam Digital Seva"}
          </h1>
          <p className="mt-2 max-w-xl text-sm text-teal-50">
            Report street, water, sanitation, and public utility issues directly to
            Thiruchitrambalam Village Panchayat and track every step transparently.
          </p>

          <div className="mt-5 flex flex-wrap gap-3">
            {!isLoading && user ? (
              <>
                <Link
                  href="/complaints/new"
                  className="inline-flex min-h-11 items-center justify-center rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-teal-900 shadow-sm transition hover:bg-teal-50"
                >
                  + Report a Village Issue
                </Link>
                <Link
                  href="/complaints"
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-teal-300/40 bg-teal-800/40 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800/70"
                >
                  {user.role === "resident" ? "Track My Issues" : "Open Work Queue"}
                </Link>
              </>
            ) : (
              <>
                <Link
                  href="/register"
                  className="inline-flex min-h-11 items-center justify-center rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-teal-900 shadow-sm transition hover:bg-teal-50"
                >
                  Register as Resident
                </Link>
                <Link
                  href="/login"
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-teal-300/40 bg-teal-800/40 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800/70"
                >
                  Sign In
                </Link>
              </>
            )}
          </div>
        </section>

        {user && (
          <section className="grid grid-cols-3 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Total</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {visibleComplaints.length}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Active</p>
              <p className="mt-1 text-2xl font-bold text-amber-700">{activeCount}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Completed</p>
              <p className="mt-1 text-2xl font-bold text-emerald-700">
                {completedCount}
              </p>
            </div>
          </section>
        )}

        {user && visibleComplaints.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Recent Complaints
              </h2>
              <Link
                href="/complaints"
                className="text-xs font-semibold text-teal-700 hover:underline"
              >
                View all
              </Link>
            </div>
            <div className="space-y-2.5">
              {visibleComplaints.slice(0, 3).map((item) => (
                <Link
                  key={item.id}
                  href={`/complaints/${item.id}`}
                  className="block rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-teal-300"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {item.department_name || "General"} •{" "}
                        {new Date(item.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <StatusBadge status={item.status} />
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="space-y-3">
          <h2 className="text-base font-bold text-slate-900">
            Panchayat Service Departments
          </h2>
          {deptError ? (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
              {deptError}. Make sure the FastAPI server is running on port 8000.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {departments.map((dept) => (
                <div
                  key={dept.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4"
                >
                  <p className="text-sm font-semibold text-slate-900">{dept.name}</p>
                  {dept.description && (
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {dept.description}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
