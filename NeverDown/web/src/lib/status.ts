import type { HealthState, IncidentStatus, TimelineEvent } from "@/lib/types";

export const INCIDENT_STATUS_ORDER: IncidentStatus[] = [
  "pending",
  "monitoring",
  "processing",
  "sanitizing",
  "detecting",
  "analyzing",
  "reasoning",
  "verifying",
  "creating_pr",
  "pr_created",
  "awaiting_review",
  "refining",
  "resolved",
  "completed",
  "failed",
  "retrying",
];

export const INCIDENT_STATUS_LABELS: Record<IncidentStatus, string> = {
  pending: "Queued",
  monitoring: "Monitoring",
  processing: "Processing",
  sanitizing: "Sanitizing",
  detecting: "Detecting",
  analyzing: "Analyzing",
  reasoning: "Reasoning",
  verifying: "Verifying",
  creating_pr: "Creating PR",
  pr_created: "PR Created",
  awaiting_review: "Awaiting Review",
  refining: "Refining",
  resolved: "Resolved",
  completed: "Completed",
  failed: "Failed",
  retrying: "Retrying",
};

export function getStatusBadgeClass(status: IncidentStatus): string {
  if (["resolved", "completed"].includes(status)) return "text-gray-600 bg-[#f9fafb] border-gray-200";
  if (["awaiting_review", "refining", "creating_pr", "pr_created"].includes(status)) return "text-[#d97706] bg-[#fffbf0] border-[#fde68a]";
  if (status === "failed") return "text-red-600 bg-red-50 border-red-200";
  if (["monitoring", "verifying", "processing", "analyzing", "detecting", "reasoning", "sanitizing", "retrying", "pending"].includes(status)) {
    return "text-[#2563eb] bg-[#eff6ff] border-[#bfdbfe]";
  }
  return "text-gray-500 bg-gray-50 border-gray-200";
}

export function getHealthToneClass(status: HealthState): string {
  if (status === "healthy") return "bg-green-500";
  if (status === "degraded") return "bg-yellow-500";
  if (status === "unhealthy") return "bg-red-500";
  return "bg-gray-400";
}

export function isIncidentActive(status: IncidentStatus): boolean {
  return !["resolved", "completed", "failed"].includes(status);
}

export interface PipelineStep {
  id: number;
  name: "Sanitizer" | "Detective" | "Reasoner" | "Verifier" | "Publisher";
  state: "pending" | "active" | "completed" | "failed";
}

const AGENTS: PipelineStep["name"][] = ["Sanitizer", "Detective", "Reasoner", "Verifier", "Publisher"];

export function getActiveAgentIndex(status: IncidentStatus): number {
  switch (status) {
    case "processing":
    case "sanitizing":
      return 0;
    case "detecting":
    case "analyzing":
      return 1;
    case "reasoning":
    case "refining":
    case "retrying":
      return 2;
    case "verifying":
      return 3;
    case "creating_pr":
    case "pr_created":
    case "awaiting_review":
      return 4;
    case "resolved":
    case "completed":
      return 5;
    case "failed":
      return -2;
    default:
      return -1;
  }
}

function getFailedAgentIndex(currentState?: string | null): number {
  const normalized = currentState?.toUpperCase() ?? "";
  if (normalized.includes("SANITIZ")) return 0;
  if (normalized.includes("DETECT") || normalized.includes("ANALYZ")) return 1;
  if (normalized.includes("REASON") || normalized.includes("REFIN")) return 2;
  if (normalized.includes("VERIF")) return 3;
  if (normalized.includes("PR") || normalized.includes("PUBLISH")) return 4;
  return 0;
}

export function getPipelineSteps(status: IncidentStatus, currentState?: string | null): PipelineStep[] {
  const active = getActiveAgentIndex(status);
  const failedIndex = status === "failed" ? getFailedAgentIndex(currentState) : -1;
  return AGENTS.map((name, id) => ({
    id,
    name,
    state:
      status === "failed"
        ? id === failedIndex
          ? "failed"
          : id < failedIndex
            ? "completed"
            : "pending"
        : active === 5 || active > id
          ? "completed"
          : active === id
            ? "active"
            : "pending",
  }));
}

export function mapTimelineEventAgent(event: TimelineEvent): PipelineStep["name"] | "System" {
  const state = event.state.toUpperCase();
  if (state.includes("SANITIZ")) return "Sanitizer";
  if (state.includes("DETECT") || state.includes("ANALYZ")) return "Detective";
  if (state.includes("REASON") || state.includes("REFIN")) return "Reasoner";
  if (state.includes("VERIF")) return "Verifier";
  if (state.includes("PR") || state.includes("PUBLISH")) return "Publisher";
  return "System";
}
