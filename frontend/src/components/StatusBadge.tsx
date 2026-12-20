import type { ComplaintStatus } from "@/lib/types";

const STATUS_META: Record<
  ComplaintStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  submitted: {
    label: "Submitted",
    badgeClass: "bg-amber-50 text-amber-800 ring-amber-200",
    dotClass: "bg-amber-500",
  },
  verified: {
    label: "Verified",
    badgeClass: "bg-sky-50 text-sky-800 ring-sky-200",
    dotClass: "bg-sky-500",
  },
  assigned: {
    label: "Assigned",
    badgeClass: "bg-indigo-50 text-indigo-800 ring-indigo-200",
    dotClass: "bg-indigo-500",
  },
  in_progress: {
    label: "In Progress",
    badgeClass: "bg-purple-50 text-purple-800 ring-purple-200",
    dotClass: "bg-purple-500",
  },
  completed: {
    label: "Completed",
    badgeClass: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    dotClass: "bg-emerald-600",
  },
};

export function getStatusLabel(status: ComplaintStatus): string {
  return STATUS_META[status].label;
}

export function StatusBadge({ status }: { status: ComplaintStatus }) {
  const meta = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${meta.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {meta.label}
    </span>
  );
}
