"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import {
  BrainCircuit,
  CheckCircle2,
  Github,
  GitFork,
  Lock,
  Save,
  ShieldAlert,
  Sliders,
  Target,
  Unplug,
} from "lucide-react";

import { createClient } from "@/lib/supabase/client";
import { api } from "@/lib/api";
import type { SettingsResponse } from "@/lib/types";

interface GithubRepo {
  id: number;
  full_name: string;
  html_url: string;
  description: string | null;
  private: boolean;
  updated_at: string;
}

export default function Settings() {
  const [activeTab, setActiveTab] = useState<"integrations" | "reasoner" | "policies">("integrations");
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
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
  const [isSaving, setIsSaving] = useState(false);
  const [showSavedToast, setShowSavedToast] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [repoScope, setRepoScope] = useState<"none" | "all" | "specific">("none");
  const [repos, setRepos] = useState<GithubRepo[]>([]);
  const [reposLoading, setReposLoading] = useState(false);
  const [reposError, setReposError] = useState<string | null>(null);
  const [specificRepoInput, setSpecificRepoInput] = useState("");
  const [specificRepos, setSpecificRepos] = useState<GithubRepo[]>([]);
  const [searchingRepo, setSearchingRepo] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);

  const load = async () => {
    const settingsData = await api.getSettings();
    setSettings(settingsData);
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
      void load().catch((err) =>
        setError(err instanceof Error ? err.message : "Failed to load settings")
      );
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const handleConnectGithub = async () => {
    try {
      const supabase = createClient();
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "github",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=/settings`,
          scopes: "repo read:user",
        },
      });
      if (oauthError) throw oauthError;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start GitHub OAuth");
    }
  };

  const handleDisconnect = async () => {
    setIsDisconnecting(true);
    try {
      await api.disconnectGithub();
      setRepoScope("none");
      setRepos([]);
      setSpecificRepos([]);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to disconnect GitHub");
    } finally {
      setIsDisconnecting(false);
    }
  };

  const fetchAllRepos = async () => {
    setReposLoading(true);
    setReposError(null);
    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.provider_token;
      if (!token) throw new Error("No GitHub token found. Please reconnect GitHub.");
      const resp = await fetch("https://api.github.com/user/repos?per_page=100&sort=updated", {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github.v3+json",
        },
      });
      if (!resp.ok) throw new Error(`GitHub API error: ${resp.status}`);
      const data = (await resp.json()) as GithubRepo[];
      setRepos(data);
    } catch (err) {
      setReposError(err instanceof Error ? err.message : "Failed to fetch repositories");
    } finally {
      setReposLoading(false);
    }
  };

  const handleScopeChange = async (scope: "all" | "specific") => {
    setRepoScope(scope);
    setSpecificRepos([]);
    setSpecificRepoInput("");
    setReposError(null);
    if (scope === "all") await fetchAllRepos();
  };

  const handleSearchSpecificRepo = async () => {
    if (!specificRepoInput.trim()) return;
    setSearchingRepo(true);
    setReposError(null);
    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.provider_token;
      const input = specificRepoInput.trim().replace("https://github.com/", "");
      const resp = await fetch(`https://api.github.com/repos/${input}`, {
        headers: token
          ? { Authorization: `Bearer ${token}`, Accept: "application/vnd.github.v3+json" }
          : { Accept: "application/vnd.github.v3+json" },
      });
      if (!resp.ok) throw new Error(`Repository "${input}" not found or not accessible.`);
      const repo = (await resp.json()) as GithubRepo;
      setSpecificRepos((prev) => {
        if (prev.find((r) => r.id === repo.id)) return prev;
        return [...prev, repo];
      });
      setSpecificRepoInput("");
    } catch (err) {
      setReposError(err instanceof Error ? err.message : "Failed to find repository");
    } finally {
      setSearchingRepo(false);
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

  const isConnected = settings?.github.connected ?? false;
  const displayRepos = repoScope === "all" ? repos : specificRepos;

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
            <NavButton active={activeTab === "integrations"} onClick={() => setActiveTab("integrations")} title="Integrations" subtitle="GitHub, Auth" />
            <NavButton active={activeTab === "reasoner"} onClick={() => setActiveTab("reasoner")} title="AI Reasoner Settings" subtitle="Provider, model, prompts" />
            <NavButton active={activeTab === "policies"} onClick={() => setActiveTab("policies")} title="Deployment Policies" subtitle="Operational guardrails" />
          </div>

          <div className="md:col-span-2 space-y-8">
            {activeTab === "integrations" && (
              <>
                <section className="bg-white rounded-2xl shadow-[0_4px_20px_-10px_rgba(0,0,0,0.05)] border border-gray-100 overflow-hidden">
                  <div className="px-6 py-5 border-b border-gray-100 bg-gray-50/50 flex items-center gap-3">
                    <Github className="w-5 h-5 text-gray-700" />
                    <h2 className="text-base font-bold text-gray-900">GitHub Integration</h2>
                  </div>
                  <div className="p-6 space-y-5">
                    {!isConnected && (
                      <div className="flex flex-col items-center gap-4 py-6">
                        <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center">
                          <Github className="w-8 h-8 text-gray-400" />
                        </div>
                        <div className="text-center">
                          <p className="text-sm font-bold text-gray-800">Connect your GitHub account</p>
                          <p className="text-[12px] text-gray-500 mt-1">Authorize NeverDown to access your repositories via GitHub OAuth.</p>
                        </div>
                        <button onClick={handleConnectGithub} className="flex items-center gap-2 bg-[#1a1a1a] text-white px-6 py-2.5 rounded-lg text-sm font-bold tracking-wide hover:bg-black transition-colors shadow-md">
                          <Github className="w-4 h-4" />
                          Connect with GitHub
                        </button>
                      </div>
                    )}

                    {isConnected && (
                      <div className="space-y-5">
                        <div className="flex items-center justify-between rounded-xl border border-green-200 bg-green-50 px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-2.5 h-2.5 rounded-full bg-green-500 animate-pulse" />
                            <div>
                              <p className="text-sm font-bold text-green-800">Connected as <span className="text-green-900">{settings?.github.username ?? "GitHub User"}</span></p>
                              <p className="text-[11px] text-green-600">GitHub OAuth active</p>
                            </div>
                          </div>
                          <button onClick={handleDisconnect} disabled={isDisconnecting} className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] font-bold text-red-600 border border-red-200 bg-white hover:bg-red-50 transition-colors disabled:opacity-50">
                            <Unplug className="w-3.5 h-3.5" />
                            {isDisconnecting ? "Disconnecting..." : "Disconnect"}
                          </button>
                        </div>

                        <div>
                          <p className="text-[13px] font-bold text-gray-700 mb-3">Which repositories should NeverDown monitor?</p>
                          <div className="grid grid-cols-2 gap-3">
                            <button onClick={() => void handleScopeChange("all")} className={`flex flex-col items-start gap-1.5 p-4 rounded-xl border-2 transition-all text-left ${repoScope === "all" ? "border-black bg-black text-white" : "border-gray-200 bg-white text-gray-700 hover:border-gray-400"}`}>
                              <GitFork className={`w-5 h-5 ${repoScope === "all" ? "text-[#ff6b00]" : "text-gray-400"}`} />
                              <span className="text-sm font-bold">All Repositories</span>
                              <span className={`text-[11px] leading-relaxed ${repoScope === "all" ? "text-gray-300" : "text-gray-400"}`}>Monitor every repo in your account</span>
                            </button>
                            <button onClick={() => void handleScopeChange("specific")} className={`flex flex-col items-start gap-1.5 p-4 rounded-xl border-2 transition-all text-left ${repoScope === "specific" ? "border-black bg-black text-white" : "border-gray-200 bg-white text-gray-700 hover:border-gray-400"}`}>
                              <Lock className={`w-5 h-5 ${repoScope === "specific" ? "text-[#ff6b00]" : "text-gray-400"}`} />
                              <span className="text-sm font-bold">Specific Repository</span>
                              <span className={`text-[11px] leading-relaxed ${repoScope === "specific" ? "text-gray-300" : "text-gray-400"}`}>Choose one or more repos manually</span>
                            </button>
                          </div>
                        </div>

                        {repoScope === "specific" && (
                          <div className="flex gap-3">
                            <input
                              type="text"
                              value={specificRepoInput}
                              onChange={(e) => setSpecificRepoInput(e.target.value)}
                              onKeyDown={(e) => { if (e.key === "Enter") void handleSearchSpecificRepo(); }}
                              placeholder="owner/repo  or  https://github.com/owner/repo"
                              className="flex-1 px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium text-gray-900 placeholder-gray-400 focus:outline-none focus:border-black focus:ring-1 focus:ring-black transition-all"
                            />
                            <button onClick={() => void handleSearchSpecificRepo()} disabled={searchingRepo || !specificRepoInput.trim()} className="px-5 py-3 rounded-xl text-[13px] font-bold text-white bg-[#ff6b00] hover:bg-[#e66000] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap">
                              {searchingRepo ? "Searching..." : "Add Repo"}
                            </button>
                          </div>
                        )}

                        {reposError && (
                          <div className="text-xs font-medium text-red-500 flex items-center gap-1.5 p-3 bg-red-50 rounded-lg border border-red-100">
                            <ShieldAlert className="w-4 h-4 flex-shrink-0" />
                            {reposError}
                          </div>
                        )}

                        {repoScope !== "none" && (repoScope === "all" || specificRepos.length > 0) && (
                          <div>
                            <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-3">
                              {repoScope === "all" ? `${repos.length} Repositories` : `${specificRepos.length} Selected`}
                            </p>
                            {reposLoading ? (
                              <div className="flex items-center gap-2 text-sm text-gray-500 py-8 justify-center">
                                <div className="w-4 h-4 border-2 border-gray-300 border-t-black rounded-full animate-spin" />
                                Fetching repositories...
                              </div>
                            ) : (
                              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                                {displayRepos.map((repo) => (
                                  <div key={repo.id} className="flex items-center justify-between rounded-xl border border-gray-100 bg-gray-50/60 px-4 py-3 hover:bg-white hover:border-gray-200 transition-all">
                                    <div className="flex items-center gap-3 min-w-0">
                                      <Github className="w-4 h-4 text-gray-400 flex-shrink-0" />
                                      <div className="min-w-0">
                                        <a href={repo.html_url} target="_blank" rel="noreferrer" className="text-sm font-bold text-gray-900 hover:text-[#ff6b00] transition-colors truncate block">{repo.full_name}</a>
                                        {repo.description && <p className="text-[11px] text-gray-400 truncate mt-0.5">{repo.description}</p>}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2 flex-shrink-0 ml-3">
                                      {repo.private && <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400 border border-gray-200 rounded-full px-2 py-0.5">Private</span>}
                                      <div className="w-5 h-5 rounded-full bg-green-100 flex items-center justify-center">
                                        <CheckCircle2 className="w-3.5 h-3.5 text-green-600" />
                                      </div>
                                      {repoScope === "specific" && (
                                        <button onClick={() => setSpecificRepos((prev) => prev.filter((r) => r.id !== repo.id))} className="text-[10px] font-bold text-red-400 hover:text-red-600 transition-colors ml-1">
                                          Remove
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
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
                    <button onClick={() => setIsHalted((v) => !v)} className={`px-5 py-2.5 rounded-lg text-[13px] font-bold tracking-wide shadow-sm transition-colors ${isHalted ? "bg-green-500 text-white hover:bg-green-600" : "bg-red-50 text-red-600 border border-red-200 hover:bg-red-100"}`}>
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
                    <FormField label="Provider"><input value={llmProvider} onChange={(e) => setLlmProvider(e.target.value)} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium text-gray-900 focus:outline-none focus:border-black focus:ring-1 focus:ring-black transition-all" /></FormField>
                    <FormField label="Model"><input value={llmModel} onChange={(e) => setLlmModel(e.target.value)} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium text-gray-900 focus:outline-none focus:border-black focus:ring-1 focus:ring-black transition-all" /></FormField>
                    <FormField label="LLM Provider API Key"><input type="password" value={llmApiKey} onChange={(e) => setLlmApiKey(e.target.value)} placeholder={settings?.llm.api_key_masked || "No API key configured"} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium text-gray-900 placeholder-gray-400 focus:outline-none focus:border-black focus:ring-1 focus:ring-black transition-all" /></FormField>
                    <FormField label="Context Window Limit (Tokens)"><input type="number" value={maxTokens} onChange={(e) => setMaxTokens(Number(e.target.value))} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium text-gray-900 focus:outline-none focus:border-black transition-all" /></FormField>
                    <FormField label="Temperature"><input type="number" step="0.1" min="0" max="2" value={temperature} onChange={(e) => setTemperature(Number(e.target.value))} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium text-gray-900 focus:outline-none focus:border-black transition-all" /></FormField>
                  </div>
                </section>
                <section className="bg-white rounded-2xl shadow-[0_4px_20px_-10px_rgba(0,0,0,0.05)] border border-gray-100 overflow-hidden">
                  <div className="px-6 py-5 border-b border-gray-100 bg-gray-50/50 flex items-center gap-3">
                    <Sliders className="w-5 h-5 text-gray-700" />
                    <h2 className="text-base font-bold text-gray-900">Custom Instructions</h2>
                  </div>
                  <div className="p-6">
                    <FormField label="Base System Prompt Overlay"><textarea rows={5} value={promptOverlay} onChange={(e) => setPromptOverlay(e.target.value)} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium text-gray-700 focus:outline-none focus:border-black focus:ring-1 focus:ring-black transition-all resize-none font-mono" /></FormField>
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

function ToggleRow({ label, description, checked, onChange }: { label: string; description: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex items-start gap-3 cursor-pointer group">
      <div className="relative flex items-start pt-0.5">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer w-5 h-5 appearance-none rounded border-2 border-gray-300 checked:bg-black checked:border-black transition-colors" />
        <CheckCircle2 className="w-4 h-4 text-white absolute left-0.5 top-1 pointer-events-none opacity-0 peer-checked:opacity-100" />
      </div>
      <div>
        <div className="text-[14px] font-bold text-gray-900 group-hover:text-black">{label}</div>
        <div className="text-[12px] font-medium text-gray-500 mt-0.5">{description}</div>
      </div>
    </label>
  );
}
