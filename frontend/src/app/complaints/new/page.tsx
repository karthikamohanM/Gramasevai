"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import {
  createComplaint,
  fetchDepartments,
  uploadComplaintAttachments,
} from "@/lib/api";
import type { Department } from "@/lib/types";

const MAX_FILES = 5;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

interface PreviewFile {
  file: File;
  previewUrl: string;
}

export default function NewComplaintPage() {
  const router = useRouter();
  const { token, isLoading } = useAuth();

  const [departments, setDepartments] = useState<Department[]>([]);
  const [departmentId, setDepartmentId] = useState<string>("");
  const [title, setTitle] = useState("");
  const [locationDetails, setLocationDetails] = useState("");
  const [description, setDescription] = useState("");
  const [selectedPhotos, setSelectedPhotos] = useState<PreviewFile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isLoading && !token) {
      router.replace("/login");
    }
  }, [isLoading, token, router]);

  useEffect(() => {
    fetchDepartments("thiruchitrambalam")
      .then((list) => {
        setDepartments(list);
        if (list.length > 0) {
          setDepartmentId(list[0].id);
        }
      })
      .catch(() => {
        // Optional department selection still works if empty
      });
  }, []);

  useEffect(() => {
    return () => {
      for (const item of selectedPhotos) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, [selectedPhotos]);

  const selectedDept = departments.find((d) => d.id === departmentId);

  const handlePhotoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const incoming = Array.from(e.target.files || []);
    e.target.value = "";
    if (incoming.length === 0) return;

    setError(null);
    const nextPhotos: PreviewFile[] = [...selectedPhotos];
    for (const file of incoming) {
      if (nextPhotos.length >= MAX_FILES) {
        setError(`You can attach up to ${MAX_FILES} photos.`);
        break;
      }
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        setError("Only JPEG, PNG, or WebP images are supported.");
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        setError(`"${file.name}" exceeds the 5 MB limit.`);
        continue;
      }
      nextPhotos.push({
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }
    setSelectedPhotos(nextPhotos);
  };

  const removePhoto = (index: number) => {
    setSelectedPhotos((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, idx) => idx !== index);
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setError(null);
    setSubmitting(true);
    try {
      const created = await createComplaint(token, {
        title,
        description,
        department_id: departmentId || null,
        location_details: locationDetails || null,
      });

      if (selectedPhotos.length > 0) {
        await uploadComplaintAttachments(
          token,
          created.id,
          selectedPhotos.map((p) => p.file),
          { stage: "reported" }
        );
      }

      router.push(`/complaints/${created.id}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not submit complaint");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-xl space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold text-slate-900">Report a Village Issue</h1>
          <Link
            href="/complaints"
            className="text-xs font-semibold text-teal-700 hover:underline"
          >
            Back to list
          </Link>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
          {error && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="department"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
              >
                Department / Service Area
              </label>
              <select
                id="department"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
              >
                <option value="">General / Not sure</option>
                {departments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </select>
              {selectedDept?.description && (
                <p className="mt-1 text-xs text-slate-500">
                  {selectedDept.description}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="title"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
              >
                Issue Summary
              </label>
              <input
                id="title"
                type="text"
                required
                minLength={3}
                maxLength={255}
                placeholder="e.g. Streetlight not working near Main Bus Stop"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
              />
            </div>

            <div>
              <label
                htmlFor="location"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
              >
                Ward / Street / Landmark
              </label>
              <input
                id="location"
                type="text"
                maxLength={255}
                placeholder="e.g. Ward 4, North Street, near Primary School"
                value={locationDetails}
                onChange={(e) => setLocationDetails(e.target.value)}
                className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
              />
            </div>

            <div>
              <label
                htmlFor="description"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
              >
                Details
              </label>
              <textarea
                id="description"
                required
                minLength={5}
                rows={4}
                placeholder="Describe the problem clearly so panchayat staff can locate and fix it quickly."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
              />
            </div>

            <div>
              <label
                htmlFor="photos"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
              >
                Attach Photos (Optional, up to {MAX_FILES})
              </label>
              <input
                id="photos"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={handlePhotoChange}
                className="mt-1.5 block w-full cursor-pointer rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-3 text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-teal-700 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-teal-800"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Take a picture or select JPEG/PNG/WebP images (max 5 MB each).
              </p>

              {selectedPhotos.length > 0 && (
                <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-5">
                  {selectedPhotos.map((item, index) => (
                    <div
                      key={item.previewUrl}
                      className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
                    >
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="h-20 w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => removePhoto(index)}
                        className="absolute right-1 top-1 rounded-full bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-slate-900"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="min-h-11 w-full rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
            >
              {submitting ? "Submitting..." : "Submit Complaint"}
            </button>
          </form>
        </div>
      </div>
    </AppShell>
  );
}
