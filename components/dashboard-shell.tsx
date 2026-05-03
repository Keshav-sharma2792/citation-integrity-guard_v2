"use client";

import { useMemo, useState, useEffect } from "react";
import {
  History,
  Loader2,
  LogOut,
  ShieldCheck,
  Trash2,
  Moon,
  Sun,
  Library,
  MessageCircle,
  Send,
  XCircle,
  FileDown,
  LayoutDashboard,
  Maximize2,
  ChevronRight,
  GripVertical,
} from "lucide-react";
import { deleteAudit } from "@/actions/audit";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { motion, AnimatePresence } from "framer-motion";
import { useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { AuditTable } from "@/components/audit-table";
import { formatCitation, downloadDocx, downloadCsv, downloadBib, type CitationStyle } from "@/lib/citation-format";
import type { CitationRecord, SessionRecord } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  userEmail: string;
  initialSessions: SessionRecord[];
  initialCitations: CitationRecord[];
  initialSessionId: string | null;
};

export default function DashboardShell({
  userEmail,
  initialSessions,
  initialCitations,
  initialSessionId,
}: Props) {
  const router = useRouter();
  const [sessionName, setSessionName] = useState("");
  const [bulkInput, setBulkInput] = useState("");
  const [history, setHistory] = useState(initialSessions);
  const [citations, setCitations] = useState<CitationRecord[]>(initialCitations);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(initialSessionId);
  const [style, setStyle] = useState<CitationStyle>("APA");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const [chatInput, setChatInput] = useState("");
  const [chatMessages, setChatMessages] = useState<{role: string, content: string}[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatOpen, setChatOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(320);

  const { theme, setTheme } = useTheme();
  const supabase = createClient();


  const parsedDois = useMemo(
    () =>
      bulkInput
        .split(/[\n,;]+/)
        .map((doi) => doi.trim().toLowerCase())
        .filter(Boolean),
    [bulkInput],
  );

  // Global Trust Score: aggregate average of all citation trust scores
  const globalTrustScore = useMemo(() => {
    const scored = citations.filter(c => c.metadata?.trust_score !== undefined);
    if (scored.length === 0) return null;
    const sum = scored.reduce((acc, c) => acc + (c.metadata?.trust_score || 0), 0);
    return Math.round((sum / scored.length) * 100);
  }, [citations]);

  const verifiedCount = citations.filter(c => c.status === "VERIFIED" || c.status === "PATTERN_MATCH").length;
  const flaggedCount = citations.filter(c => c.status === "FLAGGED").length;
  const warningCount = citations.filter(c => c.status === "UNVERIFIED" || c.status === "PARTIAL_MATCH").length;

  const verifyDois = async () => {
    if (parsedDois.length === 0) return;
    setLoading(true);
    setError(null);

    const response = await fetch("/api/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dois: parsedDois,
        sessionId: undefined,
        sessionName: sessionName || undefined,
      }),
    });

    if (!response.ok || !response.body) {
      setLoading(false);
      setError("Verification failed to start.");
      toast.error("Verification failed to start.");
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let streamSessionId = null;
    const collectedCitations: CitationRecord[] = [];

    try {
      setCitations([]); // Clear current view
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunkStrings = decoder.decode(value).split("\n").filter(Boolean);
        for (const chunkString of chunkStrings) {
          try {
            const chunk = JSON.parse(chunkString);
            if (chunk.type === "item") {
              collectedCitations.push(chunk.data);
              setCitations((prev) => [...prev, chunk.data]);
            } else if (chunk.type === "done") {
              streamSessionId = chunk.sessionId;
            }
          } catch (e) {}
        }
      }
    } finally {
      setLoading(false);
      if (streamSessionId) setActiveSessionId(streamSessionId);
      setBulkInput("");
      setSessionName("");
      refreshHistory();
      toast.success("Audit Complete. 3D Engine Synced.");

      // Auto-generate AI Consultant summary with REAL data (not stale state)
      if (collectedCitations.length > 0) {
        generateAutoReport(collectedCitations);
      }
    }
  };

  const generateAutoReport = async (finalCitations: CitationRecord[]) => {
    setChatLoading(true);
    const verified = finalCitations.filter(c => c.status === "VERIFIED" || c.status === "PATTERN_MATCH").length;
    const flagged = finalCitations.filter(c => c.status === "FLAGGED").length;
    const warning = finalCitations.filter(c => c.status === "UNVERIFIED" || c.status === "PARTIAL_MATCH").length;
    const scored = finalCitations.filter(c => c.metadata?.trust_score !== undefined);
    const avg = scored.length > 0 
      ? Math.round((scored.reduce((s, c) => s + (c.metadata?.trust_score || 0), 0) / scored.length) * 100)
      : 0;
    
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          citations: finalCitations,
          question: `Generate a SHORT integrity report (EXACTLY 3 bullet points):\n• Global Trust Score: ${avg}%\n• Summary: ${verified} Verified / ${flagged} Flagged / ${warning} Warning citations.\n• Action: [One-sentence recommendation based on audit results].\nKeep it strictly to 3 bullets and under 4 lines total. No other text.`,
          chatHistory: [],
        }),
      });
      const data = await res.json();
      if (data.reply) {
        setChatMessages(prev => [
          ...prev,
          { role: "assistant", content: data.reply },
        ]);
      }
    } finally {
      setChatLoading(false);
    }
  };

  const refreshHistory = async () => {
    const response = await fetch("/api/sessions");
    if (response.ok) {
      const data = await response.json();
      setHistory(data.sessions || []);
    }
  };

  const openSession = async (id: string) => {
    const response = await fetch(`/api/sessions/${id}`);
    if (response.ok) {
      const data = await response.json();
      setActiveSessionId(id);
      setCitations(data.citations || []);
    }
  };

  const handleDeleteAudit = async (id: string) => {
    if (!window.confirm("Permanently delete this audit?")) return;
    try {
      await deleteAudit(id);
      setHistory((prev) => prev.filter((a) => a.id !== id));
      if (activeSessionId === id) {
        setActiveSessionId(null);
        setCitations([]);
      }
      router.refresh();
      toast.success("Audit purged from registry.");
    } catch (err) {
      alert("Database Error: Audit could not be deleted. Check Supabase RLS.");
    }
  };

  const handleSignOut = async () => {
    await fetch("/api/auth/signout", { method: "POST" });
    router.push("/auth");
    router.refresh();
  };

  const handleChatSubmit = async () => {
    if (!chatInput.trim() || chatLoading) return;
    const userMsg = chatInput.trim();
    setChatInput("");
    setChatMessages(prev => [...prev, { role: "user", content: userMsg }]);
    setChatLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ citations, question: userMsg, chatHistory: chatMessages }),
      });
      const data = await res.json();
      if (data.reply) setChatMessages(prev => [...prev, { role: "assistant", content: data.reply }]);
    } finally {
      setChatLoading(false);
    }
  };

  useEffect(() => {
    // Ghost Fetch: Load history after initial render to unblock main thread
    const loadInitialData = async () => {
      const resp = await fetch("/api/sessions");
      if (resp.ok) {
        const data = await resp.json();
        setHistory(data.sessions || []);
        if (data.sessions?.length > 0 && !activeSessionId) {
          const firstId = data.sessions[0].id;
          openSession(firstId);
        }
      }
    };
    loadInitialData();
  }, []);

  return (
    <main className="scene-root h-screen w-full overflow-hidden bg-[#020617] text-slate-200 selection:bg-indigo-500/30">
      {/* Dynamic Background */}
      <div className="absolute inset-0 z-0">
        <div className="absolute top-0 right-0 h-[500px] w-[500px] bg-indigo-600/10 blur-[120px] rounded-full" />
        <div className="absolute bottom-0 left-0 h-[500px] w-[500px] bg-blue-600/10 blur-[120px] rounded-full" />
      </div>

      <div className="relative z-10 flex h-full w-full gap-4 p-4 pt-20 surface-3d">
        {/* Fixed Top Header Bar */}
        <div className="fixed top-0 left-0 right-0 z-[150] flex items-center justify-between px-6 py-3 bg-[#020617]/95 backdrop-blur-xl border-b border-white/10">
          {/* Left: Branding */}
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-500/20 border border-indigo-500/30">
              <ShieldCheck className="h-6 w-6 text-indigo-400" />
            </div>
            <div>
              <h1 className="text-lg font-black uppercase tracking-[0.2em] text-white leading-tight">CITATION INTEGRITY GUARD</h1>
              <p className="text-xs font-semibold text-indigo-400 tracking-wider">Powered by Groq & Agentforce</p>
            </div>
          </div>

          {/* Center: Export Buttons */}
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={citations.length === 0}
              onClick={() => downloadDocx(citations, style)}
              className="h-8 border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 text-[10px] font-bold uppercase tracking-wider rounded-lg"
            >
              <FileDown className="mr-1.5 h-3.5 w-3.5" /> .docx
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={citations.length === 0}
              onClick={() => downloadCsv(citations)}
              className="h-8 border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-[10px] font-bold uppercase tracking-wider rounded-lg"
            >
              <FileDown className="mr-1.5 h-3.5 w-3.5" /> .csv
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={citations.length === 0}
              onClick={() => downloadBib(citations)}
              className="h-8 border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-[10px] font-bold uppercase tracking-wider rounded-lg"
            >
              <FileDown className="mr-1.5 h-3.5 w-3.5" /> .bib
            </Button>
          </div>

          {/* Right: Sign Out */}
          <Button 
            onClick={handleSignOut}
            className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-6 py-2 rounded-lg shadow-lg shadow-rose-600/30 transition-all border-none text-sm relative z-[150]"
          >
            <LogOut className="mr-2 h-4 w-4" />
            Sign Out
          </Button>
        </div>
        
        {/* Left Sidebar: Audit History */}
        <motion.aside 
          initial={false}
          animate={{ rotateY: 0, opacity: 1 }}
          className="glass tilt-left glow-edge flex w-[280px] flex-col rounded-3xl p-6 shadow-2xl bg-zinc-900/90 backdrop-blur-2xl"
        >
          <div className="mb-8 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/20 border border-indigo-500/30">
              <Library className="h-5 w-5 text-indigo-400" />
            </div>
            <div>
              <h1 className="text-sm font-black uppercase tracking-widest text-white">Vigilance</h1>
              <p className="text-[10px] font-bold text-indigo-400">COMMAND CENTER</p>
            </div>
          </div>

          <div className="flex-1 space-y-6 overflow-hidden flex flex-col">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-muted-foreground px-2">
                <span>Audit History</span>
                <History className="h-3 w-3" />
              </div>
              <ScrollArea className="h-[55vh] -mx-2 px-2">
                <div className="space-y-2 py-2">
                  {history.map((session) => (
                    <div key={session.id} className="group relative">
                      <button
                        onClick={() => openSession(session.id)}
                        className={cn(
                          "w-full rounded-2xl border p-4 text-left transition-all duration-300",
                          activeSessionId === session.id 
                            ? "bg-indigo-500/20 border-indigo-500/40 shadow-[0_0_15px_rgba(99,102,241,0.2)]" 
                            : "bg-white/5 border-white/5 hover:bg-white/10"
                        )}
                      >
                        <p className="text-xs font-bold text-white truncate">{session.name}</p>
                        <p className="mt-1 text-[9px] text-muted-foreground uppercase font-bold" suppressHydrationWarning>
                          {new Date(session.created_at).toLocaleDateString()}
                        </p>
                      </button>
                      <button 
                        onClick={(e) => { e.stopPropagation(); handleDeleteAudit(session.id); }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity p-2 text-red-400 hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </div>

            <div className="mt-auto space-y-4 pt-4 border-t border-white/5">
              <div className="flex items-center gap-3 px-2">
                <div className="h-8 w-8 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-500 flex items-center justify-center text-[10px] font-black text-white">
                  {userEmail[0].toUpperCase()}
                </div>
                <div className="overflow-hidden">
                  <p className="text-[10px] font-bold text-white truncate">{userEmail}</p>
                  <p className="text-[9px] text-indigo-400 font-bold uppercase tracking-tighter">Authorized Tier</p>
                </div>
              </div>
            </div>
          </div>
        </motion.aside>

        {/* Center: Main Auditor Table */}
        <motion.section 
          initial={false}
          animate={{ y: 0, opacity: 1 }}
          className="glass glow-edge flex flex-1 flex-col rounded-3xl overflow-hidden shadow-2xl relative bg-zinc-900/90 backdrop-blur-2xl"
        >
          <div className="border-b border-white/5 bg-white/5 p-6 backdrop-blur-md flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
              </div>
              <div>
                <h2 className="text-sm font-black uppercase tracking-[0.2em] text-white">Integrity Guard</h2>
                <div className="flex items-center gap-2 mt-1">
                  <div className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-[9px] font-bold text-emerald-400 uppercase tracking-widest">Active Verification Engine</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <Select value={style} onValueChange={(val) => setStyle(val as CitationStyle)}>
                <SelectTrigger className="w-32 h-9 bg-white/5 border-white/10 rounded-xl text-[10px] font-bold uppercase tracking-widest">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-zinc-900 border-indigo-400/50 text-white z-[120]">
                  <SelectItem value="APA" className="focus:bg-indigo-500/20 focus:text-white">APA</SelectItem>
                  <SelectItem value="MLA" className="focus:bg-indigo-500/20 focus:text-white">MLA</SelectItem>
                  <SelectItem value="Chicago" className="focus:bg-indigo-500/20 focus:text-white">Chicago</SelectItem>
                  <SelectItem value="Harvard" className="focus:bg-indigo-500/20 focus:text-white">Harvard</SelectItem>
                </SelectContent>
              </Select>
              <Button 
                variant="ghost" 
                size="icon" 
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                className="h-9 w-9 rounded-xl border border-white/10 hover:bg-white/10"
              >
                <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
                <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
              </Button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
            <div className="max-w-5xl mx-auto space-y-8">
              {/* Input Card */}
              <div className="glass glow-edge rounded-2xl p-6 bg-white/5 border-white/10">
                <div className="grid gap-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-indigo-400 px-1">Registry Target</label>
                    <Input
                      placeholder="Optional session name (e.g. Q4 Audit)"
                      value={sessionName}
                      onChange={(e) => setSessionName(e.target.value)}
                      className="bg-white/5 border-white/10 h-11 rounded-xl text-xs placeholder:text-slate-500"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-indigo-400 px-1">DOI / Paper List</label>
                    <Textarea
                      placeholder="Paste DOIs separated by lines or commas..."
                      value={bulkInput}
                      onChange={(e) => setBulkInput(e.target.value)}
                      className="min-h-[120px] bg-white/5 border-white/10 rounded-2xl text-xs font-mono placeholder:text-slate-500"
                    />
                  </div>
                  <div className="flex gap-3">
                    <Button 
                      onClick={verifyDois}
                      disabled={loading || parsedDois.length === 0}
                      className="flex-1 h-12 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold uppercase tracking-widest shadow-lg shadow-indigo-600/20"
                    >
                      {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LayoutDashboard className="mr-2 h-4 w-4" />}
                      Initiate Integrity Scan
                    </Button>
                    {citations.length > 0 && (
                      <Button
                        variant="secondary"
                        onClick={async () => {
                          if (!window.confirm("Clear all results and reset the dashboard?")) return;
                          if (activeSessionId) {
                            await supabase.from('citations').delete().eq('session_id', activeSessionId);
                          }
                          setCitations([]);
                          setChatMessages([]);
                          toast.success("Dashboard Reset.");
                        }}
                        className="h-12 px-5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-bold uppercase tracking-widest transition-all border border-white/10"
                      >
                        <XCircle className="mr-2 h-4 w-4" /> Clear Results
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              {/* Table Card */}
              {citations.length > 0 && (
                <AuditTable 
                  citations={citations} 
                  style={style} 
                  onCopy={async (c) => {
                    await navigator.clipboard.writeText(formatCitation(c, style));
                    toast.success("Citation Copied");
                  }}
                  onDelete={async (id) => {
                    const { error } = await supabase.from('citations').delete().eq('id', id);
                    if (!error) {
                      setCitations(prev => prev.filter(c => c.id !== id));
                      toast.success("Record Redacted");
                    } else {
                      toast.error("Deletion failed");
                    }
                  }}
                />
              )}
            </div>
          </div>
        </motion.section>

        {/* Draggable Resize Handle */}
        {chatOpen && (
          <div 
            className="w-1.5 hover:bg-indigo-500/30 cursor-col-resize flex items-center justify-center transition-colors rounded-full self-stretch"
            onMouseDown={(e) => {
              const startX = e.clientX;
              const startWidth = sidebarWidth;
              const onMouseMove = (moveEvent: MouseEvent) => {
                const delta = startX - moveEvent.clientX;
                setSidebarWidth(Math.max(300, Math.min(600, startWidth + delta)));
              };
              const onMouseUp = () => {
                document.removeEventListener("mousemove", onMouseMove);
                document.removeEventListener("mouseup", onMouseUp);
              };
              document.addEventListener("mousemove", onMouseMove);
              document.addEventListener("mouseup", onMouseUp);
            }}
          >
            <GripVertical className="h-4 w-4 text-white/10" />
          </div>
        )}

        {/* Right: Audit Intelligence Chat */}
        <AnimatePresence>
          {chatOpen && (
            <motion.aside
              initial={{ x: 300, opacity: 0, rotateY: 15 }}
              animate={{ x: 0, opacity: 1, rotateY: 0 }}
              exit={{ x: 300, opacity: 0, rotateY: 15 }}
              style={{ width: sidebarWidth }}
              className="glass tilt-right glow-edge flex flex-col rounded-3xl overflow-hidden shadow-2xl shrink-0 bg-zinc-900/90 backdrop-blur-2xl"
            >
              <div className="p-6 border-b border-white/10 bg-indigo-500/10 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-8 w-8 rounded-lg bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center">
                    <MessageCircle className="h-4 w-4 text-indigo-400" />
                  </div>
                  <div>
                    <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-white">AI Consultant</h3>
                    {globalTrustScore !== null && (
                      <p className={cn(
                        "text-[9px] font-bold uppercase tracking-wider",
                        globalTrustScore > 80 ? "text-emerald-400 glow-sm-emerald" : globalTrustScore < 40 ? "text-rose-400 glow-sm-rose" : "text-amber-400"
                      )}>
                        Global Trust: {globalTrustScore}% • {verifiedCount}V / {flaggedCount}F / {warningCount}W
                      </p>
                    )}
                  </div>
                </div>
                <Button variant="ghost" size="icon" onClick={() => setChatOpen(false)} className="h-8 w-8 rounded-lg">
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
                <div className="space-y-6">
                  {chatMessages.length === 0 && (
                    <div className="flex flex-col items-center justify-center h-[50vh] text-center space-y-4">
                      <div className="p-4 rounded-full bg-white/5 border border-white/10 animate-bounce">
                        <ShieldCheck className="h-8 w-8 text-indigo-500/40" />
                      </div>
                      <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Awaiting Analysis...</p>
                    </div>
                  )}
                  {chatMessages.map((msg, i) => (
                    <div key={i} className={cn("flex flex-col", msg.role === "user" ? "items-end" : "items-start")}>
                      <div className={cn(
                        "max-w-[90%] rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-normal break-words",
                        msg.role === "user" 
                          ? "bg-indigo-600 text-white font-medium shadow-lg shadow-indigo-600/20" 
                          : "glass border-white/5 text-slate-300"
                      )}>
                        {msg.content}
                      </div>
                    </div>
                  ))}
                  {chatLoading && (
                    <div className="flex gap-1.5 px-4">
                      <div className="h-1.5 w-1.5 rounded-full bg-indigo-500 animate-bounce [animation-delay:-0.3s]" />
                      <div className="h-1.5 w-1.5 rounded-full bg-indigo-500 animate-bounce [animation-delay:-0.15s]" />
                      <div className="h-1.5 w-1.5 rounded-full bg-indigo-500 animate-bounce" />
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-auto sticky bottom-0 p-4 bg-zinc-900/95 border-t border-white/10 backdrop-blur-md">
                <form 
                  onSubmit={(e) => { e.preventDefault(); handleChatSubmit(); }}
                  className="flex gap-2"
                >
                  <Input 
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Ask AI Investigator..."
                    className="bg-white/10 border-white/10 h-10 text-[11px] rounded-xl placeholder:text-slate-500 focus-visible:ring-indigo-500 text-white"
                  />
                  <Button type="submit" disabled={!chatInput.trim() || chatLoading} className="h-10 w-10 bg-indigo-600 rounded-xl shrink-0">
                    <Send className="h-4 w-4" />
                  </Button>
                </form>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>

        {/* Floating Chat Toggle */}
        {!chatOpen && (
          <Button 
            onClick={() => setChatOpen(true)}
            className="fixed bottom-8 right-8 h-14 w-14 rounded-full bg-indigo-600 hover:bg-indigo-500 shadow-2xl shadow-indigo-600/40 z-50"
          >
            <MessageCircle className="h-6 w-6" />
          </Button>
        )}
      </div>
    </main>
  );
}
