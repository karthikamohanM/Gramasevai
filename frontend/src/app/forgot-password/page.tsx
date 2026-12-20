"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { confirmPasswordReset, requestPasswordReset } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<"request" | "reset" | "done">("request");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [devCodeHint, setDevCodeHint] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleRequestCode = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const response = await requestPasswordReset(phoneNumber);
      setInfoMessage(
        `${response.message} Valid for ${response.expires_in_minutes} minutes.`
      );
      setDevCodeHint(response.dev_reset_code);
      if (response.dev_reset_code) {
        setResetCode(response.dev_reset_code);
      }
      setStep("reset");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not request reset code");
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReset = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const response = await confirmPasswordReset({
        phone_number: phoneNumber,
        reset_code: resetCode,
        new_password: newPassword,
      });
      setInfoMessage(response.message);
      setStep("done");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not reset password");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-md space-y-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h1 className="text-xl font-bold text-slate-900">Reset Password</h1>
          <p className="mt-1 text-sm text-slate-600">
            Request a 6-digit reset code or enter a code provided by the
            Thiruchitrambalam Panchayat Office.
          </p>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          {infoMessage && step !== "done" && (
            <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900">
              {infoMessage}
            </div>
          )}

          {devCodeHint && step === "reset" && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              <p className="font-semibold">Local Dev Preview (SMS Gateway Pending)</p>
              <p className="mt-0.5">
                Your 6-digit reset code is{" "}
                <span className="font-mono text-sm font-bold">{devCodeHint}</span>
              </p>
            </div>
          )}

          {step === "request" && (
            <form onSubmit={handleRequestCode} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="phone"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
                >
                  Registered Mobile Number
                </label>
                <input
                  id="phone"
                  type="tel"
                  inputMode="tel"
                  required
                  placeholder="e.g. 9876543210"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="min-h-11 w-full rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
              >
                {submitting ? "Generating code..." : "Get Reset Code"}
              </button>

              <button
                type="button"
                onClick={() => setStep("reset")}
                className="w-full text-center text-xs font-semibold text-teal-700 hover:underline"
              >
                Already have a code from Panchayat Office?
              </button>
            </form>
          )}

          {step === "reset" && (
            <form onSubmit={handleConfirmReset} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="resetPhone"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
                >
                  Mobile Number
                </label>
                <input
                  id="resetPhone"
                  type="tel"
                  inputMode="tel"
                  required
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="resetCode"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
                >
                  6-Digit Reset Code
                </label>
                <input
                  id="resetCode"
                  type="text"
                  inputMode="numeric"
                  required
                  minLength={6}
                  maxLength={6}
                  placeholder="6-digit code"
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm tracking-widest text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="newPassword"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
                >
                  New Password
                </label>
                <input
                  id="newPassword"
                  type="password"
                  required
                  minLength={6}
                  placeholder="At least 6 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="min-h-11 w-full rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
              >
                {submitting ? "Updating password..." : "Reset Password"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep("request");
                }}
                className="w-full text-center text-xs font-semibold text-slate-600 hover:underline"
              >
                Request a new code
              </button>
            </form>
          )}

          {step === "done" && (
            <div className="mt-5 space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                {infoMessage || "Your password has been updated."}
              </div>
              <Link
                href="/login"
                className="flex min-h-11 w-full items-center justify-center rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800"
              >
                Sign in with New Password
              </Link>
            </div>
          )}

          <p className="mt-5 text-center text-sm text-slate-600">
            Remembered your password?{" "}
            <Link href="/login" className="font-semibold text-teal-700 hover:underline">
              Back to Sign in
            </Link>
          </p>
        </div>
      </div>
    </AppShell>
  );
}
