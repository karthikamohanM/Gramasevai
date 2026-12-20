export type UserRole = "resident" | "staff" | "admin";

export type ComplaintStatus =
  | "submitted"
  | "verified"
  | "assigned"
  | "in_progress"
  | "completed";

export type AttachmentStage = "reported" | "in_progress" | "completed";

export interface User {
  id: string;
  name: string;
  phone_number: string;
  role: UserRole;
  organization_id: string;
  is_active: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  district: string;
  state: string;
  is_active: boolean;
}

export interface Department {
  id: string;
  name: string;
  description: string | null;
  organization_id: string;
  is_active: boolean;
}

export interface Complaint {
  id: string;
  title: string;
  description: string;
  status: ComplaintStatus;
  location_details: string | null;
  user_id: string;
  submitter_name: string | null;
  department_id: string | null;
  department_name: string | null;
  organization_id: string;
  created_at: string;
  updated_at: string;
}

export interface ComplaintAssignment {
  id: string;
  assigned_to: string;
  assigned_to_name: string | null;
  assigned_by: string;
  assigned_by_name: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ComplaintAttachment {
  id: string;
  complaint_id: string;
  status_history_id: string | null;
  uploaded_by: string | null;
  uploaded_by_name: string | null;
  stage: AttachmentStage;
  url: string;
  original_filename: string | null;
  content_type: string;
  file_size: number;
  caption: string | null;
  created_at: string;
}

export interface ComplaintStatusHistory {
  id: string;
  status: ComplaintStatus;
  changed_by: string | null;
  changed_by_name: string | null;
  notes: string | null;
  created_at: string;
  attachments: ComplaintAttachment[];
}

export interface ComplaintDetail extends Complaint {
  assignments: ComplaintAssignment[];
  status_history: ComplaintStatusHistory[];
  attachments: ComplaintAttachment[];
}

export interface DepartmentComplaintCount {
  department_id: string | null;
  department_name: string;
  count: number;
}

export interface ComplaintSummary {
  total: number;
  unassigned: number;
  by_status: Record<ComplaintStatus, number>;
  by_department: DepartmentComplaintCount[];
}

export interface ForgotPasswordResponse {
  message: string;
  expires_in_minutes: number;
  dev_reset_code: string | null;
}

export interface AdminResetPasswordResponse {
  message: string;
  mode: "direct" | "code";
  reset_code: string | null;
  expires_at: string | null;
}
