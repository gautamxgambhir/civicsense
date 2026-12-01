// Row and read-model types mirroring supabase/migrations. Keep in sync with the SQL.

export type UserRole = 'citizen' | 'authority' | 'moderator' | 'admin';

export type ReportStatus =
  | 'draft' | 'submitted' | 'acknowledged' | 'in_review' | 'assigned' | 'in_progress'
  | 'needs_info' | 'resolved' | 'verified' | 'rejected' | 'duplicate' | 'closed';

export type Severity = 'low' | 'medium' | 'high' | 'critical';
export type Urgency = 'routine' | 'soon' | 'urgent' | 'emergency';
export type ModerationState = 'visible' | 'pending_review' | 'hidden' | 'removed';
export type FieldSource = 'user' | 'ai_accepted' | 'ai_edited' | 'system';

export type AuthorityLevel =
  | 'national' | 'state_department' | 'state_utility' | 'municipal_corporation'
  | 'municipal_council' | 'development_authority' | 'traffic_police' | 'other';

export type SubmissionMethod = 'api' | 'open311' | 'web_portal' | 'mobile_app' | 'email' | 'phone' | 'in_person';

export type SubmissionState =
  | 'not_routable' | 'awaiting_user_submission' | 'redirected' | 'pending' | 'submitted_api'
  | 'reference_received' | 'confirmed' | 'status_synced' | 'manual_verification_required' | 'failed';

export type FlagReason = 'duplicate' | 'spam' | 'abusive' | 'irrelevant' | 'misleading' | 'privacy' | 'other';

export interface Category {
  slug: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  department_type: string;
  default_severity: Severity;
  sla_days: number;
  keywords: string[];
  sort_order: number;
  is_active: boolean;
}

export interface Subcategory {
  slug: string;
  category_slug: string;
  name: string;
  sort_order: number;
}

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  home_city: string | null;
  home_state: string | null;
  role: UserRole;
  authority_id: string | null;
  is_suspended: boolean;
  created_at: string;
}

export interface Authority {
  id: string;
  slug: string;
  name: string;
  short_name: string;
  level: AuthorityLevel;
  state: string | null;
  district: string | null;
  cities: string[];
  jurisdiction_note: string;
  website_url: string | null;
  helpline: string | null;
  email: string | null;
  is_fallback: boolean;
  is_active: boolean;
  contact_verified_at: string | null;
}

export interface AuthorityDepartment {
  id: string;
  authority_id: string;
  name: string;
  department_type: string;
  handles_categories: string[];
  email: string | null;
  helpline: string | null;
  is_active: boolean;
}

export interface AuthorityIntegration {
  id: string;
  authority_id: string;
  adapter_key: string;
  method: SubmissionMethod;
  label: string;
  official_url: string | null;
  api_endpoint: string | null;
  requires_auth: boolean;
  auth_type: string | null;
  required_fields: string[];
  status_mapping: Record<string, ReportStatus>;
  supports_status_sync: boolean;
  config: Record<string, unknown>;
  /** Server-only (not readable by clients): name of the env var holding the credential */
  credential_env?: string | null;
  is_enabled: boolean;
  priority: number;
  notes: string;
}

/** Columns readable by clients (reporter_id is deliberately excluded). */
export const REPORT_COLUMNS = [
  'id', 'public_code', 'is_anonymous', 'reporter_public_id', 'title', 'description', 'category_slug',
  'subcategory_slug', 'severity', 'urgency', 'category_source', 'severity_source', 'title_source', 'status',
  'status_changed_at', 'latitude', 'longitude', 'location_source', 'address', 'landmark', 'locality', 'ward',
  'city', 'district', 'state', 'pincode', 'authority_id', 'authority_department_id', 'routing_confidence',
  'routing_explanation', 'assigned_to', 'ai_summary', 'ai_structured', 'duplicate_of', 'moderation_state',
  'moderation_reason', 'support_count', 'comment_count', 'follower_count', 'image_count',
  'verify_confirm_count', 'verify_dispute_count', 'acknowledged_at', 'in_progress_at', 'resolved_at',
  'verified_at', 'closed_at', 'sla_due_at', 'created_at', 'updated_at',
].join(',');

export interface AIStructured {
  what_happened?: string;
  where?: string;
  affected_infrastructure?: string;
  public_impact?: string;
  hazards?: string[];
  image_observations?: string[];
}

