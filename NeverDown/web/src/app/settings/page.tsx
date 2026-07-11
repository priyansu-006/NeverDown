"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { Activity, BrainCircuit, CheckCircle2, Github, Save, ShieldAlert, Sliders, Target } from "lucide-react";

import { api } from "@/lib/api";
import type { IntegrationsStatusResponse, SettingsResponse } from "@/lib/types";

export default function Settings() {
  const [activeTab, setActiveTab] = useState<"integrations" | "reasoner" | "policies">("integrations");
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationsStatusResponse | null>(null);
  const [githubToken, setGithubToken] = useState("");
  const [llmApiKey, setLlmApiKey] = useState("");
  const [llmProvider, setLlmProvider] = useState("");
  const [llmModel, setLlmModel] = useState("");
  const [maxTokens, setMaxTokens] = useState(0);
  const [temperature, setTemperature] = useState(0);
  const [promptOverlay, setPromptOverlay] = useState("");
  const [isHalted, setIsHalted] = useState(false);
  const [autoApprove, setAutoApprove] = useState(false);
  const [manualDbReview, setManualDbReview] = useState(true);
  const [criticalAlerts, setCriticalAlerts] = useState(false);
  const [repoUrl, setRepoUrl] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isConnectingRepo, setIsConnectingRepo] = useState(false);
  const [showSavedToast, setShowSavedToast] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repoConnectError, setRepoConnectError] = useState<string | null>(null);

  const load = async () => {
    const [settingsData, integrationsData] = await Promise.all([api.getSettings(), api.getIntegrationsStatus()]);
    setSettings(settingsData);
    setIntegrations(integrationsData);
    setGithubToken("");
    setLlmApiKey("");
    setLlmProvider(settingsData.llm.provider);
    setLlmModel(settingsData.llm.model);
    setMaxTokens(settingsData.llm.max_tokens);
    setTemperature(settingsData.llm.temperature);
    setPromptOverlay(settingsData.llm.prompt_overlay ?? "");
    setIsHalted(settingsData.agents_halted);
    setAutoApprove(settingsData.policies.auto_approve_low_risk_patches);
    setManualDbReview(settingsData.policies.require_manual_review_for_database_changes);
    setCriticalAlerts(settingsData.policies.alert_on_critical_failures);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      void load().catch((err) => setError(err instanceof Error ? err.message : "Failed to load settings"));
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const handleConnectRepo = async () => {
    if (!repoUrl.trim()) return;
    setIsConnectingRepo(true);
    setRepoConnectError(null);
    try {
      await api.connectRepo(repoUrl);
      setRepoUrl("");
      await load();
    } catch (err) {
      setRepoConnectError(err instanceof Error ? err.message : "Failed to connect repository");
    } finally {
      setIsConnectingRepo(false);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    try {
      const next = await api.updateSettings({
        agents_halted: isHalted,
        github_token: githubToken || undefined,
        llm_provider: llmProvider,
        llm_api_key: llmApiKey || undefined,
        llm_model: llmModel,
        llm_max_tokens: maxTokens,
        llm_temperature: temperature,
        prompt_overlay: promptOverlay,
        auto_approve_low_risk_patches: autoApprove,
        require_manual_review_for_database_changes: manualDbReview,
        alert_on_critical_failures: criticalAlerts,
      });
      setSettings(next);
      await load();
      setShowSavedToast(true);
      setTimeout(() => setShowSavedToast(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="bg-[#fafafa] min-h-screen p-10 font-sans text-gray-900 flex flex-col">
      <div className="max-w-[1000px] mx-auto w-full flex-1 flex flex-col">
        <div className="flex justify-between items-center mb-10 border-b border-gray-200 pb-6 shadow-sm">
          <div>
            <h1 className="text-3xl font-serif font-bold text-black tracking-tight">System Configuration</h1>
            <p className="text-sm text-gray-500 mt-2">Manage your autonomous agents, integrations, and operational policies</p>
          </div>
          <div className="flex items-center gap-4">
            {showSavedToast && (
              <span className="text-sm font-bold text-green-600 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Saved!
              </span>
            )}
            <button onClick={handleSave} disabled={isSaving} className="flex items-center gap-2 bg-[#1a1a1a] text-white px-6 py-2.5 rounded-lg text-sm font-bold tracking-wide hover:bg-black transition-colors shadow-md disabled:bg-gray-400">
              <Save className="w-4 h-4" />
              {isSaving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </div>

        {error && <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">{error}</div>}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="md:col-span-1 space-y-2">
            <NavButton active={activeTab === "integrations"} onClick={() => setActiveTab("integrations")} title="Integrations" subtitle="GitHub, Webhooks, Auth" />
            <NavButton active={activeTab === "reasoner"} onClick={() => setActiveTab("reasoner")} title="AI Reasoner Settings" subtitle="Provider, model, prompts" />
            <NavButton active={activeTab === "policies"} onClick={() => setActiveTab("policies")} title="Deployment Policies" subtitle="Operational guardrails" />
          </div>

          <div className="md:col-span-2 space-y-8">
            {activeTab === "integrations" && (
              <>
                <section className="bg-white rounded-2xl shadow-[0_4px_20px_-10px_rgba(0,0,0,0.05)] border border-gray-100 overflow-hidden">
                  <div className="px-6 py-5 border-b border-gray-100 bg-gray-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-[#ff6b00]/10 flex items-center justify-center text-[#ff6b00]"><Activity className="w-4 h-4" /></div>
                      <div>
                        <h2 className="text-base font-bold text-gray-900">Monitored Repositories</h2>
                        <p className="text-[12px] text-gray-500 font-medium">Repositories with backend-tracked webhook configuration</p>
                      </div>
                    </div>
                  </div>
                  <div className="p-6 space-y-6">
                    <div className="flex flex-col sm:flex-row gap-4">
                      <input
                        type="text"
                        value={repoUrl}
                        onChange={(event) => setRepoUrl(event.target.value)}
                        placeholder="https://github.com/owner/repo"
                        className="flex-1 px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium text-gray-900 placeholder-gray-400 focus:outline-none focus:border-black focus:ring-1 focus:ring-black transition-all"
                      />
                      <button onClick={handleConnectRepo} disabled={isConnectingRepo || !repoUrl.trim()} className="flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-[13px] font-bold text-white bg-[#ff6b00] hover:bg-[#e66000] disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm whitespace-nowrap">
                        {isConnectingRepo ? "Connecting..." : "1-Click Connect"}
                      </button>
                    </div>
                    {repoConnectError && <div className="text-xs font-medium text-red-500 flex items-center gap-1.5 p-3 bg-red-50 rounded-lg border border-red-100"><ShieldAlert className="w-4 h-4" />{repoConnectError}</div>}
                    <div className="space-y-3">
                      {integrations?.github.monitored_repositories.length ? integrations.github.monitored_repositories.map((repo) => (
                        <div key={repo.repo_url} className="rounded-xl border border-gray-200 px-4 py-3 flex items-center justify-between">
                          <div>
                            <div className="text-sm font-bold text-gray-900">{repo.owner && repo.name ? `${repo.owner}/${repo.name}` : repo.repo_url}</div>
                            <div className="text-[12px] text-gray-500">{repo.repo_url}</div>
                          </div>
                          <div className="text-[11px] font-bold uppercase tracking-widest text-green-600">Webhook Ready</div>
                        </div>
                      )) : <div className="text-sm text-gray-500">No monitored repositories have been recorded yet.</div>}
                    </div>
                  </div>
                </section>

                <section className="bg-white rounded-2xl shadow-[0_4px_20px_-10px_rgba(0,0,0,0.05)] border border-gray-100 overflow-hidden">
                  <div className="px-6 py-5 border-b border-gray-100 bg-gray-50/50 flex items-center gap-3">
                    <Github className="w-5 h-5 text-gray-700" />
                    <h2 className="text-base font-bold text-gray-900">Version Control Integrations</h2>
                  </div>
                  <div className="p-6 space-y-4">
                    <div>
                      <label className="text-[13px] font-bold text-gray-700 tracking-wide">GitHub Access Token</label>
                      <input type="password" value={githubToken} onChange={(event) => setGithubToken(event.target.value)} placeholder={settings?.github.token_masked || "No token configured"} className="mt-2 w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium text-gray-900 placeholder-gray-400 focus:outline-none focus:border-black focus:ring-1 focus:ring-black transition-all" />
                    </div>
                    <div className="text-[12px] text-gray-500">
                      Backend connection: <span className="font-bold text-gray-700">{settings?.github.connected ? settings.github.username || "Connected" : "Not connected"}</span>
                    </div>
                  </div>
                </section>

                <section className={`rounded-2xl border overflow-hidden transition-colors ${isHalted ? "bg-red-50 border-red-200" : "bg-red-50/30 border-red-100"}`}>
                  <div className={`px-6 py-5 border-b flex items-center gap-3 transition-colors ${isHalted ? "border-red-200 bg-red-100/50" : "border-red-100 bg-red-50/50"}`}>
                    <ShieldAlert className="w-5 h-5 text-red-600" />
                    <h2 className="text-base font-bold text-red-900">Danger Zone</h2>
                  </div>
                  <div className="p-6 flex items-center justify-between">
                    <div>
                      <div className="text-sm font-bold text-gray-900">{isHalted ? "Agents Currently Halted" : "Halt All Autonomous Activity"}</div>
                      <div className="text-[12px] font-medium text-gray-500 mt-1">{isHalted ? "Agents will not detect or resolve incidents until resumed." : "Instantly pauses the active autonomous pipeline."}</div>
                    </div>
                    <button onClick={() => setIsHalted((value) => !value)} className={`px-5 py-2.5 rounded-lg text-[13px] font-bold tracking-wide shadow-sm transition-colors ${isHalted ? "bg-green-500 text-white hover:bg-green-600" : "bg-red-50 text-red-600 border border-red-200 hover:bg-red-100"}`}>
                      {isHalted ? "Resume Agents" : "Halt Agents"}
                    </button>
                  </div>
                </section>
              </>
            )}

            {activeTab === "reasoner" && (
              <>
                <section className="bg-white rounded-2xl shadow-[0_4px_20px_-10px_rgba(0,0,0,0.05)] border border-gray-100 overflow-hidden">
                  <div className="px-6 py-5 border-b border-gray-100 bg-gray-50/50 flex items-center gap-3">
                    <BrainCircuit className="w-5 h-5 text-gray-700" />
                    <h2 className="text-base font-bold text-gray-900">AI Model Configuration</h2>
                  </div>
                  <div className="p-6 space-y-6">
                    <FormField label="Provider">
                      <input value={llmProvider} onChange={(event) => setLlmProvider(event.target.value)} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium text-gray-900 focus:outline-none focus:border-black focus:ring-1 focus:ring-black transition-all" />
                    </FormField>
                    <FormField label="Model">
                      <input value={llmModel} onChange={(event) => setLlmModel(event.target.value)} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium text-gray-900 focus:outline-none focus:border-black focus:ring-1 focus:ring-black transition-all" />
                    </FormField>
                    <FormField label="LLM Provider API Key">
                      <input type="password" value={llmApiKey} onChange={(event) => setLlmApiKey(event.target.value)} placeholder={settings?.llm.api_key_masked || "No API key configured"} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium text-gray-900 placeholder-gray-400 focus:outline-none focus:border-black focus:ring-1 focus:ring-black transition-all" />
                    </FormField>
                    <FormField label="Context Window Limit (Tokens)">
                      <input type="number" value={maxTokens} onChange={(event) => setMaxTokens(Number(event.target.value))} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium text-gray-900 focus:outline-none focus:border-black transition-all" />
                    </FormField>
                    <FormField label="Temperature">
                      <input type="number" step="0.1" min="0" max="2" value={temperature} onChange={(event) => setTemperature(Number(event.target.value))} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium text-gray-900 focus:outline-none focus:border-black transition-all" />
                    </FormField>
                  </div>
                </section>

                <section className="bg-white rounded-2xl shadow-[0_4px_20px_-10px_rgba(0,0,0,0.05)] border border-gray-100 overflow-hidden">
                  <div className="px-6 py-5 border-b border-gray-100 bg-gray-50/50 flex items-center gap-3">
                    <Sliders className="w-5 h-5 text-gray-700" />
                    <h2 className="text-base font-bold text-gray-900">Custom Instructions</h2>
                  </div>
                  <div className="p-6">
                    <FormField label="Base System Prompt Overlay">
                      <textarea rows={5} value={promptOverlay} onChange={(event) => setPromptOverlay(event.target.value)} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium text-gray-700 focus:outline-none focus:border-black focus:ring-1 focus:ring-black transition-all resize-none font-mono" />
                    </FormField>
                  </div>
                </section>
              </>
            )}

            {activeTab === "policies" && (
              <section className="bg-white rounded-2xl shadow-[0_4px_20px_-10px_rgba(0,0,0,0.05)] border border-gray-100 overflow-hidden">
                <div className="px-6 py-5 border-b border-gray-100 bg-gray-50/50 flex items-center gap-3">
                  <Target className="w-5 h-5 text-gray-700" />
                  <h2 className="text-base font-bold text-gray-900">Pipeline Overrides</h2>
                </div>
                <div className="p-6 space-y-6">
                  <ToggleRow label="Auto-Approve Low Risk Patches" description="Stored backend policy for low-risk automated approvals." checked={autoApprove} onChange={setAutoApprove} />
                  <ToggleRow label="Require Manual Code Review on Database Alterations" description="Stored backend policy for database-sensitive changes." checked={manualDbReview} onChange={setManualDbReview} />
                  <ToggleRow label="Alert on Critical Failures" description="Stored backend policy for critical remediation failures." checked={criticalAlerts} onChange={setCriticalAlerts} />
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function NavButton({ active, onClick, title, subtitle }: { active: boolean; onClick: () => void; title: string; subtitle: string }) {
  return (
    <button onClick={onClick} className={`w-full text-left px-4 py-3 rounded-xl flex flex-col transition-all ${active ? "bg-white border border-gray-200 shadow-sm text-black" : "text-gray-600 hover:bg-gray-100 hover:text-black border border-transparent"}`}>
      <span className="text-sm font-bold">{title}</span>
      <span className="text-[11px] font-medium text-gray-400 font-sans tracking-wide mt-0.5">{subtitle}</span>
    </button>
  );
}

function FormField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <label className="text-[13px] font-bold text-gray-700 tracking-wide">{label}</label>
      {children}
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-3 cursor-pointer group">
      <div className="relative flex items-start pt-0.5">
        <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="peer w-5 h-5 appearance-none rounded border-2 border-gray-300 checked:bg-black checked:border-black transition-colors" />
        <CheckCircle2 className="w-4 h-4 text-white absolute left-0.5 top-1 pointer-events-none opacity-0 peer-checked:opacity-100" />
      </div>
      <div>
        <div className="text-[14px] font-bold text-gray-900 group-hover:text-black">{label}</div>
        <div className="text-[12px] font-medium text-gray-500 mt-0.5">{description}</div>
      </div>
    </label>
  );
}
