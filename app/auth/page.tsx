"use client";

import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { Mail, Lock, ShieldCheck, Sparkles, ArrowRight, Moon, Sun } from "lucide-react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useTheme } from "@/components/theme-provider";

/* ═══════════════════════════════════════════════════════
   FLOATING GEOMETRY — Glass Shards at Varying Depths
   ═══════════════════════════════════════════════════════ */

type Shape = {
  id: number;
  kind: "cube" | "shard" | "node";
  size: number;
  x: number;
  y: number;
  z: number;
  rotate: number;
  delay: number;
  duration: number;
};

const SHAPES: Shape[] = Array.from({ length: 10 }, (_, i) => {
  const kinds: Shape["kind"][] = ["cube", "shard", "node"];
  return {
    id: i,
    kind: kinds[i % 3],
    size: 90 + Math.random() * 220,
    x: Math.random() * 100,
    y: Math.random() * 100,
    z: Math.random() * 200 - 100,
    rotate: Math.random() * 360,
    delay: Math.random() * 4,
    duration: 16 + Math.random() * 14,
  };
});

/* T&F Research text fragments that drift upward */
const FRAGMENTS = [
  { id: 0, text: "DOI: 10.1080/0950069...",  x: 6,  y: 22, delay: 0,   dur: 24 },
  { id: 1, text: "Cited by 142",             x: 84, y: 14, delay: 1.8, dur: 20 },
  { id: 2, text: "Verified Agent",           x: 12, y: 74, delay: 3.2, dur: 26 },
  { id: 3, text: "CrossRef ✓",              x: 76, y: 66, delay: 0.6, dur: 22 },
  { id: 4, text: "ArXiv: 2301.04921",        x: 52, y: 90, delay: 2.4, dur: 21 },
  { id: 5, text: "Trust Score: 0.97",         x: 91, y: 40, delay: 1.0, dur: 25 },
  { id: 6, text: "ISSN: 0950-0693",           x: 30, y: 8,  delay: 3.8, dur: 23 },
];

const NODE_DOTS = Array.from({ length: 40 }, (_, i) => ({
  id: i,
  x: Math.random() * 100,
  y: Math.random() * 100,
  size: 1 + Math.random() * 2.5,
  delay: Math.random() * 5,
  duration: 3 + Math.random() * 5,
}));

/* ═══════════════════════════════════════════════════════
   SUB-COMPONENTS
   ═══════════════════════════════════════════════════════ */

const FloatingShape = ({ s }: { s: Shape }) => {
  const isCube = s.kind === "cube";
  const isShard = s.kind === "shard";
  const radius = isCube ? "18%" : isShard ? "40% 4% 40% 4%" : "50%";
  return (
    <motion.div
      className="absolute border border-white/[0.06]"
      style={{
        width: s.size,
        height: s.size,
        left: `${s.x}%`,
        top: `${s.y}%`,
        borderRadius: radius,
        background:
          "linear-gradient(135deg, rgba(129,140,248,0.08), rgba(168,85,247,0.03) 55%, rgba(255,255,255,0.01))",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
        boxShadow:
          "0 0 60px rgba(129,140,248,0.05), inset 0 0 40px rgba(255,255,255,0.02)",
        transformStyle: "preserve-3d",
      }}
      initial={{ opacity: 0, rotate: s.rotate }}
      animate={{
        opacity: [0.25, 0.65, 0.25],
        x: [0, 30, -10, 0],
        y: [0, -40, 15, 0],
        rotate: [s.rotate, s.rotate + 90, s.rotate - 30, s.rotate],
        scale: [1, 1.08, 0.96, 1],
      }}
      transition={{
        duration: s.duration,
        delay: s.delay,
        repeat: Infinity,
        ease: "easeInOut",
      }}
    />
  );
};

const FloatingInput = ({
  label,
  type,
  value,
  onChange,
  placeholder,
  icon,
}: {
  label: string;
  type: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  icon?: React.ReactNode;
}) => {
  const [focused, setFocused] = useState(false);
  return (
    <label className="block">
      <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.25em] text-indigo-200/50">
        {label}
      </span>
      <div
        className="relative flex items-center rounded-xl border bg-white/[0.02] transition-all duration-300"
        style={{
          borderColor: focused ? "rgba(165,180,252,0.5)" : "rgba(255,255,255,0.06)",
          boxShadow: focused
            ? "0 0 0 3px rgba(129,140,248,0.1), 0 0 30px rgba(165,180,252,0.2)"
            : "none",
        }}
      >
        {icon && <span className="pl-3.5 text-indigo-300/40">{icon}</span>}
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          className="w-full bg-transparent px-3 py-3.5 text-sm text-white placeholder:text-white/20 focus:outline-none"
        />
      </div>
    </label>
  );
};

