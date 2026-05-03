"use client";

import { motion } from "framer-motion";
import { CheckCircle2, AlertTriangle, Loader2, Copy, Trash } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCitationHtml, type CitationStyle } from "@/lib/citation-format";
import type { CitationRecord, CitationStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

interface AuditTableProps {
  citations: CitationRecord[];
  style: CitationStyle;
  onCopy: (citation: CitationRecord) => void;
  onDelete: (id: string) => void;
}

const StatusFlip = ({ status, score }: { status: CitationStatus; score?: number }) => {
  const isScanning = status === "Scanning...";
  const isVerified = status === "VERIFIED" || (score !== undefined && score > 0.8);
  const isFlagged = status === "FLAGGED" || (score !== undefined && score < 0.3);
  const isWarning = status === "UNVERIFIED" || status === "PARTIAL_MATCH" || status === "PATTERN_MATCH" || (score !== undefined && score >= 0.3 && score <= 0.8);

  let label = "Flagged";
  let colorClass = "bg-red-500/15 text-[#f43f5e] border-red-500/40 glow-sm-rose";
  let icon = <AlertTriangle className="h-3 w-3" />;

  if (isScanning) {
    label = "Scanning";
    colorClass = "bg-indigo-500/10 text-indigo-500 border-indigo-500/30";
    icon = <Loader2 className="h-3 w-3 animate-spin" />;
  } else if (isVerified) {
    label = "Verified";
    colorClass = "bg-emerald-500/15 text-[#10b981] border-emerald-500/40 glow-sm-emerald";
    icon = <CheckCircle2 className="h-3 w-3" />;
  } else if (isWarning) {
    label = status === "UNVERIFIED" ? "Unverified" : status === "PARTIAL_MATCH" ? "Partial" : status === "PATTERN_MATCH" ? "Pattern" : "Warning";
    colorClass = "bg-amber-500/15 text-[#f59e0b] border-amber-500/40 glow-sm-amber";
    icon = <AlertTriangle className="h-3 w-3" />;
  }

  return (
    <div className="relative h-8 w-32 surface-3d">
      <motion.div
        initial={false}
        animate={{ rotateX: 0 }}
        className="h-full w-full"
      >
        <Badge
          className={cn(
            "w-full justify-center gap-1.5 border py-1 font-bold uppercase tracking-wider glow-edge transition-all duration-500",
            colorClass
          )}
        >
          {icon}
          {label}
        </Badge>
      </motion.div>
    </div>
  );
};

const ConfidenceBar = ({ score, status }: { score: number | undefined; status: CitationStatus }) => {
  let displayScore = (score !== undefined ? score * 100 : 0);
  let color = "bg-zinc-500";
  let glow = "";

  if (status === "Scanning...") {
    displayScore = 30;
    color = "bg-indigo-500 animate-pulse";
    glow = "shadow-[0_0_8px_rgba(99,102,241,0.5)]";
  } else if (displayScore > 80) {
    color = "bg-emerald-500";
    glow = "shadow-[0_0_8px_rgba(16,185,129,0.6)]";
  } else if (displayScore < 40) {
    color = "bg-red-500";
    glow = "shadow-[0_0_8px_rgba(239,68,68,0.6)]";
  } else {
    color = "bg-amber-500";
    glow = "shadow-[0_0_8px_rgba(245,158,11,0.5)]";
  }

  return (
    <div className="mt-2 space-y-1">
      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-tighter text-slate-300">
        <span>Trust Integrity</span>
        <span className="text-white">{status === "Scanning..." ? "Scanning" : `${Math.round(displayScore)}%`}</span>
      </div>
      <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-white/20", glow)}>
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${displayScore}%` }}
          className={cn("h-full rounded-full", color)}
          transition={{ duration: 1, ease: "easeOut" }}
        />
      </div>
    </div>
  );
};

export function AuditTable({ citations, style, onCopy, onDelete }: AuditTableProps) {
  return (
    <div className="glass glow-edge rounded-2xl overflow-hidden border-black/5 dark:border-white/10">
      <Table>
        <TableHeader className="bg-white/5 backdrop-blur-md">
          <TableRow className="hover:bg-transparent border-black/5 dark:border-white/5">
            <TableHead className="w-40 text-[10px] font-bold uppercase tracking-widest text-slate-400">Status / Confidence</TableHead>
            <TableHead className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Verification Target</TableHead>
            <TableHead className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Audit Logic / Year</TableHead>
            <TableHead className="text-right text-[10px] font-bold uppercase tracking-widest text-slate-400">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {citations.map((citation, idx) => (
            <motion.tr
              key={citation.id}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: idx * 0.05 }}
              className="group border-black/5 dark:border-white/5 hover:bg-indigo-500/5 transition-colors duration-300"
            >
              <TableCell className="align-top pt-5">
                <StatusFlip status={citation.status} score={citation.metadata?.trust_score} />
                <ConfidenceBar score={citation.metadata?.trust_score} status={citation.status} />
              </TableCell>
              <TableCell className="max-w-[400px]">
                <div className="space-y-1.5 py-2 whitespace-normal break-words">
                  <p className="font-bold tracking-tight text-white line-clamp-2">
                    {citation.status === "Scanning..." ? "Requesting Registry..." : (citation.metadata?.title?.[0] || "Untitled work")}
                  </p>
                  <div className="max-h-24 overflow-y-auto custom-scrollbar pr-2 mt-1">
                    <p className="text-xs text-slate-400 font-medium whitespace-normal break-words">
                      {citation.metadata?.author?.length
                        ? citation.metadata.author
                            .map((a) => [a.given, a.family].filter(Boolean).join(" "))
                            .join(", ")
                        : citation.status === "Scanning..." ? "Checking authors..." : "Unknown Author"}
                    </p>
                  </div>
                  <code className="text-[10px] bg-indigo-500/10 text-indigo-400 px-1.5 py-0.5 rounded font-mono uppercase">
                    {citation.doi}
                  </code>
                  {citation.status !== "Scanning..." && (
                    <p className="text-[10px] text-slate-500 italic mt-1 whitespace-normal break-words leading-relaxed"
                       dangerouslySetInnerHTML={{ __html: formatCitationHtml(citation, style) }}
                    />
                  )}
                </div>
              </TableCell>
              <TableCell className="max-w-[400px]">
                <div className="space-y-1.5 whitespace-normal break-words">
                  <p className="text-[11px] font-mono text-slate-300 bg-white/5 p-2 rounded border border-white/10 italic leading-relaxed">
                    {citation.metadata?._integrity_detail || "Verification pending..."}
                  </p>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">
                    {citation.metadata?.issued?.["date-parts"]?.[0]?.[0] || "n.d."}
                  </p>
                </div>
              </TableCell>
              <TableCell className="text-right pt-5">
                <div className="flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onCopy(citation)}
                    className="h-8 border-indigo-500/20 bg-indigo-500/5 hover:bg-indigo-500/10 text-indigo-500 text-[10px] font-bold uppercase tracking-wider"
                  >
                    <Copy className="mr-1.5 h-3.5 w-3.5" /> Copy
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => onDelete(citation.id)}
                    className="h-8 bg-red-500/10 text-red-500 border-red-500/20 hover:bg-red-500 hover:text-white"
                  >
                    <Trash className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </TableCell>
            </motion.tr>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
