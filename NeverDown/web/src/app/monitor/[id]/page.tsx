"use client";

import { motion } from "framer-motion";
import { AlertTriangle, ArrowLeft, CheckCircle, Clock, ExternalLink, Loader2, XCircle } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import PipelineVisualizer from "@/components/PipelineVisualizer";
import { api } from "@/lib/api";
import { formatElapsedSeconds, getElapsedSeconds } from "@/lib/time";
import { getActiveAgentIndex, INCIDENT_STATUS_LABELS, mapTimelineEventAgent } from "@/lib/status";
import type { IncidentStatusResponse } from "@/lib/types";

export default function MonitorPage() {
  const params = useParams();
  const router = useRouter();
  const incidentId = params.id as string;
  const [status, setStatus] = useState<IncidentStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const fetchStatus = useCallback(async () => {
    try {
      const data = await api.getIncidentStatus(incidentId);
      setStatus(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch status");
    }
  }, [incidentId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchStatus();
    }, 0);
    const interval = setInterval(fetchStatus, 2000);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [fetchStatus]);

  useEffect(() => {
    const interval = setInterval(() => setTick((value) => value + 1), 1000);
    return () => clearInterval(interval);
  }, []);

  const firstTimestamp = status?.timeline[0]?.timestamp ?? null;
  const isTerminal = status ? ["completed", "pr_created", "resolved", "failed"].includes(status.status) : false;
  const elapsedSeconds = useMemo(() => {
    void tick;
    return getElapsedSeconds(firstTimestamp);
  }, [firstTimestamp, tick]);
  const activeAgent = status ? getActiveAgentIndex(status.status) : -1;
  const failedAgent = status?.status === "failed" ? 0 : undefined;

  return (
    <main className="min-h-screen bg-background">
      <header className="sticky top-0 z-50 blur-header h-16 flex items-center px-6 justify-between border-b border-border">
        <div className="flex items-center gap-4">
          <button onClick={() => router.push("/")} className="p-2 hover:bg-white/5 rounded-lg transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="font-bold text-lg">Live Pipeline Monitor</h1>
            <p className="text-xs text-gray-500 font-mono">Incident: {incidentId.slice(0, 8)}...</p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20">
            <Clock className="w-4 h-4 text-blue-500" />
            <span className="text-sm font-mono text-blue-500">{elapsedSeconds === null ? "Unavailable" : formatElapsedSeconds(elapsedSeconds)}</span>
          </div>

          {!isTerminal && status && status.status !== "failed" && (
            <button
              onClick={async () => {
                try {
                  await api.stopIncident(incidentId);
                  void fetchStatus();
                } catch (err) {
                  alert(err instanceof Error ? err.message : "Failed to stop incident");
                }
              }}
              className="flex items-center gap-2 px-3 py-1 rounded-full border bg-red-500/10 border-red-500/20 text-red-500 hover:bg-red-500/20 transition-colors"
            >
              <XCircle className="w-4 h-4" />
              <span className="text-sm font-semibold">Stop Pipeline</span>
            </button>
          )}

          {status && (
            <div className={`
              flex items-center gap-2 px-3 py-1 rounded-full border
              ${status.status === "failed"
                ? "bg-red-500/10 border-red-500/20 text-red-500"
                : isTerminal
                  ? "bg-green-500/10 border-green-500/20 text-green-500"
                  : status.status === "awaiting_review"
                    ? "bg-yellow-500/10 border-yellow-500/20 text-yellow-400"
                    : "bg-primary/10 border-primary/20 text-primary"}
            `}>
              {status.status === "failed" ? <XCircle className="w-4 h-4" /> : isTerminal ? <CheckCircle className="w-4 h-4" /> : <Loader2 className="w-4 h-4 animate-spin" />}
              <span className="text-sm font-semibold">{INCIDENT_STATUS_LABELS[status.status]}</span>
            </div>
          )}
        </div>
      </header>

      <div className="container mx-auto px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="space-y-6">
            <h2 className="text-2xl font-bold">Agent Pipeline</h2>
            <div className="h-[600px] border border-border rounded-2xl bg-black/50 backdrop-blur-sm relative overflow-hidden">
              <div className="absolute inset-0 bg-grid-pattern opacity-20 pointer-events-none" />
              <PipelineVisualizer activeAgent={activeAgent} failedAgent={failedAgent} />
            </div>

            {status?.pr_url && (
              <a href={status.pr_url} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 w-full px-6 py-4 bg-green-600 hover:bg-green-500 rounded-lg text-white font-semibold transition-all hover:ring-2 hover:ring-green-500/50">
                <ExternalLink className="w-5 h-5" />
                View Generated Pull Request
              </a>
            )}
          </div>

          <div className="space-y-6">
            <h2 className="text-2xl font-bold">Live Execution Logs</h2>

            {(error || status?.error_message) && (
              <div className="flex items-center gap-2 px-4 py-3 bg-red-500/10 border border-red-500/20 rounded-lg text-red-400">
                <AlertTriangle className="w-5 h-5 flex-shrink-0" />
                <span className="text-sm">{error || status?.error_message}</span>
              </div>
            )}

            <div className="rounded-lg border border-border overflow-hidden bg-black/50">
              <div className="flex items-center justify-between px-4 py-2 bg-border/50 border-b border-border">
                <div className="flex items-center gap-2">
                  <div className="flex gap-1.5">
                    <div className="w-3 h-3 rounded-full bg-red-500/50" />
                    <div className="w-3 h-3 rounded-full bg-yellow-500/50" />
                    <div className="w-3 h-3 rounded-full bg-green-500/50" />
                  </div>
                  <span className="text-xs font-mono text-gray-500 ml-2">
                    {isTerminal ? "Pipeline Complete" : "Live Output"}
                  </span>
                </div>
              </div>

              <div className="p-4 h-[500px] overflow-y-auto font-mono text-xs space-y-1">
                {!status && <div className="text-gray-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /><span>Loading pipeline status...</span></div>}
                {status?.timeline.length === 0 && <div className="text-gray-500">No timeline events are available yet.</div>}

                {status?.timeline.map((event, index) => (
                  <motion.div key={`${event.state}-${event.timestamp}-${index}`} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className="flex gap-3">
                    <span className="text-gray-600">[{new Date(event.timestamp).toLocaleTimeString()}]</span>
                    <span className="text-purple-300">{mapTimelineEventAgent(event)}:</span>
                    <span className="text-gray-300">{event.state}{event.details ? ` - ${JSON.stringify(event.details)}` : ""}</span>
                  </motion.div>
                ))}

                {!isTerminal && status && (
                  <div className="flex gap-1 mt-2">
                    <span className="text-primary">▊</span>
                    <span className="text-gray-600 animate-pulse">_</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
