"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { fetchOrganizations } from "@/lib/api";
import type { Organization } from "@/lib/types";

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();

  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [orgSlug, setOrgSlug] = useState("thiruchitrambalam");
  const [name, setName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchOrganizations()
      .then((orgs) => {
        setOrganizations(orgs);
        if (orgs.length > 0 && !orgs.some((o) => o.slug === orgSlug)) {
          setOrgSlug(orgs[0].slug);
        }
      })
      .catch(() => {
        // Default to thiruchitrambalam if list could not load
      });
  }, [orgSlug]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await register({
        name,
        phone_number: phoneNumber,
        password,
        organization_slug: orgSlug,
      });
      router.push("/complaints/new");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h1 className="text-xl font-bold text-slate-900">Resident Registration</h1>
        <p className="mt-1 text-sm text-slate-600">
          Create your GramaSevai account to raise and track local issues.
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {organizations.length > 0 && (
            <div>
              <label
                htmlFor="organization"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
              >
                Village / Panchayat
              </label>
              <select
                id="organization"
                value={orgSlug}
                onChange={(e) => setOrgSlug(e.target.value)}
                className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.slug}>
                    {org.name} ({org.district})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label
              htmlFor="name"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
            >
              Full Name
            </label>
            <input
              id="name"
              type="text"
              required
              minLength={2}
              placeholder="e.g. Aravind Kumar"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
            />
          </div>

          <div>
            <label
              htmlFor="phone"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
            >
              Mobile Number
            </label>
            <input
              id="phone"
              type="tel"
              inputMode="tel"
              required
              placeholder="10-digit mobile number"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
            >
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={6}
              placeholder="At least 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="min-h-11 w-full rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
          >
            {submitting ? "Creating account..." : "Create Account"}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-slate-600">
          Already registered?{" "}
          <Link href="/login" className="font-semibold text-teal-700 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </AppShell>
  );
}
