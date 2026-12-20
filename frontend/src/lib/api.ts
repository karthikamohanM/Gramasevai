import type {
  AdminResetPasswordResponse,
  AttachmentStage,
  Complaint,
  ComplaintAttachment,
  ComplaintDetail,
  ComplaintStatus,
  ComplaintSummary,
  Department,
  ForgotPasswordResponse,
  Organization,
  TokenResponse,
  User,
  UserRole,
} from "./types";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") ||
  "http://localhost:8000/api/v1";

const API_ORIGIN = API_BASE_URL.replace(/\/api\/v1$/, "");

export function resolveUploadUrl(path: string): string {
  if (path.startsWith("http://") || path.startsWith("https://")) {
    return path;
  }
  return `${API_ORIGIN}${path.startsWith("/") ? "" : "/"}${path}`;
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const mergedHeaders = new Headers(headers);
  if (
    !mergedHeaders.has("Content-Type") &&
    rest.body &&
    !(rest.body instanceof FormData)
  ) {
    mergedHeaders.set("Content-Type", "application/json");
  }
  if (token) {
    mergedHeaders.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: mergedHeaders,
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const payload = (await response.json()) as {
        detail?: string | Array<{ msg?: string }>;
      };
      if (typeof payload.detail === "string") {
        message = payload.detail;
      } else if (Array.isArray(payload.detail) && payload.detail[0]?.msg) {
        message = payload.detail[0].msg;
      }
    } catch {
      // Fallback to status message if response body is not JSON
    }
    throw new ApiError(message, response.status);
  }

  return (await response.json()) as T;
}

export function registerResident(payload: {
  name: string;
  phone_number: string;
  password: string;
  organization_slug?: string;
}): Promise<TokenResponse> {
  return apiFetch<TokenResponse>("/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function loginUser(payload: {
  phone_number: string;
  password: string;
}): Promise<TokenResponse> {
  return apiFetch<TokenResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchCurrentUser(token: string): Promise<User> {
  return apiFetch<User>("/auth/me", { token });
}

export function fetchOrganizations(): Promise<Organization[]> {
  return apiFetch<Organization[]>("/organizations");
}

export function fetchDepartments(slug = "thiruchitrambalam"): Promise<Department[]> {
  return apiFetch<Department[]>(`/organizations/${encodeURIComponent(slug)}/departments`);
}

export function fetchComplaints(
  token: string,
  params?: { status?: ComplaintStatus; department_id?: string }
): Promise<Complaint[]> {
  const search = new URLSearchParams();
  if (params?.status) search.set("status", params.status);
  if (params?.department_id) search.set("department_id", params.department_id);
  const query = search.toString();
  return apiFetch<Complaint[]>(`/complaints${query ? `?${query}` : ""}`, { token });
}

export function fetchComplaintDetail(
  token: string,
  complaintId: string
): Promise<ComplaintDetail> {
  return apiFetch<ComplaintDetail>(`/complaints/${encodeURIComponent(complaintId)}`, {
    token,
  });
}

export function createComplaint(
  token: string,
  payload: {
    title: string;
    description: string;
    department_id?: string | null;
    location_details?: string | null;
  }
): Promise<ComplaintDetail> {
  return apiFetch<ComplaintDetail>("/complaints", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function updateComplaintStatus(
  token: string,
  complaintId: string,
  payload: {
    status: ComplaintStatus;
    notes?: string | null;
    department_id?: string | null;
  }
): Promise<ComplaintDetail> {
  return apiFetch<ComplaintDetail>(
    `/complaints/${encodeURIComponent(complaintId)}/status`,
    {
      method: "PATCH",
      token,
      body: JSON.stringify(payload),
    }
  );
}

export function assignComplaint(
  token: string,
  complaintId: string,
  payload: {
    assigned_to: string;
    department_id?: string | null;
    notes?: string | null;
  }
): Promise<ComplaintDetail> {
  return apiFetch<ComplaintDetail>(
    `/complaints/${encodeURIComponent(complaintId)}/assign`,
    {
      method: "POST",
      token,
      body: JSON.stringify(payload),
    }
  );
}

export function fetchComplaintSummary(token: string): Promise<ComplaintSummary> {
  return apiFetch<ComplaintSummary>("/complaints/summary", { token });
}

export function fetchStaffMembers(token: string): Promise<User[]> {
  return apiFetch<User[]>("/users/staff", { token });
}

export function createStaffUser(
  token: string,
  payload: {
    name: string;
    phone_number: string;
    password: string;
    role: Extract<UserRole, "staff" | "admin">;
  }
): Promise<User> {
  return apiFetch<User>("/users", {
    method: "POST",
    token,
    body: JSON.stringify(payload),
  });
}

export function requestPasswordReset(
  phoneNumber: string
): Promise<ForgotPasswordResponse> {
  return apiFetch<ForgotPasswordResponse>("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ phone_number: phoneNumber }),
  });
}

export function confirmPasswordReset(payload: {
  phone_number: string;
  reset_code: string;
  new_password: string;
}): Promise<{ message: string }> {
  return apiFetch<{ message: string }>("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchOrganizationUsers(
  token: string,
  search?: string
): Promise<User[]> {
  const query = search?.trim()
    ? `?search=${encodeURIComponent(search.trim())}`
    : "";
  return apiFetch<User[]>(`/users${query}`, { token });
}

export function adminResetUserPassword(
  token: string,
  userId: string,
  newPassword?: string
): Promise<AdminResetPasswordResponse> {
  return apiFetch<AdminResetPasswordResponse>(
    `/users/${encodeURIComponent(userId)}/reset-password`,
    {
      method: "POST",
      token,
      body: JSON.stringify(
        newPassword ? { new_password: newPassword } : {}
      ),
    }
  );
}

export function uploadComplaintAttachments(
  token: string,
  complaintId: string,
  files: File[],
  options?: {
    stage?: AttachmentStage;
    status_history_id?: string;
    caption?: string;
  }
): Promise<ComplaintAttachment[]> {
  const formData = new FormData();
  for (const file of files) {
    formData.append("files", file);
  }
  if (options?.stage) {
    formData.append("stage", options.stage);
  }
  if (options?.status_history_id) {
    formData.append("status_history_id", options.status_history_id);
  }
  if (options?.caption?.trim()) {
    formData.append("caption", options.caption.trim());
  }

  return apiFetch<ComplaintAttachment[]>(
    `/complaints/${encodeURIComponent(complaintId)}/attachments`,
    {
      method: "POST",
      token,
      body: formData,
    }
  );
}
