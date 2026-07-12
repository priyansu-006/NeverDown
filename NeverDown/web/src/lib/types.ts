export type IncidentSeverity = "critical" | "high" | "medium" | "low";

export type IncidentSource = "ci" | "logs" | "monitoring" | "webhook" | "manual";

export type IncidentStatus =
  | "pending"
  | "monitoring"
  | "processing"
  | "sanitizing"
  | "detecting"
  | "analyzing"
  | "reasoning"
  | "verifying"
  | "creating_pr"
  | "pr_created"
  | "awaiting_review"
  | "refining"
  | "resolved"
  | "completed"
  | "failed"
  | "retrying";

export interface RepositoryInfo {
  url: string;
  branch: string;
  commit?: string | null;
}

export interface IncidentMetadata {
  repository: RepositoryInfo;
  triggered_by?: string | null;
  workflow_name?: string | null;
  job_url?: string | null;
  alert_id?: string | null;
  github_run_id?: string | null;
  github_event_type?: string | null;
  tags: string[];
}

export interface TimelineEvent {
  state: string;
  timestamp: string;
  details?: Record<string, unknown> | null;
}

export interface IncidentSummary {
  id: string;
  title: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  current_state?: string | null;
  error_message?: string | null;
  pr_url?: string | null;
  metadata: IncidentMetadata;
  created_at: string;
  updated_at: string;
}

export interface IncidentResponse extends IncidentSummary {
  description?: string | null;
  source: IncidentSource;
  timeline: TimelineEvent[];
  feedback_text?: string | null;
  feedback_iteration: number;
  pr_branch_name?: string | null;
}

export interface DetectiveOutput {
  failure_category?: string;
  suspected_files?: Array<{ path: string; confidence: number; snippet?: string }>;
  errors?: Array<{ error_type?: string; message?: string }>;
  evidence?: string[];
}

export interface ReasonerOutput {
  root_cause_summary?: string;
  detailed_explanation?: string;
  confidence?: number;
  assumptions?: string[];
}

export interface VerifierOutput {
  status?: string;
  tests_passed?: number;
  tests_failed?: number;
  tests_skipped?: number;
  test_results?: Array<Record<string, unknown>>;
  test_output?: string;
  health_check_passed?: boolean;
  created_at?: string;
}

export interface IncidentDetailedResponse extends IncidentResponse {
  detective_output?: DetectiveOutput | null;
  reasoner_output?: ReasonerOutput | null;
  verifier_output?: VerifierOutput | null;
  patch_diff?: string | null;
  logs?: string | null;
}

export interface IncidentStatusResponse {
  incident_id: string;
  status: IncidentStatus;
  current_state: string | null;
  timeline: TimelineEvent[];
  patches_generated: number;
  latest_patch_verified: boolean | null;
  pr_url: string | null;
  error_message: string | null;
}

export interface DailyIncidentMetric {
  date: string;
  incidents_detected: number;
  incidents_resolved: number;
}

export interface DashboardSummaryResponse {
  generated_at: string;
  active_incidents: number;
  incidents_detected_today: number;
  incidents_resolved_today: number;
  auto_fix_rate: number | null;
  active_agent_count: number;
  recent_incident_days: DailyIncidentMetric[];
}

export type HealthState = "healthy" | "degraded" | "unhealthy" | "unknown";

export interface HealthComponent {
  name: string;
  status: HealthState;
  detail?: string | null;
}

export interface SystemHealthResponse {
  status: Exclude<HealthState, "unknown">;
  service: string;
  version: string;
  checked_at: string;
  components: HealthComponent[];
}

export interface MonitoredRepository {
  repo_url: string;
  owner?: string | null;
  name?: string | null;
  webhook_configured: boolean;
  connected_at?: string | null;
}

export interface IntegrationsStatusResponse {
  github: {
    connected: boolean;
    username?: string | null;
    token_masked?: string | null;
    monitored_repositories: MonitoredRepository[];
  };
}

export interface SettingsResponse {
  agents_halted: boolean;
  backend_public_url?: string | null;
  github: {
    connected: boolean;
    username?: string | null;
    token_masked?: string | null;
  };
  llm: {
    provider: string;
    model: string;
    max_tokens: number;
    temperature: number;
    prompt_overlay?: string | null;
    api_key_masked?: string | null;
  };
  policies: {
    auto_approve_low_risk_patches: boolean;
    require_manual_review_for_database_changes: boolean;
    alert_on_critical_failures: boolean;
  };
}

export interface SettingsUpdateRequest {
  agents_halted?: boolean;
  backend_public_url?: string;
  github_token?: string;
  github_username?: string;
  llm_provider?: string;
  llm_api_key?: string;
  llm_model?: string;
  llm_max_tokens?: number;
  llm_temperature?: number;
  prompt_overlay?: string;
  auto_approve_low_risk_patches?: boolean;
  require_manual_review_for_database_changes?: boolean;
  alert_on_critical_failures?: boolean;
}

export interface FeedbackRequest {
  decision: "approve" | "request_changes";
  feedback_text?: string;
}

export interface CreateIncidentRequest {
  title: string;
  description: string;
  severity: IncidentSeverity;
  source: IncidentSource;
  logs: string;
  metadata: IncidentMetadata;
}
