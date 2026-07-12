"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle, ChevronDown, ChevronUp, Circle, Loader2, Terminal } from "lucide-react";
import { useRouter } from "next/navigation";

import { api } from "@/lib/api";
import { getHealthToneClass, getPipelineSteps, INCIDENT_STATUS_LABELS, isIncidentActive, mapTimelineEventAgent } from "@/lib/status";
import type { IncidentStatusResponse, IncidentSummary, SystemHealthResponse } from "@/lib/types";

interface PipelineCardData {
  incident: IncidentSummary;
  status: IncidentStatusResponse;
}

export default function ActivePipelines() {
  const router = useRouter();
  const [pipelines, setPipelines] = useState<PipelineCardData[]>([]);
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [expandedTerminals, setExpandedTerminals] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const [incidents, healthData] = await Promise.all([
          api.listIncidents({ limit: 100 }),
          api.getSystemHealth(),
        ]);
        const activeIncidents = incidents.filter((incident) => isIncidentActive(incident.status));
        const statuses = await Promise.all(activeIncidents.map((incident) => api.getIncidentStatus(incident.id)));
        setPipelines(activeIncidents.map((incident, index) => ({ incident, status: statuses[index] })));
        setHealth(healthData);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load active pipelines");
      } finally {
        setLoading(false);
      }
    };

    load();
    const interval = setInterval(load, 4000);
    return () => clearInterval(interval);
  }, []);

  const activeAgents = useMemo(
    () =>
      pipelines.reduce((count, pipeline) => {
        const steps = getPipelineSteps(pipeline.status.status);
        return count + steps.filter((step) => step.state === "active").length;
      }, 0),
    [pipelines]
  );

  return (
    <div className="p-8 space-y-8">
      <div className="flex justify-between items-center">
        <h1 className="text-3xl font-bold tracking-tight">Active Pipelines</h1>
        <div className="flex items-center gap-3">
          <button className="px-4 py-2 text-sm font-medium bg-[#1f2937] border border-[#374151] rounded-lg text-gray-300 hover:text-white transition-colors">Active View</button>
          <div className={`ml-4 flex items-center gap-2 px-3 py-1.5 rounded border text-xs font-bold capitalize ${
            health?.status === "healthy"
              ? "bg-green-900/20 border-green-900/50 text-green-400"
              : health?.status === "degraded"
                ? "bg-yellow-900/20 border-yellow-900/50 text-yellow-400"
                : "bg-red-900/20 border-red-900/50 text-red-400"
          }`}>
            <span className={`w-2 h-2 rounded-full ${getHealthToneClass(health?.status ?? "unknown")}`}></span>
            SYSTEM: {health?.status ?? "unknown"}
          </div>
          <div className="flex items-center gap-2 px-3 py-1.5 rounded bg-yellow-900/20 border border-yellow-900/50 text-yellow-500 text-xs font-bold">
            <span className="w-2 h-2 rounded-full bg-yellow-500"></span>
            Active Agents: {activeAgents}
          </div>
        </div>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">{error}</div>}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
        {loading ? (
          <div className="col-span-full py-20 text-center text-gray-500 border border-dashed border-[#374151] rounded-xl">Loading active pipelines...</div>
        ) : pipelines.length === 0 ? (
          <div className="col-span-full py-20 text-center text-gray-500 border border-dashed border-[#374151] rounded-xl">No active pipelines are running right now.</div>
        ) : (
          pipelines.map((pipeline) => (
            <PipelineCard
              key={pipeline.incident.id}
              data={pipeline}
              isTerminalExpanded={!!expandedTerminals[pipeline.incident.id]}
              onToggleTerminal={() =>
                setExpandedTerminals((prev) => ({ ...prev, [pipeline.incident.id]: !prev[pipeline.incident.id] }))
              }
              onOpen={() => router.push(`/dashboard/incident/${pipeline.incident.id}`)}
            />
          ))
        )}
      </div>
    </div>
  );
}

