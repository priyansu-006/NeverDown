"use client";

import { useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Check, Copy, Terminal } from "lucide-react";

interface AgentTerminalProps {
  logs: string[];
  diff?: string | null;
  isLive?: boolean;
}

export default function AgentTerminal({ logs, diff, isLive = false }: AgentTerminalProps) {
  const [copied, setCopied] = useState(false);
  const logsEndRef = useRef<HTMLDivElement>(null);

  const parsedLogs = useMemo(
    () =>
      logs.map((log) => ({
        timestamp: log.match(/\[([^\]]+)\]/)?.[1] ?? "",
        message: log.replace(/\[[^\]]+\]\s*/, ""),
      })),
    [logs]
  );

  const copyToClipboard = () => {
    navigator.clipboard.writeText(logs.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-border overflow-hidden bg-black/50">
        <div className="flex items-center justify-between px-4 py-2 bg-border/50 border-b border-border">
          <div className="flex items-center gap-2">
            <div className="flex gap-1.5">
              <div className="w-3 h-3 rounded-full bg-red-500/50" />
              <div className="w-3 h-3 rounded-full bg-yellow-500/50" />
              <div className="w-3 h-3 rounded-full bg-green-500/50" />
            </div>
            <span className="text-xs font-mono text-gray-500 ml-2">
              {isLive ? <span className="flex items-center gap-2"><Terminal className="w-3 h-3" />Live Pipeline Output</span> : "Agent Intelligence Console"}
            </span>
          </div>
          <button onClick={copyToClipboard} className="p-1.5 hover:bg-primary/10 rounded transition-colors group">
            {copied ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4 text-gray-500 group-hover:text-primary" />}
          </button>
        </div>

        <div className="p-4 h-64 overflow-y-auto font-mono text-xs space-y-1">
          {parsedLogs.length === 0 ? (
            <div className="text-gray-500">{isLive ? "No live pipeline output yet." : "No execution logs available."}</div>
          ) : (
            parsedLogs.map((log, index) => (
              <motion.div key={`${log.timestamp}-${index}`} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className="flex gap-3">
                <span className="text-gray-600">{log.timestamp ? `[${log.timestamp}]` : "[log]"}</span>
                <span className="text-gray-300">{log.message}</span>
              </motion.div>
            ))
          )}
          <div ref={logsEndRef} />
        </div>
      </div>

      <div className="rounded-lg border border-border overflow-hidden bg-black/50">
        <div className="px-4 py-2 bg-border/50 border-b border-border">
          <span className="text-xs font-mono text-gray-500">Generated Patch (Unified Diff)</span>
        </div>
        <div className="p-4 font-mono text-xs overflow-x-auto max-h-64 overflow-y-auto">
          {diff ? (
            <pre className="text-gray-400">
              {diff.split("\n").map((line, index) => (
                <div
                  key={index}
                  className={
                    line.startsWith("+") && !line.startsWith("+++")
                      ? "bg-green-500/10 text-green-400"
                      : line.startsWith("-") && !line.startsWith("---")
                        ? "bg-red-500/10 text-red-400"
                        : line.startsWith("@@")
                          ? "text-cyan-400"
                          : ""
                  }
                >
                  {line}
                </div>
              ))}
            </pre>
          ) : (
            <div className="text-gray-500">No patch diff available yet.</div>
          )}
        </div>
      </div>
    </div>
  );
}
