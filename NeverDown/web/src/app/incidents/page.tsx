"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUpDown, Filter, Search } from "lucide-react";
import { useRouter } from "next/navigation";

import { api } from "@/lib/api";
import { formatDurationLabel, getElapsedSeconds } from "@/lib/time";
import { getStatusBadgeClass, INCIDENT_STATUS_LABELS, INCIDENT_STATUS_ORDER } from "@/lib/status";
import type { IncidentStatus, IncidentSummary, IntegrationsStatusResponse } from "@/lib/types";

const PAGE_SIZE = 10;

type SortOrder = "newest" | "oldest";

export default function IncidentHistory() {
  const router = useRouter();
  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationsStatusResponse | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | IncidentStatus>("all");
  const [sortOrder, setSortOrder] = useState<SortOrder>("newest");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const [incidentData, integrationsData] = await Promise.all([
          api.listIncidents({ limit: 100 }),
          api.getIntegrationsStatus(),
        ]);
        setIncidents(incidentData);
        setIntegrations(integrationsData);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load incidents");
      } finally {
        setLoading(false);
      }
    };

    load();
    const interval = setInterval(load, 5000);
    return () => clearInterval(interval);
  }, []);

  const filteredIncidents = useMemo(() => {
    const filtered = incidents.filter((incident) => {
      const matchesSearch =
        incident.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
        incident.id.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesStatus = statusFilter === "all" || incident.status === statusFilter;
      return matchesSearch && matchesStatus;
    });

    filtered.sort((a, b) => {
      const aTime = new Date(a.created_at).getTime();
      const bTime = new Date(b.created_at).getTime();
      return sortOrder === "newest" ? bTime - aTime : aTime - bTime;
    });

    return filtered;
  }, [incidents, searchTerm, sortOrder, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredIncidents.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageIncidents = filteredIncidents.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const visibleStatuses = INCIDENT_STATUS_ORDER.filter((status) => incidents.some((incident) => incident.status === status));

  const connectionLabel = integrations?.github.connected
    ? integrations.github.username
      ? `Connected: ${integrations.github.username}`
      : "GitHub Connected"
    : "GitHub Not Connected";

  return (
    <div className="bg-[#fafafa] min-h-screen p-10 font-sans text-gray-900 flex flex-col">
      <div className="max-w-[1200px] w-full mx-auto flex-1 flex flex-col">
        <div className="flex justify-between items-center mb-10 border-b border-gray-200 pb-6 shadow-sm">
          <div>
            <h1 className="text-3xl font-serif font-bold text-black tracking-tight">Incident Management History</h1>
            <p className="text-sm text-gray-500 mt-2">Audit log and historical records of all autonomous interventions.</p>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 bg-green-50 border border-green-200 px-4 py-2 rounded-full shadow-sm">
              <div className={`w-2 h-2 rounded-full ${integrations?.github.connected ? "bg-green-500" : "bg-gray-400"}`}></div>
              <span className="text-[11px] font-extrabold text-green-700 tracking-[0.1em] uppercase">{connectionLabel}</span>
            </div>
          </div>
        </div>

        {error && <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">{error}</div>}

        <div className="flex gap-4 mb-8">
          <div className="relative flex-1 max-w-xl">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search incidents by ID or Title..."
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              className="w-full pl-11 pr-4 py-3 bg-white border border-gray-200 rounded-xl text-sm text-black placeholder-gray-400 focus:outline-none focus:border-black focus:ring-1 focus:ring-black shadow-sm transition-all"
            />
          </div>

          <div className="relative">
            <select
              className="appearance-none pl-11 pr-10 py-3 bg-white border border-gray-200 rounded-xl text-sm font-semibold text-gray-600 focus:outline-none cursor-pointer hover:border-gray-300 shadow-sm transition-all"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as "all" | IncidentStatus)}
            >
              <option value="all">Filter: All</option>
              {visibleStatuses.map((status) => (
                <option key={status} value={status}>{INCIDENT_STATUS_LABELS[status]}</option>
              ))}
            </select>
            <Filter className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
          </div>

          <div className="relative">
            <select
              className="appearance-none pl-11 pr-10 py-3 bg-white border border-gray-200 rounded-xl text-sm font-semibold text-gray-600 focus:outline-none cursor-pointer hover:border-gray-300 shadow-sm transition-all"
              value={sortOrder}
              onChange={(event) => setSortOrder(event.target.value as SortOrder)}
            >
              <option value="newest">Sort: Newest</option>
              <option value="oldest">Sort: Oldest</option>
            </select>
            <ArrowUpDown className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
          </div>
        </div>

        <div className="flex-1 bg-white rounded-2xl shadow-[0_4px_20px_-10px_rgba(0,0,0,0.05)] border border-gray-100 flex flex-col overflow-hidden">
          <div className="overflow-auto flex-1 p-1">
            <table className="w-full text-left text-sm">
              <thead className="bg-white">
                <tr className="text-[10px] text-gray-400 font-bold uppercase tracking-widest border-b border-gray-100/60 sticky top-0 bg-white z-10 shadow-[0_1px_0_0_rgba(0,0,0,0.05)]">
                  <th className="px-6 py-5 font-bold">ID</th>
                  <th className="px-6 py-5 font-bold">Title</th>
                  <th className="px-6 py-5 font-bold">Status</th>
                  <th className="px-6 py-5 font-bold">Created</th>
                  <th className="px-6 py-5 font-bold text-right">Fix Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {loading ? (
                  <tr><td colSpan={5} className="px-6 py-16 text-center text-gray-500">Loading incidents...</td></tr>
                ) : pageIncidents.length === 0 ? (
                  <tr><td colSpan={5} className="px-6 py-16 text-center text-gray-500">No incidents found matching your criteria.</td></tr>
                ) : (
                  pageIncidents.map((incident) => {
                    const resolvedSeconds =
                      incident.status === "resolved" || incident.status === "completed"
                        ? getElapsedSeconds(incident.created_at, incident.updated_at)
                        : null;
                    return (
                      <tr
                        key={incident.id}
                        onClick={() => router.push(`/dashboard/incident/${incident.id}`)}
                        className="hover:bg-gray-50/70 transition-colors group cursor-pointer"
                      >
                        <td className="px-6 py-6 font-mono text-[13px] text-gray-500 group-hover:text-black transition-colors align-top">{incident.id.slice(0, 8).toUpperCase()}</td>
                        <td className="px-6 py-6 font-medium text-gray-800 pr-12 leading-relaxed align-top">{incident.title}</td>
                        <td className="px-6 py-6 align-top">
                          <span className={`px-2.5 py-1 text-[10px] font-extrabold tracking-[0.1em] uppercase rounded-full border ${getStatusBadgeClass(incident.status)}`}>
                            {INCIDENT_STATUS_LABELS[incident.status]}
                          </span>
                        </td>
                        <td className="px-6 py-6 text-[13px] font-medium text-gray-400 align-top">
                          {new Date(incident.created_at).toLocaleString(undefined, {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </td>
                        <td className="px-6 py-6 text-right text-[13px] font-medium text-gray-400 align-top">
                          {incident.status === "resolved" || incident.status === "completed"
                            ? formatDurationLabel(resolvedSeconds)
                            : "Unavailable"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="px-6 py-4 border-t border-gray-100 bg-[#fafafa]/50 flex justify-between items-center rounded-b-2xl">
            <span className="text-[13px] font-medium text-gray-500">
              Showing <span className="text-black font-extrabold">{pageIncidents.length}</span> of <span className="text-black font-extrabold">{filteredIncidents.length}</span> filtered incidents
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => setPage((value) => Math.max(1, value - 1))}
                disabled={currentPage === 1}
                className="px-4 py-2 text-[13px] font-bold bg-white border border-gray-200 rounded-lg text-gray-600 hover:text-black hover:border-gray-300 shadow-sm transition-all disabled:opacity-50"
              >
                Previous
              </button>
              <button
                onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
                disabled={currentPage === totalPages}
                className="px-4 py-2 text-[13px] font-bold bg-white border border-gray-200 rounded-lg text-gray-600 hover:text-black hover:border-gray-300 shadow-sm transition-all disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