function PipelineCard({
  data,
  isTerminalExpanded,
  onToggleTerminal,
  onOpen,
}: {
  data: PipelineCardData;
  isTerminalExpanded: boolean;
  onToggleTerminal: () => void;
  onOpen: () => void;
}) {
  const steps = getPipelineSteps(data.status.status);

  return (
    <div className="bg-[#0a0a0b] border border-[#1f2937] rounded-xl p-6 shadow-xl">
      <div className="flex justify-between items-start mb-6">
        <div>
          <h3 className="text-lg font-bold text-white tracking-wide uppercase">
            {data.incident.title.length > 30 ? `${data.incident.title.slice(0, 30)}...` : data.incident.title}
          </h3>
          <div className="text-xs font-mono text-gray-500">ID: {data.incident.id.slice(0, 8).toUpperCase()}</div>
          <div className="text-xs text-gray-500 mt-2">{INCIDENT_STATUS_LABELS[data.status.status]}</div>
        </div>
        <button onClick={onOpen} className="text-xs text-blue-400 hover:text-blue-300 underline underline-offset-2">View Full Details</button>
      </div>

      <div className="space-y-3 mb-8">
        {steps.map((step, index) => (
          <div key={step.name} className="flex items-center justify-between p-3 rounded bg-[#111827] border border-[#1f2937]/50">
            <div className="flex items-center gap-4">
              <span className="text-xs font-mono text-gray-600">0{index + 1}</span>
              <span className={`font-medium tracking-wide ${
                step.state === "active" ? "text-white" : step.state === "completed" ? "text-gray-300" : step.state === "failed" ? "text-red-400" : "text-gray-600"
              }`}>
                {step.name.toUpperCase()}
              </span>
            </div>
            <div>
              {step.state === "completed" && <CheckCircle className="w-5 h-5 text-green-500" />}
              {step.state === "active" && <Loader2 className="w-5 h-5 text-blue-500 animate-spin" />}
              {step.state === "failed" && <Circle className="w-5 h-5 text-red-500 fill-red-500/20" />}
              {step.state === "pending" && <Circle className="w-5 h-5 text-gray-700" />}
            </div>
          </div>
        ))}
      </div>

      <div className="border border-[#1f2937] rounded-lg overflow-hidden bg-[#0a0a0b]">
        <div className="flex items-center justify-between px-4 py-2 bg-[#111827] border-b border-[#1f2937] cursor-pointer hover:bg-[#1f2937]/80" onClick={onToggleTerminal}>
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-gray-400" />
            <span className="text-xs font-mono text-gray-400">pipeline-events.log</span>
          </div>
          <div className="flex items-center gap-2">
            {isTerminalExpanded ? <ChevronUp className="w-4 h-4 text-gray-500" /> : <ChevronDown className="w-4 h-4 text-gray-500" />}
          </div>
        </div>

        {isTerminalExpanded && (
          <div className="p-4 font-mono text-xs text-gray-400 h-48 overflow-y-auto space-y-1 bg-black/50">
            {data.status.timeline.length === 0 ? (
              <div className="text-gray-500">No pipeline events have been recorded yet.</div>
            ) : (
              data.status.timeline.slice().reverse().map((event, index) => (
                <div key={`${event.state}-${event.timestamp}-${index}`} className="flex gap-2">
                  <span className="text-blue-500/50">[{new Date(event.timestamp).toLocaleTimeString()}]</span>
                  <span className="text-purple-300">{mapTimelineEventAgent(event)}:</span>
                  <span>{event.state}{event.details ? ` ${JSON.stringify(event.details)}` : ""}</span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-3 mt-6">
        <button disabled className="py-2 rounded bg-blue-600/30 text-white/50 text-xs font-bold cursor-not-allowed">Pause Unavailable</button>
        <button disabled className="py-2 rounded border border-red-500/20 text-red-300/50 text-xs font-bold cursor-not-allowed">Abort Unavailable</button>
        <button disabled className="py-2 rounded bg-red-600/30 text-white/50 text-xs font-bold cursor-not-allowed">Authorize Unavailable</button>
      </div>
    </div>
  );
}
