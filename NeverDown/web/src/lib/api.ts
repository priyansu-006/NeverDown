import type {
  CreateIncidentRequest,
  DashboardSummaryResponse,
  FeedbackRequest,
  IncidentDetailedResponse,
  IncidentResponse,
  IncidentStatus,
  IncidentStatusResponse,
  IncidentSummary,
  IntegrationsStatusResponse,
  SettingsResponse,
  SettingsUpdateRequest,
  SystemHealthResponse,
} from "@/lib/types";
import { normalizeNextPath } from "@/lib/auth-flow";

export const getApiBase = (): string => {
  const configuredBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  const normalizedBase = configuredBase.replace(/\/+$/, "");
  return normalizedBase.endsWith("/api/v1") ? normalizedBase : `${normalizedBase}/api/v1`;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${getApiBase()}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });

  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`;
    try {
      const payload = (await response.json()) as { detail?: string; message?: string };
      detail = payload.detail || payload.message || detail;
    } catch {}
    throw new Error(detail);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export const api = {
  getGithubLoginUrl(nextPath = "/dashboard") {
    const search = new URLSearchParams({ next: normalizeNextPath(nextPath) });
    return `${getApiBase()}/auth/github/login?${search.toString()}`;
  },
  listIncidents(params?: { status?: IncidentStatus; limit?: number; offset?: number }) {
    const search = new URLSearchParams();
    if (params?.status) search.set("status", params.status);
    if (params?.limit) search.set("limit", String(params.limit));
    if (params?.offset) search.set("offset", String(params.offset));
    const suffix = search.toString() ? `?${search.toString()}` : "";
    return request<IncidentSummary[]>(`/incidents${suffix}`);
  },
  getIncident(id: string) {
    return request<IncidentResponse>(`/incidents/${id}`);
  },
  getIncidentDetails(id: string) {
    return request<IncidentDetailedResponse>(`/incidents/${id}/details`);
  },
  getIncidentStatus(id: string) {
    return request<IncidentStatusResponse>(`/incidents/${id}/status`);
  },
  createIncident(payload: CreateIncidentRequest) {
    return request<IncidentResponse>("/incidents", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  submitFeedback(id: string, payload: FeedbackRequest) {
    return request<IncidentResponse>(`/incidents/${id}/feedback`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  retryIncident(id: string) {
    return request<IncidentResponse>(`/incidents/${id}/retry`, {
      method: "POST",
    });
  },
  stopIncident(id: string) {
    return request<IncidentResponse>(`/incidents/${id}/stop`, {
      method: "POST",
    });
  },
  getDashboardSummary() {
    return request<DashboardSummaryResponse>("/dashboard/summary");
  },
  getSystemHealth() {
    return request<SystemHealthResponse>("/system/health");
  },
  getSettings() {
    return request<SettingsResponse>("/settings");
  },
  updateSettings(payload: SettingsUpdateRequest) {
    return request<SettingsResponse>("/settings", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
  getIntegrationsStatus() {
    return request<IntegrationsStatusResponse>("/integrations/status");
  },
  connectRepo(repo_url: string) {
    return request<{ status: string; message: string; data: unknown }>("/integrations/github/webhook", {
      method: "POST",
      body: JSON.stringify({ repo_url }),
    });
  },

  // Disconnect GitHub integration, clearing token and monitored repos
  disconnectGithub() {
    return request<{ status: string; message: string }>("/integrations/github/disconnect", {
      method: "POST",
    });
  },
};
