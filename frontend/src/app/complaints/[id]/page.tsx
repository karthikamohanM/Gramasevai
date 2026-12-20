"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { StatusBadge, getStatusLabel } from "@/components/StatusBadge";
import {
  assignComplaint,
  fetchComplaintDetail,
  fetchDepartments,
  fetchStaffMembers,
  resolveUploadUrl,
  updateComplaintStatus,
  uploadComplaintAttachments,
} from "@/lib/api";
import type {
  AttachmentStage,
  ComplaintDetail,
  ComplaintStatus,
  Department,
  User,
} from "@/lib/types";

const NEXT_STATUS_OPTIONS: Record<ComplaintStatus, ComplaintStatus[]> = {
  submitted: ["verified", "assigned"],
  verified: ["assigned", "in_progress"],
  assigned: ["in_progress", "completed"],
  in_progress: ["completed"],
  completed: [],
};

const STAGE_LABEL: Record<AttachmentStage, { label: string; cls: string }> = {
  reported: {
    label: "Reported Issue",
    cls: "bg-amber-50 text-amber-800 ring-amber-200",
  },
  in_progress: {
    label: "Ongoing Work",
    cls: "bg-purple-50 text-purple-800 ring-purple-200",
  },
  completed: {
    label: "Completed Proof",
    cls: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  },
};

const MAX_FILES = 5;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

interface PreviewFile {
  file: File;
  previewUrl: string;
}

