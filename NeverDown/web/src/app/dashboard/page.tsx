"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ChevronDown, Github, Zap } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";

import { createClient } from "@/lib/supabase/client";
import DeployModal from "@/components/DeployModal";
import { api } from "@/lib/api";
import { getHealthToneClass, getStatusBadgeClass, INCIDENT_STATUS_LABELS } from "@/lib/status";
import type {
  DashboardSummaryResponse,
  IncidentSummary,
  SettingsResponse,
  SystemHealthResponse,
} from "@/lib/types";

function formatCount(value: number): string {
  return String(value).padStart(2, "0");
}

function getGithubCallbackFeedback(search: string): { tone: "success" | "error"; message: string } | null {
  const params = new URLSearchParams(search);
  const githubStatus = params.get("github");

  if (githubStatus === "connected") {
    const username = params.get("github_user");
    return {
      tone: "success",
      message: username ? `GitHub connected as ${username}.` : "GitHub connected successfully.",
    };
  }

  if (githubStatus === "error") {
    return {
      tone: "error",
      message: params.get("github_message") || "GitHub connection failed. Please try again.",
    };
  }

  return null;
}

export default function Dashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authMessage] = useState(() => {
    if (typeof window === "undefined") {
      return null;
    }
    return getGithubCallbackFeedback(window.location.search);
  });
  const [isDeployModalOpen, setIsDeployModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    if (window.location.search.includes("github=")) {
      window.history.replaceState({}, document.title, pathname);
    }
  }, [pathname]);

  useEffect(() => {
    const load = async () => {
      try {
        const [incidentsData, summaryData, healthData, settingsData] = await Promise.all([
          api.listIncidents({ limit: 20 }),
          api.getDashboardSummary(),
          api.getSystemHealth(),
          api.getSettings(),
        ]);
        setIncidents(incidentsData);
        setSummary(summaryData);
        setHealth(healthData);
        setSettings(settingsData);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load dashboard data");
      } finally {
        setLoading(false);
      }
    };

    load();
    const intervalId = setInterval(load, 5000);
    return () => clearInterval(intervalId);
  }, []);

  const startGithubAuth = async () => {
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "github",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(pathname)}`,
        },
      });
      if (error) throw error;
    } catch (err) {
      console.error("Failed to start GitHub OAuth:", err);
      alert(err instanceof Error ? err.message : "Failed to start GitHub OAuth");
    }
  };

  const handleDeploy = async (repoUrl: string, title: string, logs: string) => {
    const username = settings?.github.username ?? "web-ui";
    await api.createIncident({
      title,
      description: `Automated fix request for ${repoUrl}`,
      severity: "medium",
      source: "manual",
      logs: logs || "Monitoring via webhooks",
      metadata: {
        repository: { url: repoUrl, branch: "main" },
        triggered_by: username,
        tags: [],
      },
    });
    setIsDeployModalOpen(false);
    router.push("/incidents");
  };

  const handleDisconnect = async () => {
    try {
      await api.disconnectGithub();
      // Refresh settings to update connection status
      const refreshedSettings = await api.getSettings();
      setSettings(refreshedSettings);
      // Optionally show a toast or alert
      alert('GitHub disconnected successfully');
    } catch (err) {
      console.error('Failed to disconnect GitHub:', err);
      alert(err instanceof Error ? err.message : 'Failed to disconnect GitHub');
    }
  };

  const handleExport = () => {
    setIsExporting(true);
    const dataStr = `data:text/json;charset=utf-8,${encodeURIComponent(JSON.stringify(incidents, null, 2))}`;
    const anchor = document.createElement("a");
    anchor.setAttribute("href", dataStr);
    anchor.setAttribute("download", `neverdown_report_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setIsExporting(false);
  };

  const isConnected = settings?.github.connected ?? false;

  return (
    <div className="bg-[#fafafa] min-h-screen p-10 font-sans text-gray-900">
      <div className="max-w-[1200px] mx-auto">
        <div className="flex justify-between items-center mb-10 border-b border-gray-200 pb-6 shadow-sm">
          <div>
            <h1 className="text-3xl font-serif font-bold text-black tracking-tight">Dashboard Overview</h1>
            <p className="text-sm text-gray-500 mt-2">Real-time autonomous incident remediation metrics</p>
          </div>
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${getHealthToneClass(health?.status ?? "unknown")}`}></div>
              <span className="text-[10px] font-extrabold text-gray-400 tracking-[0.1em] uppercase">
                {health ? `System ${health.status}` : "System status unavailable"}
              </span>
            </div>

            {!isConnected ? (
              <button
                onClick={startGithubAuth}
                className="flex items-center gap-2 bg-[#ff6b00] text-white px-6 py-2.5 rounded-lg text-sm font-bold tracking-wide hover:bg-orange-600 transition-colors shadow-md"
              >
                <Github className="w-4 h-4" />
                Connect GitHub
              </button>
            ) : (
              <div className="flex gap-3">
                <button
                  onClick={handleDisconnect}
                  className="flex items-center gap-2 bg-red-600 text-white px-5 py-2.5 rounded-lg text-[13px] font-bold tracking-wide hover:bg-red-700 transition-colors shadow-md"
                >
                  Disconnect GitHub
                </button>
                <button
                  onClick={() => setIsDeployModalOpen(true)}
                  className="flex items-center gap-2 bg-[#1a1a1a] text-white px-5 py-2.5 rounded-lg text-[13px] tracking-wide font-bold hover:bg-black transition-colors shadow-md"
                >
                  <Zap className="w-4 h-4 text-[#ff6b00]" strokeWidth={2.5} />
                  Trigger Incident
                </button>
                <button
                  onClick={handleExport}
                  disabled={isExporting || incidents.length === 0}
                  className="flex items-center gap-2 bg-white text-gray-700 border border-gray-200 px-5 py-2.5 rounded-lg text-[13px] font-bold tracking-wide hover:bg-gray-50 transition-colors shadow-sm disabled:opacity-50"
                >
                  {isExporting ? "Exporting..." : "Export Report"}
                  {!isExporting && <ChevronDown className="w-4 h-4 text-gray-400" strokeWidth={2.5} />}
                </button>
              </div>
            )}
          </div>
        </div>

        {error && <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">{error}</div>}
        {authMessage && (
          <div className={`mb-6 rounded-xl px-4 py-3 text-sm ${authMessage.tone === "error" ? "border border-red-200 bg-red-50 text-red-600" : "border border-green-200 bg-green-50 text-green-700"}`}>
            {authMessage.message}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
          <div className="bg-white rounded-xl p-6 shadow-[0_4px_20px_-10px_rgba(0,0,0,0.05)] border border-gray-100 flex flex-col justify-between relative overflow-hidden">
            <div className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-4">Active Incidents</div>
            <div className="flex items-baseline gap-3 relative z-10 pt-2 pb-1">
              <span className="text-[72px] leading-none font-sans font-semibold tracking-tighter text-[#ff6b00]">
                {summary ? formatCount(summary.active_incidents) : "--"}
              </span>
            </div>
            <div className="text-[11px] font-bold tracking-wide px-3 py-1.5 bg-gray-50 text-gray-600 rounded-md inline-flex w-fit">
              {summary ? `${summary.active_agent_count} active agents` : "Loading"}
            </div>
            <AlertTriangle className="absolute -bottom-8 -right-8 w-40 h-40 text-gray-50 opacity-[0.8] z-0" strokeWidth={1.5} />
          </div>

          <div className="bg-white rounded-xl p-6 shadow-[0_4px_20px_-10px_rgba(0,0,0,0.05)] border border-gray-100 flex flex-col justify-between">
            <div className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-4">Today&apos;s Stats</div>
            <div className="flex items-center gap-8 pt-2 pb-1">
              <div>
                <div className="text-[72px] leading-none font-sans font-semibold tracking-tighter text-black">
                  {summary ? summary.incidents_detected_today : "--"}
                </div>
                <div className="text-[9px] font-bold text-gray-400 uppercase tracking-widest mt-2">Detected Events</div>
              </div>
              <div className="w-[1px] h-16 bg-gray-200"></div>
              <div>
                <div className="text-[72px] leading-none font-sans font-semibold tracking-tighter text-black">
                  {summary ? summary.incidents_resolved_today : "--"}
                </div>
                <div className="text-[9px] font-bold text-gray-400 uppercase tracking-widest mt-2">Resolved Today</div>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl p-6 shadow-[0_4px_20px_-10px_rgba(0,0,0,0.05)] border border-gray-100 flex flex-col justify-between">
            <div className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-4">Auto-Fix Rate</div>
            <div className="flex items-center justify-between pt-2 pb-1">
              <div className="text-[72px] leading-none font-sans font-semibold tracking-tighter text-black">
                {summary?.auto_fix_rate !== null && summary?.auto_fix_rate !== undefined ? (
                  <>
                    {summary.auto_fix_rate}
                    <span className="text-[36px] font-sans font-medium text-gray-400 tracking-tight ml-1">%</span>
                  </>
                ) : (
                  "--"
                )}
              </div>
            </div>
            <div className="text-[11px] font-medium text-gray-500">Calculated from today&apos;s incidents that reached a terminal backend state.</div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
          <div className="lg:col-span-2">
            <div className="flex justify-between items-center mb-6 px-1">
              <h2 className="text-[22px] font-serif font-bold text-black tracking-tight">Recent Activity Feed</h2>
              <button onClick={() => router.push("/incidents")} className="text-[11px] font-bold text-gray-500 hover:text-black uppercase tracking-widest transition-colors">View All Logs</button>
            </div>

            <div className="bg-white rounded-2xl p-1 shadow-[0_4px_20px_-10px_rgba(0,0,0,0.05)] border border-gray-100">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-[10px] text-gray-400 font-bold uppercase tracking-widest border-b border-gray-100/60">
                    <th className="px-6 py-5 font-bold">Incident ID</th>
                    <th className="px-6 py-5 font-bold">Description</th>
                    <th className="px-6 py-5 font-bold">Status</th>
                    <th className="px-6 py-5 font-bold text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {loading ? (
                    <tr><td colSpan={4} className="px-6 py-12 text-center text-gray-500">Loading incidents...</td></tr>
                  ) : incidents.length === 0 ? (
                    <tr><td colSpan={4} className="px-6 py-12 text-center text-gray-500">No incidents have been recorded yet.</td></tr>
                  ) : (
                    incidents.slice(0, 5).map((incident) => (
                      <tr key={incident.id} className="hover:bg-gray-50/70 transition-colors group cursor-pointer" onClick={() => router.push(`/dashboard/incident/${incident.id}`)}>
                        <td className="px-6 py-6 font-mono text-[13px] text-gray-500 group-hover:text-black transition-colors align-top">{incident.id.slice(0, 8).toUpperCase()}</td>
                        <td className="px-6 py-6 font-medium text-gray-800 pr-12 leading-relaxed align-top">{incident.title}</td>
                        <td className="px-6 py-6 align-top">
                          <span className={`px-2.5 py-1 text-[10px] font-extrabold tracking-[0.1em] uppercase rounded-full border ${getStatusBadgeClass(incident.status)}`}>
                            {INCIDENT_STATUS_LABELS[incident.status]}
                          </span>
                        </td>
                        <td className="px-6 py-6 text-right text-[13px] font-medium text-gray-400 align-top">
                          {new Date(incident.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-1">
            <div className="flex justify-between items-center mb-6 px-1">
              <h2 className="text-[22px] font-serif font-bold text-black tracking-tight">System Health</h2>
              <div className={`w-2 h-2 rounded-full ${getHealthToneClass(health?.status ?? "unknown")}`}></div>
            </div>

            <div className="bg-white rounded-2xl p-6 shadow-[0_4px_20px_-10px_rgba(0,0,0,0.05)] border border-gray-100">
              <div className="grid grid-cols-2 gap-4 mb-10">
                {(health?.components ?? []).map((component) => (
                  <div key={component.name} className="border border-gray-100 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow">
                    <div className="text-[9px] font-bold text-gray-400 uppercase tracking-widest mb-3">{component.name}</div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-semibold text-[13px] capitalize">{component.status}</span>
                      <div className={`w-1.5 h-1.5 rounded-full ${getHealthToneClass(component.status)}`}></div>
                    </div>
                    {component.detail && <div className="mt-2 text-[11px] text-gray-500 leading-relaxed">{component.detail}</div>}
                  </div>
                ))}
              </div>

              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-[12px] font-bold uppercase tracking-widest text-gray-500">Incident Volume</h3>
                  <span className="text-[11px] text-gray-400">Last 7 days</span>
                </div>
                <div className="space-y-3">
                  {summary?.recent_incident_days.map((day) => {
                    const maxValue = Math.max(
                      1,
                      ...(summary.recent_incident_days.flatMap((item) => [item.incidents_detected, item.incidents_resolved]))
                    );
                    return (
                      <div key={day.date} className="grid grid-cols-[56px_1fr_auto] gap-3 items-center">
                        <div className="text-[11px] font-bold text-gray-400 uppercase">{new Date(day.date).toLocaleDateString([], { month: "short", day: "numeric" })}</div>
                        <div className="space-y-1">
                          <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                            <div className="h-full bg-[#ff6b00]" style={{ width: `${(day.incidents_detected / maxValue) * 100}%` }}></div>
                          </div>
                          <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                            <div className="h-full bg-black" style={{ width: `${(day.incidents_resolved / maxValue) * 100}%` }}></div>
                          </div>
                        </div>
                        <div className="text-[11px] text-gray-500 text-right">
                          {day.incidents_detected}/{day.incidents_resolved}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <DeployModal
        isOpen={isDeployModalOpen}
        onClose={() => setIsDeployModalOpen(false)}
        onDeploy={handleDeploy}
      />
    </div>
  );
}
