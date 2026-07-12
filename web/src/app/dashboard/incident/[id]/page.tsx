"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Activity, AlertCircle, ArrowLeft, ArrowRight, Check, CornerDownLeft, Send, X } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { api } from "@/lib/api";
import { getPipelineSteps, INCIDENT_STATUS_LABELS } from "@/lib/status";
import type { IncidentDetailedResponse } from "@/lib/types";

function getRepoName(url?: string): string {
  if (!url) return "Repository";
  const parts = url.replace(/\/$/, "").split("/");
  return parts[parts.length - 1] || "Repository";
}

export default function IncidentDetail() {
  const params = useParams();
  const id = params.id as string;
  const [incident, setIncident] = useState<IncidentDetailedResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState(0);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [feedbackText, setFeedbackText] = useState("");
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const data = await api.getIncidentDetails(id.toLowerCase());
        setIncident(data);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to fetch incident");
      } finally {
        setLoading(false);
      }
    };

    load();
    const interval = setInterval(load, 4000);
    return () => clearInterval(interval);
  }, [id]);

  const statusStr = incident?.status ?? "processing";
  const isCompleted = ["resolved", "completed", "pr_created", "awaiting_review"].includes(statusStr);
  const isFailed = statusStr === "failed";
  const isMonitoringOnly = statusStr === "monitoring" && !(incident?.logs && incident.logs.trim().length >= 20 && incident.logs.toLowerCase().includes("error"));
  const repoName = getRepoName(incident?.metadata?.repository.url);
  const tabs = ["Detective Analysis", "AI Reasoning", "Patch Preview", "Verification"];
  const steps = useMemo(() => getPipelineSteps(statusStr, incident?.current_state), [incident?.current_state, statusStr]);

  const refresh = async () => {
    const data = await api.getIncidentDetails(id.toLowerCase());
    setIncident(data);
  };

  const submitFeedback = async (decision: "approve" | "request_changes") => {
    if (decision === "request_changes" && !feedbackText.trim()) return;
    setIsSubmittingFeedback(true);
    try {
      await api.submitFeedback(id.toLowerCase(), {
        decision,
        feedback_text: decision === "request_changes" ? feedbackText : undefined,
      });
      if (decision === "request_changes") {
        setFeedbackText("");
        setIsFeedbackOpen(false);
      }
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit feedback");
    } finally {
      setIsSubmittingFeedback(false);
    }
  };

  const handleRetry = async () => {
    setIsSubmittingFeedback(true);
    try {
      await api.retryIncident(id.toLowerCase());
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Retry failed");
    } finally {
      setIsSubmittingFeedback(false);
    }
  };

  if (loading && !incident) {
    return <div className="min-h-screen flex items-center justify-center"><div className="w-6 h-6 rounded-full border-2 border-[#ff6b00] border-t-transparent animate-spin"></div></div>;
  }

  return (
    <div className="bg-[#fafafa] min-h-screen p-10 font-sans text-gray-900 pb-32">
      <div className="max-w-[1200px] mx-auto relative">
        <Link href="/dashboard" className="inline-flex items-center gap-2 text-[10px] font-bold text-gray-400 hover:text-black uppercase tracking-widest mb-10 transition-colors">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
        </Link>

        {error && <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">{error}</div>}
        {incident?.error_message && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
            {incident.error_message}
          </div>
        )}

        <div className="flex justify-between items-start mb-12">
          <div>
            <div className="text-[11px] font-bold text-gray-400 tracking-[0.15em] mb-3 uppercase">{id}</div>
            <h1 className="text-4xl font-serif font-bold text-black tracking-tight">{incident?.title ?? "Incident"}</h1>
          </div>
          <div className="flex items-center gap-2.5 bg-[#fff7ef] border border-[#ffdbbd] px-4 py-2 mt-4 rounded-full shadow-sm">
            <span className={`text-[10px] uppercase font-extrabold tracking-[0.2em] ${isCompleted ? "text-green-500" : isFailed ? "text-red-500" : "text-[#ff6b00]"}`}>
              {INCIDENT_STATUS_LABELS[statusStr]}
            </span>
            {incident?.feedback_iteration ? (
              <span className="bg-orange-100 text-orange-600 px-2 py-0.5 rounded text-[9px] font-bold border border-orange-200">
                REFINEMENT #{incident.feedback_iteration}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex items-center justify-between bg-white rounded-2xl p-6 shadow-sm border border-gray-100 mb-10">
          {steps.map((step, index) => (
            <div key={step.name} className="flex items-center flex-1">
              <StepItem title={step.name} state={step.state} />
              {index < steps.length - 1 && <StepDivider active={step.state === "completed"} />}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex flex-col">
            <div className="flex border-b border-gray-100 px-2 pt-2">
              {tabs.map((tab, index) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(index)}
                  className={`px-6 py-4 text-[13px] font-bold transition-colors ${activeTab === index ? "border-b-[3px] border-black text-black" : "text-gray-400 border-b-[3px] border-transparent hover:text-gray-600"}`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <div className="p-8 pb-10 flex-1">
              {activeTab === 0 && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <h3 className="text-lg font-serif font-bold text-black mb-4 tracking-tight">Failure Localization</h3>
                  <p className="text-[13px] text-gray-600 leading-relaxed mb-8 pr-12">
                    {incident?.detective_output?.failure_category
                      ? `The Detective agent identified this as ${incident.detective_output.failure_category.replaceAll("_", " ")}.`
                      : "No detective classification has been produced yet."}
                  </p>
                  <div className="bg-[#141414] rounded-xl border border-[#2a2a2a] overflow-hidden shadow-xl mb-10">
                    <div className="flex justify-between items-center px-4 py-3 border-b border-[#2a2a2a] bg-[#1a1a1a]">
                      <span className="text-[11px] text-gray-400 font-mono">Suspected Files</span>
                      <span className="text-[9px] font-bold tracking-widest text-[#ff6b00] uppercase">Analysis</span>
                    </div>
                    <div className="p-6 overflow-x-auto text-[13px] font-mono leading-relaxed">
                      {incident?.detective_output?.suspected_files?.length || incident?.detective_output?.errors?.length || incident?.detective_output?.evidence?.length ? (
                        <div className="space-y-4">
                          {incident.detective_output?.suspected_files?.map((file, idx) => (
                            <div key={`${file.path}-${idx}`} className="text-gray-300">
                              <span className="text-blue-400">{file.path}</span>
                              <span className="text-gray-500 ml-2">{`// Confidence: ${(file.confidence * 100).toFixed(0)}%`}</span>
                              {file.snippet && <pre className="mt-2 text-[11px] text-gray-500 bg-white/5 p-2 rounded whitespace-pre-wrap">{file.snippet}</pre>}
                            </div>
                          ))}
                          {incident.detective_output?.errors?.map((item, idx) => (
                            <div key={`error-${idx}`} className="text-gray-300">
                              <span className="text-red-400">{item.error_type || "Error"}</span>
                              <span className="text-gray-500 ml-2">{`// ${item.message || "No message"}`}</span>
                            </div>
                          ))}
                          {incident.detective_output?.evidence?.map((item, idx) => (
                            <div key={`evidence-${idx}`} className="text-gray-400 pl-4 border-l border-gray-600">{item}</div>
                          ))}
                        </div>
                      ) : (
                        <pre className="text-gray-500">No detective analysis is available yet.</pre>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}

              {activeTab === 1 && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <h3 className="text-lg font-serif font-bold text-black mb-4 tracking-tight">AI Reasoning Path</h3>
                  <div className="bg-[#141414] rounded-xl border border-[#2a2a2a] overflow-hidden shadow-xl mb-10">
                    <div className="flex justify-between items-center px-4 py-3 border-b border-[#2a2a2a] bg-[#1a1a1a]">
                      <span className="text-[11px] text-gray-400 font-mono">Reasoner Plan</span>
                    </div>
                    <div className="p-6 text-[13px] font-mono leading-relaxed">
                      {incident?.reasoner_output ? (
                        <div className="space-y-6">
                          <div className="text-orange-400">{"// Root Cause Identified:"}</div>
                          <div className="text-gray-300 pl-4">{incident.reasoner_output.root_cause_summary || "No root cause summary available."}</div>
                          <div className="text-blue-400 mt-4">{"// Detailed Explanation:"}</div>
                          <div className="text-gray-300 pl-4 leading-loose whitespace-pre-wrap">
                            {incident.reasoner_output.detailed_explanation || "No detailed explanation available."}
                          </div>
                          {typeof incident.reasoner_output.confidence === "number" && (
                            <div className="text-gray-400 pl-4">Confidence: {(incident.reasoner_output.confidence * 100).toFixed(0)}%</div>
                          )}
                        </div>
                      ) : (
                        <pre className="text-gray-500">No reasoner output is available yet.</pre>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}

              {activeTab === 2 && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <h3 className="text-lg font-serif font-bold text-black mb-4 tracking-tight">Patch Preview</h3>
                  <div className="bg-[#141414] rounded-xl border border-[#2a2a2a] overflow-hidden shadow-xl mb-10">
                    <div className="flex justify-between items-center px-4 py-3 border-b border-[#2a2a2a] bg-[#1a1a1a]">
                      <span className="text-[11px] text-gray-400 font-mono">Unified Diff</span>
                    </div>
                    <div className="p-6 overflow-x-auto text-[12px] font-mono leading-relaxed min-h-[300px]">
                      {incident?.patch_diff ? (
                        <pre className="text-gray-300 whitespace-pre-wrap">
                          {incident.patch_diff.split("\n").map((line, index) => {
                            let color = "text-gray-400";
                            if (line.startsWith("+")) color = "text-green-400 bg-green-900/20";
                            if (line.startsWith("-")) color = "text-red-400 bg-red-900/20";
                            if (line.startsWith("@@")) color = "text-blue-400";
                            return <div key={index} className={color}>{line}</div>;
                          })}
                        </pre>
                      ) : (
                        <div className="flex flex-col items-center justify-center h-full text-gray-500 py-20">
                          <Activity className="w-8 h-8 mb-4" />
                          <span>No patch diff has been generated yet.</span>
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}

              {activeTab === 3 && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <h3 className="text-lg font-serif font-bold text-black mb-4 tracking-tight">Verification Results</h3>
                  <div className="grid grid-cols-2 gap-4 mb-6">
                    <div className="bg-white border border-gray-100 rounded-xl p-4">
                      <div className="text-[10px] uppercase text-gray-400 font-bold mb-1">Status</div>
                      <div className="flex items-center gap-2">
                        <div className={`w-2 h-2 rounded-full ${incident?.verifier_output?.status === "success" ? "bg-green-500" : "bg-orange-500"}`}></div>
                        <span className="text-sm font-bold uppercase">{incident?.verifier_output?.status || "No Data"}</span>
                      </div>
                    </div>
                    <div className="bg-white border border-gray-100 rounded-xl p-4">
                      <div className="text-[10px] uppercase text-gray-400 font-bold mb-1">Tests Passed</div>
                      <div className="text-sm font-bold">{incident?.verifier_output?.tests_passed ?? "Unavailable"}</div>
                    </div>
                  </div>
                  <div className="bg-[#141414] rounded-xl border border-[#2a2a2a] overflow-hidden shadow-xl">
                    <div className="flex justify-between items-center px-4 py-3 border-b border-[#2a2a2a] bg-[#1a1a1a]">
                      <span className="text-[11px] text-gray-400 font-mono">Sandbox Output</span>
                    </div>
                    <div className="p-6 overflow-x-auto text-[11px] font-mono leading-relaxed bg-black/50 text-gray-400 max-h-[400px] overflow-y-auto">
                      {incident?.verifier_output?.test_output ? (
                        <pre className="whitespace-pre-wrap">{incident.verifier_output.test_output}</pre>
                      ) : (
                        <pre className="text-gray-600">No sandbox verification trace is available yet.</pre>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}

              <div className="flex items-center justify-between mt-10 mb-4">
                <div className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Raw Execution Logs</div>
                <div className="flex items-center gap-1.5">
                  <div className={`w-1.5 h-1.5 rounded-full ${isCompleted || isFailed ? "bg-gray-400" : "bg-green-500 animate-pulse"}`}></div>
                  <span className="text-[9px] font-bold text-gray-500 uppercase tracking-tight">{isCompleted || isFailed ? "Final Trace" : "Stream Live"}</span>
                </div>
              </div>
              <div className="bg-[#0a0a0a] border border-[#1a1a1a] rounded-xl p-4 font-mono text-[11px] text-gray-400 leading-relaxed shadow-2xl max-h-[400px] overflow-y-auto relative group">
                {incident?.logs ? (
                  <pre className="whitespace-pre-wrap selection:bg-[#ff6b00]/30 selection:text-white">{incident.logs}</pre>
                ) : (
                  <div className="flex items-center gap-2 italic text-gray-600">
                    <Activity className="w-3 h-3" />
                    No raw execution trace has been stored for this incident.
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-1 space-y-6">
            <div className="bg-[#1c1c1c] rounded-2xl p-6 text-white shadow-lg relative overflow-hidden">
              <div className="absolute -top-10 -right-10 w-40 h-40 bg-[#ff6b00]/10 rounded-full blur-[40px]"></div>
              <div className="flex items-center gap-2 mb-4">
                <h3 className="text-[11px] font-extrabold text-[#ff6b00] uppercase tracking-[0.15em]">NeverDown Insight</h3>
              </div>
              <p className="text-[15px] font-serif leading-relaxed mb-4 pr-4">
                {incident?.description || "No summary has been saved for this incident."}
              </p>
              {typeof incident?.reasoner_output?.confidence === "number" ? (
                <div>
                  <div className="flex justify-between text-xs mb-3">
                    <span className="text-gray-400">Confidence Score</span>
                    <span className="text-[#ff6b00] font-bold">{(incident.reasoner_output.confidence * 100).toFixed(0)}%</span>
                  </div>
                  <div className="w-full bg-[#333] h-1.5 rounded-full overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.max(0, Math.min(100, incident.reasoner_output.confidence * 100))}%` }}
                      transition={{ duration: 0.6, ease: "easeOut" }}
                      className="bg-gradient-to-r from-orange-400 to-[#ff6b00] h-full rounded-full"
                    ></motion.div>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-gray-400">
                  {incident?.error_message || "The backend has not provided a confidence score for this incident."}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl p-6 border border-gray-100 shadow-sm">
              <h3 className="text-[14px] font-bold text-black mb-6 tracking-tight">Related Events</h3>
              <div className="space-y-6 max-h-[400px] overflow-y-auto pr-2">
                {incident?.timeline?.length ? (
                  [...incident.timeline].reverse().map((event, index) => (
                    <div key={`${event.state}-${event.timestamp}-${index}`} className="flex gap-4">
                      <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-orange-50 text-orange-500">
                        {event.state === "RESOLVED" || event.state === "FEEDBACK_APPROVED" ? <Check className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                      </div>
                      <div>
                        <div className="text-[12px] font-bold text-black">{event.state.replaceAll("_", " ")}</div>
                        <div className="text-[11px] text-gray-500 mt-0.5 leading-relaxed">
                          {event.details ? JSON.stringify(event.details) : "No event details recorded."}
                        </div>
                        <div className="text-[9px] font-medium text-gray-400 mt-1.5">{new Date(event.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-xs text-gray-400 py-4 italic">No events recorded yet.</div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="fixed bottom-0 left-64 right-0 p-6 pointer-events-none z-50 flex flex-col items-center justify-end pb-8">
        <AnimatePresence>
          {isFeedbackOpen && (
            <motion.div initial={{ opacity: 0, y: 20, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.95 }} className="w-full max-w-[1200px] mb-4 pointer-events-auto">
              <div className="bg-white/80 backdrop-blur-xl border border-white/40 shadow-[0_8px_30px_rgb(0,0,0,0.12)] rounded-2xl p-4 flex flex-col gap-3 relative overflow-hidden">
                <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#ff6b00]/50 to-transparent"></div>
                <div className="flex justify-between items-center px-1">
                  <span className="text-[11px] font-extrabold text-[#ff6b00] uppercase tracking-widest">Refine AI Fix</span>
                  <button onClick={() => setIsFeedbackOpen(false)} className="text-gray-400 hover:text-black transition-colors rounded-full p-1">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="relative">
                  <textarea
                    value={feedbackText}
                    onChange={(event) => setFeedbackText(event.target.value)}
                    placeholder="Instruct the Reasoner on what to change..."
                    autoFocus
                    disabled={isSubmittingFeedback}
                    className="w-full bg-white/50 border border-gray-200/60 rounded-xl p-4 pr-12 text-[13px] text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#ff6b00]/20 focus:border-[#ff6b00]/40 transition-all resize-none min-h-[80px] disabled:opacity-50"
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        submitFeedback("request_changes");
                      }
                    }}
                  />
                  <button
                    onClick={() => submitFeedback("request_changes")}
                    disabled={!feedbackText.trim() || isSubmittingFeedback}
                    className="absolute right-3 bottom-3 w-8 h-8 rounded-lg bg-[#ff6b00] text-white flex items-center justify-center shadow-lg hover:bg-[#e66000] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSubmittingFeedback ? <div className="w-3.5 h-3.5 rounded-full border-2 border-white/30 border-t-white animate-spin"></div> : <Send className="w-3.5 h-3.5 -ml-0.5" />}
                  </button>
                </div>
                <div className="text-[9px] font-medium text-gray-400 px-2 flex items-center gap-1.5">
                  <CornerDownLeft className="w-2.5 h-2.5 opacity-50" /> <kbd className="font-mono px-1 py-0.5 bg-gray-100 rounded border border-gray-200">Enter</kbd> to submit
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="bg-white border border-gray-200 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.15)] rounded-[20px] p-3 pl-6 flex items-center justify-between w-full max-w-[1200px] pointer-events-auto">
          <div className="flex items-center gap-3 text-[13px]">
            <span className="text-gray-500">Suggested Action:</span>
            <span className="font-bold text-black">
              {incident?.pr_url
                ? `Review and merge the generated PR in ${repoName}`
                : isMonitoringOnly
                  ? "This incident is only monitoring the repository. Wait for webhook activity or trigger a real CI/log-backed failure before retrying analysis."
                  : "Wait for the backend to generate a patch or retry the analysis."}
            </span>
          </div>
          <div className="flex gap-3">
            {incident?.pr_url ? (
              <>
                {["pr_created", "awaiting_review"].includes(statusStr) && (
                  <>
                    <button onClick={() => setIsFeedbackOpen(!isFeedbackOpen)} className={`px-6 py-2.5 rounded-xl text-[13px] font-bold transition-colors border ${isFeedbackOpen ? "bg-gray-100 text-black border-gray-200 shadow-inner" : "text-gray-600 hover:bg-gray-100 border-transparent hover:border-gray-200"}`}>
                      Request Changes
                    </button>
                    <button onClick={() => submitFeedback("approve")} disabled={isSubmittingFeedback} className="px-6 py-2.5 rounded-xl text-[13px] font-bold text-white bg-[#ff6b00] hover:bg-[#e66000] transition-colors shadow-lg disabled:opacity-50">
                      Approve
                    </button>
                  </>
                )}
                <a href={incident.pr_url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 px-6 py-2.5 rounded-xl text-[13px] font-bold text-white bg-[#1a1a1a] hover:bg-black transition-colors shadow-lg">
                  View PR on GitHub
                  <ArrowRight className="w-4 h-4 text-[#ff6b00]" strokeWidth={3} />
                </a>
              </>
            ) : (
              <button onClick={handleRetry} disabled={isSubmittingFeedback || isCompleted || isMonitoringOnly} className="flex items-center gap-2 px-6 py-2.5 rounded-xl text-[13px] font-bold text-white bg-[#ff6b00] hover:bg-[#e66000] transition-colors shadow-lg disabled:opacity-50">
                Retry Analysis
                <Activity className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function StepItem({ title, state }: { title: string; state: "completed" | "active" | "pending" | "failed" }) {
  if (state === "completed") {
    return (
      <div className="flex items-center gap-3">
        <div className="w-6 h-6 rounded-full bg-black flex items-center justify-center text-white"><Check className="w-3.5 h-3.5" strokeWidth={3} /></div>
        <span className="text-sm font-bold text-black">{title}</span>
      </div>
    );
  }
  if (state === "active") {
    return (
      <div className="flex items-center gap-3">
        <div className="w-6 h-6 rounded-full border-2 border-[#ff6b00] flex items-center justify-center p-1"><div className="w-full h-full rounded-full border-2 border-[#ff6b00] animate-[spin_3s_linear_infinite] border-t-transparent"></div></div>
        <span className="text-sm font-bold text-[#ff6b00]">{title}</span>
      </div>
    );
  }
  if (state === "failed") {
    return (
      <div className="flex items-center gap-3">
        <div className="w-6 h-6 rounded-full bg-red-500/10 border border-red-200 flex items-center justify-center text-red-500">!</div>
        <span className="text-sm font-bold text-red-500">{title}</span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-3 opacity-40">
      <div className="w-6 h-6 rounded-full border-2 border-gray-300 flex items-center justify-center text-[10px] font-bold text-gray-400">{title[0]}</div>
      <span className="text-[13px] font-bold text-gray-400">{title}</span>
    </div>
  );
}

function StepDivider({ active }: { active?: boolean }) {
  return <div className={`h-[3px] flex-1 mx-6 ${active ? "bg-black" : "bg-gray-100"}`}></div>;
}