export interface Report {
  id: string;
  public_code: string;
  is_anonymous: boolean;
  reporter_public_id: string | null;
  title: string;
  description: string;
  category_slug: string;
  subcategory_slug: string | null;
  severity: Severity;
  urgency: Urgency;
  category_source: FieldSource;
  severity_source: FieldSource;
  title_source: FieldSource;
  status: ReportStatus;
  status_changed_at: string;
  latitude: number;
  longitude: number;
  location_source: string;
  address: string;
  landmark: string;
  locality: string | null;
  ward: string | null;
  city: string | null;
  district: string | null;
  state: string | null;
  pincode: string | null;
  authority_id: string | null;
  authority_department_id: string | null;
  routing_confidence: number | null;
  routing_explanation: string | null;
  assigned_to: string | null;
  ai_summary: string | null;
  ai_structured: AIStructured | null;
  duplicate_of: string | null;
  moderation_state: ModerationState;
  moderation_reason: string | null;
  support_count: number;
  comment_count: number;
  follower_count: number;
  image_count: number;
  verify_confirm_count: number;
  verify_dispute_count: number;
  acknowledged_at: string | null;
  in_progress_at: string | null;
  resolved_at: string | null;
  verified_at: string | null;
  closed_at: string | null;
  sla_due_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface FeedItem {
  id: string;
  public_code: string;
  title: string;
  description: string;
  category_slug: string;
  severity: Severity;
  urgency: Urgency;
  status: ReportStatus;
  latitude: number;
  longitude: number;
  address: string;
  landmark: string;
  locality: string | null;
  city: string | null;
  state: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  support_count: number;
  comment_count: number;
  follower_count: number;
  image_count: number;
  is_anonymous: boolean;
  reporter_public_id: string | null;
  reporter_name: string | null;
  reporter_username: string | null;
  reporter_avatar: string | null;
  authority_name: string | null;
  authority_short_name: string | null;
  submission_state: SubmissionState | null;
  distance_km: number | null;
  cover_path: string | null;
  cover_blur: string | null;
  has_supported: boolean;
  has_saved: boolean;
  is_following: boolean;
  trend_score: number | null;
}

export interface ReportImage {
  id: string;
  report_id: string;
  kind: 'evidence' | 'resolution';
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  blur_data_url: string | null;
  position: number;
  created_at: string;
}

export interface StatusHistoryEntry {
  id: string;
  report_id: string;
  from_status: ReportStatus | null;
  to_status: ReportStatus;
  /** Actor id; NULL when the actor is the reporter of an anonymous report. */
  changed_by_public: string | null;
  actor_role: string;
  source: string;
  note: string | null;
  created_at: string;
}

export interface ReportUpdate {
  id: string;
  report_id: string;
  /** Author id; NULL when the author is the reporter of an anonymous report. */
  author_public_id: string | null;
  kind: 'note' | 'info_request' | 'info_response' | 'assignment' | 'resolution';
  body: string;
  is_public: boolean;
  created_at: string;
}

export interface AuthoritySubmission {
  id: string;
  report_id: string;
  authority_id: string | null;
  integration_id: string | null;
  method: SubmissionMethod | null;
  state: SubmissionState;
  complaint_text: string | null;
  official_url: string | null;
  external_reference: string | null;
  external_url: string | null;
  external_status: string | null;
  error: string | null;
  attempted_at: string | null;
  submitted_at: string | null;
  confirmed_at: string | null;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DuplicateLink {
  id: string;
  report_id: string;
  candidate_id: string;
  similarity: number;
  distance_m: number | null;
  method: 'geo_text' | 'ai_rerank';
  rationale: string | null;
  decision: 'pending' | 'confirmed' | 'rejected';
}

export interface Comment {
  id: string;
  report_id: string;
  author_id: string;
  parent_id: string | null;
  body: string;
  is_official: boolean;
  moderation_state: ModerationState;
  edited_at: string | null;
  created_at: string;
  author?: Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_url' | 'role'> | null;
}

export interface Notification {
  id: string;
  user_id: string;
  type: string;
  report_id: string | null;
  actor_id: string | null;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

export interface DuplicateCandidate {
  id: string;
  public_code: string;
  title: string;
  category_slug: string;
  status: ReportStatus;
  distance_m: number;
  text_similarity: number;
  created_at: string;
  support_count: number;
  score?: number;
  ai_same_issue?: boolean | null;
  ai_rationale?: string | null;
}