export default function ComplaintDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, token, isLoading } = useAuth();

  const [complaint, setComplaint] = useState<ComplaintDetail | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const requestKey = token && params.id ? `${token}:${params.id}` : null;
  const loading = Boolean(requestKey) && loadedKey !== requestKey;

  const [nextStatus, setNextStatus] = useState<ComplaintStatus | "">("");
  const [statusNotes, setStatusNotes] = useState("");
  const [statusPhotos, setStatusPhotos] = useState<PreviewFile[]>([]);
  const [updating, setUpdating] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const [workStage, setWorkStage] = useState<AttachmentStage>("in_progress");
  const [workCaption, setWorkCaption] = useState("");
  const [workPhotos, setWorkPhotos] = useState<PreviewFile[]>([]);
  const [uploadingWork, setUploadingWork] = useState(false);
  const [workError, setWorkError] = useState<string | null>(null);

  const [staffMembers, setStaffMembers] = useState<User[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [assigneeId, setAssigneeId] = useState<string>("");
  const [assignDepartmentId, setAssignDepartmentId] = useState<string>("");
  const [assignNotes, setAssignNotes] = useState("");
  const [assigning, setAssigning] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoading && !token) {
      router.replace("/login");
    }
  }, [isLoading, token, router]);

  useEffect(() => {
    if (!token || !params.id || !requestKey) return;
    let cancelled = false;
    fetchComplaintDetail(token, params.id)
      .then((detail) => {
        if (!cancelled) {
          setComplaint(detail);
          const options = NEXT_STATUS_OPTIONS[detail.status];
          setNextStatus(options[0] ?? "");
          setWorkStage(detail.status === "completed" ? "completed" : "in_progress");
          setAssignDepartmentId(detail.department_id ?? "");
          const activeAssignment = detail.assignments.find((a) => a.is_active);
          if (activeAssignment) {
            setAssigneeId(activeAssignment.assigned_to);
          }
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load complaint");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [token, params.id, requestKey]);

  useEffect(() => {
    if (!token || user?.role !== "admin") return;
    let cancelled = false;
    Promise.all([
      fetchStaffMembers(token),
      fetchDepartments("thiruchitrambalam"),
    ])
      .then(([members, depts]) => {
        if (!cancelled) {
          setStaffMembers(members);
          setDepartments(depts);
          setAssigneeId((prev) => prev || members[0]?.id || "");
        }
      })
      .catch(() => {
        // Assignment dropdown falls back gracefully if unavailable
      });
    return () => {
      cancelled = true;
    };
  }, [token, user?.role]);

  useEffect(() => {
    return () => {
      for (const item of statusPhotos) URL.revokeObjectURL(item.previewUrl);
    };
  }, [statusPhotos]);

  useEffect(() => {
    return () => {
      for (const item of workPhotos) URL.revokeObjectURL(item.previewUrl);
    };
  }, [workPhotos]);

  const appendValidImages = (
    e: ChangeEvent<HTMLInputElement>,
    current: PreviewFile[],
    setter: (items: PreviewFile[]) => void,
    setErr: (msg: string | null) => void
  ) => {
    const incoming = Array.from(e.target.files || []);
    e.target.value = "";
    if (incoming.length === 0) return;
    setErr(null);

    const next = [...current];
    for (const file of incoming) {
      if (next.length >= MAX_FILES) {
        setErr(`You can attach up to ${MAX_FILES} photos at once.`);
        break;
      }
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        setErr("Only JPEG, PNG, or WebP images are supported.");
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        setErr(`"${file.name}" exceeds the 5 MB limit.`);
        continue;
      }
      next.push({ file, previewUrl: URL.createObjectURL(file) });
    }
    setter(next);
  };

  const handleStatusUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !complaint || !nextStatus) return;
    setUpdateError(null);
    setUpdating(true);
    try {
      let updated = await updateComplaintStatus(token, complaint.id, {
        status: nextStatus,
        notes: statusNotes.trim() || null,
      });

      if (statusPhotos.length > 0) {
        const latestHistoryId =
          updated.status_history[updated.status_history.length - 1]?.id;
        const stage: AttachmentStage =
          nextStatus === "completed" ? "completed" : "in_progress";
        await uploadComplaintAttachments(
          token,
          complaint.id,
          statusPhotos.map((p) => p.file),
          {
            stage,
            status_history_id: latestHistoryId,
            caption: statusNotes.trim() || undefined,
          }
        );
        updated = await fetchComplaintDetail(token, complaint.id);
      }

      setComplaint(updated);
      setStatusNotes("");
      for (const item of statusPhotos) URL.revokeObjectURL(item.previewUrl);
      setStatusPhotos([]);
      const options = NEXT_STATUS_OPTIONS[updated.status];
      setNextStatus(options[0] ?? "");
      setWorkStage(updated.status === "completed" ? "completed" : "in_progress");
    } catch (err: unknown) {
      setUpdateError(
        err instanceof Error ? err.message : "Could not update status"
      );
    } finally {
      setUpdating(false);
    }
  };

  const handleWorkPhotoUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !complaint || workPhotos.length === 0) return;
    setWorkError(null);
    setUploadingWork(true);
    try {
      const latestHistoryId =
        complaint.status_history[complaint.status_history.length - 1]?.id;
      await uploadComplaintAttachments(
        token,
        complaint.id,
        workPhotos.map((p) => p.file),
        {
          stage: workStage,
          status_history_id: latestHistoryId,
          caption: workCaption.trim() || undefined,
        }
      );
      const refreshed = await fetchComplaintDetail(token, complaint.id);
      setComplaint(refreshed);
      setWorkCaption("");
      for (const item of workPhotos) URL.revokeObjectURL(item.previewUrl);
      setWorkPhotos([]);
    } catch (err: unknown) {
      setWorkError(
        err instanceof Error ? err.message : "Could not upload work photos"
      );
    } finally {
      setUploadingWork(false);
    }
  };

  const handleAssign = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !complaint || !assigneeId) return;
    setAssignError(null);
    setAssigning(true);
    try {
      const updated = await assignComplaint(token, complaint.id, {
        assigned_to: assigneeId,
        department_id: assignDepartmentId || null,
        notes: assignNotes.trim() || null,
      });
      setComplaint(updated);
      setAssignNotes("");
      const options = NEXT_STATUS_OPTIONS[updated.status];
      setNextStatus(options[0] ?? "");
    } catch (err: unknown) {
      setAssignError(
        err instanceof Error ? err.message : "Could not assign complaint"
      );
    } finally {
      setAssigning(false);
    }
  };

  const canAssign =
    user?.role === "admin" &&
    complaint &&
    complaint.status !== "completed" &&
    staffMembers.length > 0;

  const isStaffOrAdmin = user?.role === "staff" || user?.role === "admin";
  const canUpdateStatus =
    isStaffOrAdmin &&
    complaint &&
    NEXT_STATUS_OPTIONS[complaint.status].length > 0;

  return (
    <AppShell>
      <div className="space-y-5">
        <Link
          href="/complaints"
          className="inline-flex items-center text-xs font-semibold text-teal-700 hover:underline"
        >
          ← Back to complaints
        </Link>

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading complaint details...
          </div>
        ) : error || !complaint ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">
            {error || "Complaint not found"}
          </div>
        ) : (
          <>
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">
                    {complaint.department_name || "General Department"}
                  </p>
                  <h1 className="mt-1 text-lg font-bold text-slate-900">
                    {complaint.title}
                  </h1>
                </div>
                <StatusBadge status={complaint.status} />
              </div>

              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                {complaint.description}
              </p>

              <dl className="mt-4 grid gap-2 border-t border-slate-100 pt-4 text-xs text-slate-600 sm:grid-cols-2">
                <div>
                  <dt className="font-semibold text-slate-500">Location</dt>
                  <dd className="mt-0.5 text-slate-900">
                    {complaint.location_details || "Not specified"}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">Submitted By</dt>
                  <dd className="mt-0.5 text-slate-900">
                    {complaint.submitter_name || "Resident"}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">Submitted On</dt>
                  <dd className="mt-0.5 text-slate-900">
                    {new Date(complaint.created_at).toLocaleString()}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">Assigned Staff</dt>
                  <dd className="mt-0.5 text-slate-900">
                    {complaint.assignments.find((a) => a.is_active)
                      ?.assigned_to_name || "Unassigned"}
                  </dd>
                </div>
              </dl>
            </section>

            {complaint.attachments.length > 0 && (
              <section className="rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="text-sm font-bold text-slate-900">
                  Photo Evidence ({complaint.attachments.length})
                </h2>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {complaint.attachments.map((att) => {
                    const meta = STAGE_LABEL[att.stage];
                    const fullUrl = resolveUploadUrl(att.url);
                    return (
                      <a
                        key={att.id}
                        href={fullUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group overflow-hidden rounded-xl border border-slate-200 bg-slate-50 transition hover:border-teal-400"
                      >
                        <img
                          src={fullUrl}
                          alt={att.caption || att.original_filename || "Complaint photo"}
                          className="h-32 w-full object-cover transition group-hover:scale-[1.02]"
                        />
                        <div className="space-y-1 p-2.5">
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${meta.cls}`}
                          >
                            {meta.label}
                          </span>
                          {att.caption && (
                            <p className="line-clamp-2 text-xs text-slate-700">
                              {att.caption}
                            </p>
                          )}
                          <p className="text-[10px] text-slate-500">
                            {att.uploaded_by_name || "User"} •{" "}
                            {new Date(att.created_at).toLocaleDateString()}
                          </p>
                        </div>
                      </a>
                    );
                  })}
                </div>
              </section>
            )}

            {canAssign && (
              <section className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-5">
                <h2 className="text-sm font-bold text-slate-900">
                  Assign to Field Staff
                </h2>
                {assignError && (
                  <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    {assignError}
                  </p>
                )}
                <form onSubmit={handleAssign} className="mt-3 space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="assignee"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Staff Member
                      </label>
                      <select
                        id="assignee"
                        value={assigneeId}
                        onChange={(e) => setAssigneeId(e.target.value)}
                        className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      >
                        {staffMembers.map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.name} ({member.role})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="assignDept"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Department
                      </label>
                      <select
                        id="assignDept"
                        value={assignDepartmentId}
                        onChange={(e) => setAssignDepartmentId(e.target.value)}
                        className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      >
                        <option value="">Keep current</option>
                        {departments.map((dept) => (
                          <option key={dept.id} value={dept.id}>
                            {dept.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="assignNotes"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Instructions for Staff (optional)
                    </label>
                    <input
                      id="assignNotes"
                      type="text"
                      placeholder="e.g. Inspect Ward 3 valve before 5 PM"
                      value={assignNotes}
                      onChange={(e) => setAssignNotes(e.target.value)}
                      className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={assigning}
                    className="min-h-10 rounded-xl bg-indigo-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-800 disabled:opacity-60"
                  >
                    {assigning ? "Assigning..." : "Assign Complaint"}
                  </button>
                </form>
              </section>
            )}

            {canUpdateStatus && (
              <section className="rounded-2xl border border-teal-200 bg-teal-50/50 p-5">
                <h2 className="text-sm font-bold text-slate-900">
                  Update Complaint Progress
                </h2>
                {updateError && (
                  <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    {updateError}
                  </p>
                )}
                <form onSubmit={handleStatusUpdate} className="mt-3 space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="nextStatus"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Next Status
                      </label>
                      <select
                        id="nextStatus"
                        value={nextStatus}
                        onChange={(e) =>
                          setNextStatus(e.target.value as ComplaintStatus)
                        }
                        className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      >
                        {NEXT_STATUS_OPTIONS[complaint.status].map((s) => (
                          <option key={s} value={s}>
                            {getStatusLabel(s)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="statusNotes"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Progress Note (optional)
                      </label>
                      <input
                        id="statusNotes"
                        type="text"
                        placeholder="e.g. Repair work completed"
                        value={statusNotes}
                        onChange={(e) => setStatusNotes(e.target.value)}
                        className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="statusPhotos"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Attach Work / Completion Photos (optional)
                    </label>
                    <input
                      id="statusPhotos"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      onChange={(e) =>
                        appendValidImages(e, statusPhotos, setStatusPhotos, setUpdateError)
                      }
                      className="mt-1 block w-full cursor-pointer rounded-xl border border-dashed border-teal-300 bg-white px-3 py-2 text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-teal-700 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-white"
                    />
                    {statusPhotos.length > 0 && (
                      <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                        {statusPhotos.map((item, idx) => (
                          <div
                            key={item.previewUrl}
                            className="relative overflow-hidden rounded-lg border border-slate-200"
                          >
                            <img
                              src={item.previewUrl}
                              alt={item.file.name}
                              className="h-16 w-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                URL.revokeObjectURL(item.previewUrl);
                                setStatusPhotos((prev) =>
                                  prev.filter((_, i) => i !== idx)
                                );
                              }}
                              className="absolute right-1 top-1 rounded-full bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-bold text-white"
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
                    disabled={updating}
                    className="min-h-10 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
                  >
                    {updating ? "Saving..." : "Save Status Update"}
                  </button>
                </form>
              </section>
            )}

            {isStaffOrAdmin && (
              <section className="rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="text-sm font-bold text-slate-900">
                  Upload Ongoing Work or Completion Photo
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Add additional field photos anytime without changing the current
                  status.
                </p>
                {workError && (
                  <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    {workError}
                  </p>
                )}
                <form onSubmit={handleWorkPhotoUpload} className="mt-3 space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="workStage"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Photo Stage
                      </label>
                      <select
                        id="workStage"
                        value={workStage}
                        onChange={(e) =>
                          setWorkStage(e.target.value as AttachmentStage)
                        }
                        className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      >
                        <option value="in_progress">Ongoing Work</option>
                        <option value="completed">After Completion</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="workCaption"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Caption (optional)
                      </label>
                      <input
                        id="workCaption"
                        type="text"
                        placeholder="e.g. New pipe fitting installed"
                        value={workCaption}
                        onChange={(e) => setWorkCaption(e.target.value)}
                        className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      />
                    </div>
                  </div>

                  <input
                    id="workPhotos"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    onChange={(e) =>
                      appendValidImages(e, workPhotos, setWorkPhotos, setWorkError)
                    }
                    className="block w-full cursor-pointer rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-white"
                  />

                  {workPhotos.length > 0 && (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                      {workPhotos.map((item, idx) => (
                        <div
                          key={item.previewUrl}
                          className="relative overflow-hidden rounded-lg border border-slate-200"
                        >
                          <img
                            src={item.previewUrl}
                            alt={item.file.name}
                            className="h-16 w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              URL.revokeObjectURL(item.previewUrl);
                              setWorkPhotos((prev) =>
                                prev.filter((_, i) => i !== idx)
                              );
                            }}
                            className="absolute right-1 top-1 rounded-full bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-bold text-white"
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={uploadingWork || workPhotos.length === 0}
                    className="min-h-10 rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-900 disabled:opacity-50"
                  >
                    {uploadingWork ? "Uploading..." : "Upload Work Photos"}
                  </button>
                </form>
              </section>
            )}

            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-sm font-bold text-slate-900">
                Status History Timeline
              </h2>
              <ol className="mt-4 space-y-4 border-l-2 border-slate-200 pl-4">
                {complaint.status_history.map((entry) => (
                  <li key={entry.id} className="relative">
                    <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-teal-700 ring-4 ring-white" />
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={entry.status} />
                      <span className="text-xs text-slate-500">
                        {new Date(entry.created_at).toLocaleString()}
                      </span>
                    </div>
                    {entry.notes && (
                      <p className="mt-1 text-sm text-slate-700">{entry.notes}</p>
                    )}
                    {entry.changed_by_name && (
                      <p className="mt-0.5 text-xs text-slate-500">
                        Updated by {entry.changed_by_name}
                      </p>
                    )}
                    {entry.attachments.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {entry.attachments.map((att) => {
                          const fullUrl = resolveUploadUrl(att.url);
                          return (
                            <a
                              key={att.id}
                              href={fullUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="overflow-hidden rounded-lg border border-slate-200"
                            >
                              <img
                                src={fullUrl}
                                alt={att.caption || "Status update photo"}
                                className="h-16 w-20 object-cover"
                              />
                            </a>
                          );
                        })}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