/* ═══════════════════════════════════════════════════════
   MAIN AUTH — Supabase logic 100% preserved
   ═══════════════════════════════════════════════════════ */

export default function AuthPage() {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSignup, setIsSignup] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const handleEmailAuth = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setLoading(true);
    setMessage(null);

    const authMethod = isSignup
      ? createClient().auth.signUp({ email, password })
      : createClient().auth.signInWithPassword({ email, password });

    const { error } = await authMethod;
    setLoading(false);

    if (error) {
      setMessage(error.message);
      return;
    }

    setMessage(isSignup ? "Account created. Please confirm email if prompted." : "Signed in.");
    router.push("/dashboard");
    router.refresh();
  };

  const handleGoogle = async () => {
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) setMessage(error.message);
  };

  /* ── 3D Mouse-Tilt (Lovable — untouched) ── */
  const cardRef = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rotateX = useSpring(useTransform(my, [-0.5, 0.5], [12, -12]), {
    stiffness: 120,
    damping: 14,
  });
  const rotateY = useSpring(useTransform(mx, [-0.5, 0.5], [-14, 14]), {
    stiffness: 120,
    damping: 14,
  });
  const onCardMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    mx.set((e.clientX - rect.left) / rect.width - 0.5);
    my.set((e.clientY - rect.top) / rect.height - 0.5);
  };
  const resetTilt = () => {
    mx.set(0);
    my.set(0);
  };

  /* ── Global Parallax (Lovable — untouched) ── */
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  useEffect(() => {
    const onMove = (e: globalThis.MouseEvent) => {
      setParallax({
        x: (e.clientX / window.innerWidth - 0.5) * 26,
        y: (e.clientY / window.innerHeight - 0.5) * 26,
      });
    };
    window.addEventListener("mousemove", onMove);
    return () => window.removeEventListener("mousemove", onMove);
  }, []);

  /* ═══════════════════════════════════════════
     RENDER — T&F Antigravity Research Void
     ═══════════════════════════════════════════ */
  return (
    <div id="antigravity-auth-root" className="relative min-h-screen w-full overflow-hidden bg-[#020202] text-white">

      {/* ── Diagnostic marker ── */}
      <div data-diagnostic="antigravity-v3-loaded" className="hidden" />

      {/* ── Atmosphere: Deep Nebula Gradients ── */}
      <div
        className="pointer-events-none absolute -left-40 -top-40 h-[620px] w-[620px] rounded-full opacity-50 blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(99,102,241,0.30), transparent 60%)" }}
      />
      <div
        className="pointer-events-none absolute -right-40 bottom-0 h-[720px] w-[720px] rounded-full opacity-40 blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(168,85,247,0.22), transparent 60%)" }}
      />

      {/* ── Radial-Masked Grid Overlay ── */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.12]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(165,180,252,0.2) 1px, transparent 1px), linear-gradient(90deg, rgba(165,180,252,0.2) 1px, transparent 1px)",
          backgroundSize: "60px 60px",
          maskImage: "radial-gradient(ellipse at center, black 30%, transparent 75%)",
        }}
      />

      {/* ── Floating Glass Geometry (parallax-tracked) ── */}
      <motion.div
        className="absolute inset-0 pointer-events-none"
        animate={{ x: parallax.x, y: parallax.y }}
        transition={{ type: "spring", stiffness: 35, damping: 18 }}
      >
        {SHAPES.map((s) => (
          <FloatingShape key={s.id} s={s} />
        ))}
      </motion.div>

      {/* ── T&F Research Fragments — drift upward ── */}
      <motion.div
        className="absolute inset-0 pointer-events-none"
        animate={{ x: parallax.x * 0.3, y: parallax.y * 0.3 }}
        transition={{ type: "spring", stiffness: 30, damping: 20 }}
      >
        {FRAGMENTS.map((f) => (
          <motion.span
            key={f.id}
            className="absolute select-none text-[10px] font-mono tracking-wider text-indigo-300/[0.15] whitespace-nowrap"
            style={{ left: `${f.x}%`, top: `${f.y}%` }}
            animate={{ y: [0, -35, 0], opacity: [0.06, 0.22, 0.06] }}
            transition={{ duration: f.dur, delay: f.delay, repeat: Infinity, ease: "easeInOut" }}
          >
            {f.text}
          </motion.span>
        ))}
      </motion.div>

      {/* ── Node Particle Field (counter-parallax) ── */}
      <motion.div
        className="absolute inset-0 pointer-events-none"
        animate={{ x: -parallax.x * 0.5, y: -parallax.y * 0.5 }}
        transition={{ type: "spring", stiffness: 30, damping: 18 }}
      >
        {NODE_DOTS.map((n) => (
          <motion.span
            key={n.id}
            className="absolute rounded-full bg-indigo-300"
            style={{
              width: n.size, height: n.size,
              left: `${n.x}%`, top: `${n.y}%`,
              boxShadow: "0 0 12px 2px rgba(165,180,252,0.6)",
            }}
            animate={{ opacity: [0.12, 0.7, 0.12], scale: [0.8, 1.4, 0.8] }}
            transition={{ duration: n.duration, delay: n.delay, repeat: Infinity, ease: "easeInOut" }}
          />
        ))}
      </motion.div>

      {/* ── Horizontal Scan Line ── */}
      <motion.div
        className="pointer-events-none absolute left-0 h-px w-full"
        style={{
          background: "linear-gradient(to right, transparent, rgba(165,180,252,0.7), rgba(192,132,252,0.7), transparent)",
          boxShadow: "0 0 28px 6px rgba(165,180,252,0.35)",
        }}
        initial={{ top: "-2%" }}
        animate={{ top: ["-2%", "102%"] }}
        transition={{ duration: 2.5, repeat: Infinity, ease: "linear", repeatDelay: 2.5 }}
      />

      {/* ── Theme Toggle ── */}
      <div className="absolute right-5 top-5 z-50">
        <button
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          className="relative rounded-full p-2.5 text-slate-500 hover:text-white hover:bg-white/10 transition-colors"
        >
          <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
          <Moon className="absolute inset-0 m-auto h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
        </button>
      </div>

      {/* ═══════════════════════════════════════════
          CENTER — Floating Transparent Glass Card
          ═══════════════════════════════════════════ */}
      <div className="relative z-10 flex min-h-screen flex-col items-center justify-center px-4 py-16">

        {/* ── Pill Badge ── */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="mb-5 flex items-center gap-2 rounded-full border border-white/[0.06] bg-white/[0.03] px-4 py-1.5 text-[10px] uppercase tracking-[0.35em] text-indigo-200/60 backdrop-blur-md"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-indigo-400/70" />
          Institutional Verification Standard
        </motion.div>

        {/* ── Metallic Title — Indigo-to-Silver ── */}
        <motion.h1
          initial={{ opacity: 0, y: -20 }}
          animate={{
            opacity: 1,
            y: 0,
            filter: [
              "drop-shadow(0 0 14px rgba(129,140,248,0.35)) drop-shadow(0 0 28px rgba(168,85,247,0.2))",
              "drop-shadow(0 0 28px rgba(129,140,248,0.6)) drop-shadow(0 0 56px rgba(168,85,247,0.4))",
              "drop-shadow(0 0 14px rgba(129,140,248,0.35)) drop-shadow(0 0 28px rgba(168,85,247,0.2))",
            ],
          }}
          transition={{
            opacity: { duration: 0.8 },
            y: { duration: 0.8 },
            filter: { duration: 4, repeat: Infinity, ease: "easeInOut" },
          }}
          className="mb-3 select-none text-center text-3xl font-black uppercase tracking-[0.3em] sm:text-4xl md:text-5xl"
          style={{
            backgroundImage: "linear-gradient(135deg, #c7d2fe 0%, #818cf8 25%, #a5b4fc 50%, #c0c0c0 75%, #e0e7ff 100%)",
            backgroundSize: "200% 100%",
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
            animation: "shimmer-text 6s ease-in-out infinite",
          }}
        >
          Citation Integrity Guard
        </motion.h1>

        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.5 }}
          transition={{ delay: 0.4, duration: 0.8 }}
          className="mb-10 max-w-md text-center text-[11px] font-medium uppercase tracking-[0.5em] text-indigo-200/40"
        >
          Autonomous Verification Engine
        </motion.p>

        {/* ── Fully Transparent Glass Card with 3D Mouse Tilt ── */}
        <motion.div
          ref={cardRef}
          onMouseMove={onCardMove}
          onMouseLeave={resetTilt}
          style={{ rotateX, rotateY, transformPerspective: 1200 }}
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, ease: "easeOut" }}
          className="relative w-full max-w-md rounded-3xl border border-white/[0.07] p-8 shadow-[0_30px_120px_-20px_rgba(99,102,241,0.25)]"
        >
          {/* Maximum transparency refraction pane */}
          <div
            className="absolute inset-0 rounded-3xl"
            style={{
              backdropFilter: "blur(80px) saturate(120%)",
              WebkitBackdropFilter: "blur(80px) saturate(120%)",
              background: "rgba(255,255,255,0.02)",
            }}
          />
          {/* Subtle edge highlight */}
          <div
            className="pointer-events-none absolute inset-0 rounded-3xl"
            style={{ background: "linear-gradient(135deg, rgba(255,255,255,0.04) 0%, transparent 50%, rgba(129,140,248,0.03) 100%)" }}
          />

          {/* Card Content */}
          <div className="relative">
            <h2 className="mb-1 text-xl font-semibold tracking-tight text-white/90">
              {isSignup ? "Join the Integrity Guard" : "Welcome back, Researcher"}
            </h2>
            <p className="mb-8 text-sm text-indigo-200/40">
              {isSignup
                ? "Create an account to start verifying academic citations."
                : "Sign in to access your citation audits."}
            </p>

            <form onSubmit={handleEmailAuth} className="space-y-5">
              <FloatingInput
                label="Email"
                type="email"
                value={email}
                onChange={setEmail}
                placeholder="researcher@university.edu"
                icon={<Mail className="h-4 w-4" />}
              />
              <FloatingInput
                label="Password"
                type="password"
                value={password}
                onChange={setPassword}
                placeholder="••••••••"
                icon={<Lock className="h-4 w-4" />}
              />

              {/* Hyper-Glass Submit with Shimmer Sweep */}
              <button
                type="submit"
                disabled={loading || !email || !password}
                className="group relative mt-2 flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl border border-white/[0.12] bg-gradient-to-r from-indigo-500/90 via-violet-500/90 to-purple-500/90 font-medium tracking-wide text-white shadow-[0_10px_40px_-10px_rgba(139,92,246,0.65)] transition-transform active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <span className="relative z-10 flex items-center gap-2 text-sm">
                  {loading ? "Authenticating…" : isSignup ? "Create Account" : "Sign In"}
                  {!loading && <ArrowRight className="h-4 w-4" />}
                </span>
                <span className="absolute inset-y-0 -left-1/2 z-0 w-1/2 -translate-x-full bg-gradient-to-r from-transparent via-white/30 to-transparent transition-transform duration-700 group-hover:translate-x-[300%]" />
              </button>
            </form>

            {/* Divider */}
            <div className="my-7 flex items-center gap-3 text-[9px] uppercase tracking-[0.35em] text-indigo-200/30">
              <div className="h-px flex-1 bg-white/[0.06]" />
              or continue with
              <div className="h-px flex-1 bg-white/[0.06]" />
            </div>

            {/* Google OAuth */}
            <button
              onClick={handleGoogle}
              type="button"
              className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] text-sm font-medium text-white/70 transition-all duration-300 hover:border-indigo-300/30 hover:bg-white/[0.05] hover:text-white/90"
            >
              Google
            </button>

            {/* Toggle Sign-in / Sign-up */}
            <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-sm text-indigo-200/40">
              <Sparkles className="h-3.5 w-3.5 text-indigo-400/50" />
              {isSignup ? "Already have an account?" : "Need an account?"}{" "}
              <button
                type="button"
                onClick={() => setIsSignup((v) => !v)}
                className="text-indigo-300/70 hover:text-white transition-colors"
              >
                {isSignup ? "Sign in" : "Sign up"}
              </button>
            </p>

            {/* Error / Info Message */}
            {message && (
              <motion.p
                initial={{ opacity: 0, y: -5 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-4 text-center text-sm font-medium text-rose-400/80"
              >
                {message}
              </motion.p>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
}
