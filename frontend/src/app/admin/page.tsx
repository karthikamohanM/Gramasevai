"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { StatusBadge } from "@/components/StatusBadge";
import {
  adminResetUserPassword,
  createStaffUser,
  fetchComplaints,
  fetchComplaintSummary,
  fetchOrganizationUsers,
  fetchStaffMembers,
} from "@/lib/api";
import type {
  AdminResetPasswordResponse,
  Complaint,
  ComplaintSummary,
  User,
} from "@/lib/types";

export default function AdminDashboardPage() {
  const router = useRouter();
  const { user, token, isLoading } = useAuth();

  const [summary, setSummary] = useState<ComplaintSummary | null>(null);
  const [triageList, setTriageList] = useState<Complaint[]>([]);
  const [staff, setStaff] = useState<User[]>([]);
  const [loadedToken, setLoadedToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [staffName, setStaffName] = useState("");
  const [staffPhone, setStaffPhone] = useState("");
  const [staffPassword, setStaffPassword] = useState("");
  const [staffRole, setStaffRole] = useState<"staff" | "admin">("staff");
  const [creatingStaff, setCreatingStaff] = useState(false);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [staffSuccess, setStaffSuccess] = useState<string | null>(null);

  const [orgUsers, setOrgUsers] = useState<User[]>([]);
  const [resetUserId, setResetUserId] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [resettingUser, setResettingUser] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetResult, setResetResult] = useState<AdminResetPasswordResponse | null>(null);

  const loadingData = Boolean(token) && user?.role === "admin" && loadedToken !== token;

  useEffect(() => {
    if (!isLoading) {
      if (!token) {
        router.replace("/login");
      } else if (user && user.role !== "admin") {
        router.replace("/complaints");
      }
    }
  }, [isLoading, token, user, router]);

  useEffect(() => {
    if (!token || user?.role !== "admin") return;
    let cancelled = false;

    Promise.all([
      fetchComplaintSummary(token),
      fetchComplaints(token),
      fetchStaffMembers(token),
      fetchOrganizationUsers(token),
    ])
      .then(([summaryData, complaintsData, staffData, allUsers]) => {
        if (!cancelled) {
          setSummary(summaryData);
          setTriageList(
            complaintsData.filter(
              (c) => c.status === "submitted" || c.status === "verified"
            )
          );
          setStaff(staffData);
          setOrgUsers(allUsers);
          setResetUserId((prev) => prev || allUsers[0]?.id || "");
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Could not load admin dashboard"
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadedToken(token);
      });

    return () => {
      cancelled = true;
    };
  }, [token, user?.role]);

  const handleCreateStaff = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setStaffError(null);
    setStaffSuccess(null);
    setCreatingStaff(true);
    try {
      const created = await createStaffUser(token, {
        name: staffName,
        phone_number: staffPhone,
        password: staffPassword,
        role: staffRole,
      });
      setStaff((prev) => [...prev, created]);
      setOrgUsers((prev) => [...prev, created]);
      setStaffName("");
      setStaffPhone("");
      setStaffPassword("");
      setStaffSuccess(`Added ${created.name} (${created.role})`);
    } catch (err: unknown) {
      setStaffError(
        err instanceof Error ? err.message : "Could not create staff member"
      );
    } finally {
      setCreatingStaff(false);
    }
  };

  const handleAdminPasswordReset = async (mode: "code" | "direct") => {
    if (!token || !resetUserId) return;
    if (mode === "direct" && tempPassword.trim().length < 6) {
      setResetError("Temporary password must be at least 6 characters");
      return;
    }
    setResetError(null);
    setResetResult(null);
    setResettingUser(true);
    try {
      const response = await adminResetUserPassword(
        token,
        resetUserId,
        mode === "direct" ? tempPassword.trim() : undefined
      );
      setResetResult(response);
      if (mode === "direct") {
        setTempPassword("");
      }
    } catch (err: unknown) {
      setResetError(
        err instanceof Error ? err.message : "Could not reset user password"
      );
    } finally {
      setResettingUser(false);
    }
  };

  if (isLoading || (user && user.role !== "admin")) {
    return (
      <AppShell>
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Checking permissions...
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">
              Thiruchitrambalam Panchayat Office
            </p>
            <h1 className="text-xl font-bold text-slate-900">Admin Dashboard</h1>
          </div>
          <Link
            href="/complaints"
            className="inline-flex min-h-10 items-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            All Complaints
          </Link>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {loadingData || !summary ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading panchayat analytics...
          </div>
        ) : (
          <>
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium text-slate-500">Total Issues</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {summary.total}
                </p>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
                <p className="text-xs font-medium text-amber-800">Unassigned</p>
                <p className="mt-1 text-2xl font-bold text-amber-900">
                  {summary.unassigned}
                </p>
              </div>
              <div className="rounded-2xl border border-purple-200 bg-purple-50/60 p-4">
                <p className="text-xs font-medium text-purple-800">In Progress</p>
                <p className="mt-1 text-2xl font-bold text-purple-900">
                  {summary.by_status.in_progress}
                </p>
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                <p className="text-xs font-medium text-emerald-800">Completed</p>
                <p className="mt-1 text-2xl font-bold text-emerald-900">
                  {summary.by_status.completed}
                </p>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-sm font-bold text-slate-900">
                Issues by Department
              </h2>
              <div className="mt-4 space-y-3">
                {summary.by_department.map((dept) => {
                  const pct =
                    summary.total > 0
                      ? Math.round((dept.count / summary.total) * 100)
                      : 0;
                  return (
                    <div key={dept.department_id ?? "uncategorized"}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800">
                          {dept.department_name}
                        </span>
                        <span className="font-semibold text-slate-600">
                          {dept.count}
                        </span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-teal-700"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="text-sm font-bold text-slate-900">
                Needs Verification or Assignment ({triageList.length})
              </h2>
              {triageList.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
                  All active complaints have been assigned to staff.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {triageList.map((item) => (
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
                            {item.submitter_name || "Resident"}
                          </p>
                        </div>
                        <StatusBadge status={item.status} />
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <section className="grid gap-5 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="text-sm font-bold text-slate-900">
                  Panchayat Team ({staff.length})
                </h2>
                <ul className="mt-3 divide-y divide-slate-100">
                  {staff.map((member) => (
                    <li
                      key={member.id}
                      className="flex items-center justify-between py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          {member.name}
                        </p>
                        <p className="text-slate-500">{member.phone_number}</p>
                      </div>
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold capitalize text-slate-700">
                        {member.role}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="text-sm font-bold text-slate-900">
                  Add Staff or Admin Account
                </h2>
                {staffError && (
                  <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    {staffError}
                  </p>
                )}
                {staffSuccess && (
                  <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                    {staffSuccess}
                  </p>
                )}
                <form onSubmit={handleCreateStaff} className="mt-3 space-y-3">
                  <div>
                    <label
                      htmlFor="staffName"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Full Name
                    </label>
                    <input
                      id="staffName"
                      type="text"
                      required
                      minLength={2}
                      value={staffName}
                      onChange={(e) => setStaffName(e.target.value)}
                      className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="staffPhone"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Mobile Number
                      </label>
                      <input
                        id="staffPhone"
                        type="tel"
                        required
                        value={staffPhone}
                        onChange={(e) => setStaffPhone(e.target.value)}
                        className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="staffRole"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Role
                      </label>
                      <select
                        id="staffRole"
                        value={staffRole}
                        onChange={(e) =>
                          setStaffRole(e.target.value as "staff" | "admin")
                        }
                        className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="staff">Staff</option>
                        <option value="admin">Admin</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="staffPassword"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Temporary Password
                    </label>
                    <input
                      id="staffPassword"
                      type="password"
                      required
                      minLength={6}
                      value={staffPassword}
                      onChange={(e) => setStaffPassword(e.target.value)}
                      className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={creatingStaff}
                    className="min-h-10 w-full rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
                  >
                    {creatingStaff ? "Adding..." : "Add Team Member"}
                  </button>
                </form>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-sm font-bold text-slate-900">
                User Password Help (Admin Reset)
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Assist residents or staff who forgot their password by generating a
                6-digit one-time reset code or setting a temporary password.
              </p>

              {resetError && (
                <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {resetError}
                </p>
              )}

              {resetResult && (
                <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                  <p className="font-semibold">{resetResult.message}</p>
                  {resetResult.reset_code && (
                    <p className="mt-1">
                      One-time reset code:{" "}
                      <span className="font-mono text-sm font-bold">
                        {resetResult.reset_code}
                      </span>{" "}
                      (valid 15 min)
                    </p>
                  )}
                </div>
              )}

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="resetUser"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Select Resident / Staff
                  </label>
                  <select
                    id="resetUser"
                    value={resetUserId}
                    onChange={(e) => setResetUserId(e.target.value)}
                    className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {orgUsers.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.name} ({member.phone_number} • {member.role})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="tempPassword"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Temporary Password (only for direct reset)
                  </label>
                  <input
                    id="tempPassword"
                    type="password"
                    minLength={6}
                    placeholder="At least 6 characters"
                    value={tempPassword}
                    onChange={(e) => setTempPassword(e.target.value)}
                    className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={resettingUser || !resetUserId}
                  onClick={() => void handleAdminPasswordReset("code")}
                  className="min-h-10 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
                >
                  {resettingUser ? "Processing..." : "Generate 6-Digit Reset Code"}
                </button>
                <button
                  type="button"
                  disabled={resettingUser || !resetUserId}
                  onClick={() => void handleAdminPasswordReset("direct")}
                  className="min-h-10 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 disabled:opacity-60"
                >
                  Set Temporary Password
                </button>
              </div>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
