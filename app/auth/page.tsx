"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, Moon, Sun, Library } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { motion } from "framer-motion";
import { useTheme } from "@/components/theme-provider";

export default function AuthPage() {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSignup, setIsSignup] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const handleEmailAuth = async () => {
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

  return (
    <main className="relative flex min-h-screen w-full bg-background text-foreground transition-colors duration-500 overflow-hidden">
      
      {/* Left Pane: Brand Hero */}
      <section className="relative hidden w-1/2 flex-col justify-center border-r border-white/5 bg-zinc-950 p-12 lg:flex">
        <motion.div
          className="pointer-events-none absolute inset-0 z-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-indigo-900/40 via-zinc-950 to-zinc-950"
          animate={{ opacity: [0.5, 1, 0.5] }}
          transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
        />
        <div className="relative z-10 mx-auto flex max-w-xl flex-col gap-6">
          <div className="flex flex-col">
            <motion.div
              animate={{
                scale: [1, 1.05, 1],
                filter: [
                  "drop-shadow(0px 0px 8px rgba(79, 70, 229, 0.4))",
                  "drop-shadow(0px 0px 15px rgba(79, 70, 229, 0.8))",
                  "drop-shadow(0px 0px 8px rgba(79, 70, 229, 0.4))",
                ],
              }}
              transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
              className="relative mb-6 flex h-16 w-16 items-center justify-center rounded-xl bg-indigo-500/10 border border-indigo-500/20"
            >
              <Library className="h-8 w-8 text-indigo-500" />
              <div className="absolute -bottom-2 -right-2 rounded-full bg-zinc-950 p-1">
                <ShieldCheck className="h-6 w-6 text-indigo-400" />
              </div>
            </motion.div>
            <h1 className="text-5xl font-bold tracking-tight text-zinc-50">
            Citation Integrity Guard
          </h1>
          <p className="text-lg leading-relaxed text-zinc-400">
            The institutional standard for academic verification. Protect your research from hallucinated citations with AI-powered auditing.
          </p>
        </div>
        </div>
      </section>

      {/* Right Pane: Auth Form */}
      <section className="relative flex w-full items-center justify-center bg-background p-6 lg:w-1/2">
        <div className="absolute right-4 top-4 z-50">
          <Button variant="ghost" size="icon" className="rounded-full" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
            <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
            <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
            <span className="sr-only">Toggle theme</span>
          </Button>
        </div>

        <Card className="w-full max-w-md rounded-2xl border-black/5 bg-card/80 p-2 shadow-2xl backdrop-blur-xl transition-all duration-500 dark:border-white/5">
          <CardHeader className="text-center">
            {/* Mobile icon display */}
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-indigo-500/10 dark:bg-indigo-900/20 lg:hidden">
              <motion.div
                animate={{
                  scale: [1, 1.05, 1],
                  filter: [
                    "drop-shadow(0px 0px 4px rgba(79, 70, 229, 0.4))",
                    "drop-shadow(0px 0px 10px rgba(79, 70, 229, 0.7))",
                    "drop-shadow(0px 0px 4px rgba(79, 70, 229, 0.4))",
                  ],
                }}
                transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
                className="relative flex h-full w-full items-center justify-center"
              >
                <Library className="h-8 w-8 text-indigo-500" />
                <div className="absolute -bottom-1 -right-1 rounded-full bg-background p-0.5">
                  <ShieldCheck className="h-5 w-5 text-indigo-500" />
                </div>
              </motion.div>
            </div>
            <CardTitle className="text-2xl font-bold tracking-tight text-foreground">
              {isSignup ? "Join the Integrity Guard" : "Welcome back, Researcher"}
            </CardTitle>
            <CardDescription className="mt-2 text-muted-foreground">
              {isSignup 
                ? "Create an account to start verifying academic citations." 
                : "Sign in to access your citation audits."}
            </CardDescription>
          </CardHeader>
          <CardContent className="mt-2 space-y-4">
            <Input
              type="email"
              placeholder="researcher@university.edu"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="border-black/5 bg-background/50 text-foreground dark:border-white/5"
            />
            <Input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="border-black/5 bg-background/50 text-foreground dark:border-white/5"
            />
            <Button
              className="w-full bg-indigo-600 font-medium text-white hover:bg-indigo-700"
              onClick={handleEmailAuth}
              disabled={loading || !email || !password}
            >
              {loading ? "Please wait..." : isSignup ? "Sign up" : "Sign in"}
            </Button>
            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-black/5 dark:border-white/5" />
              </div>
              <div className="relative flex justify-center text-xs uppercase tracking-wider">
                <span className="bg-card px-3 text-muted-foreground">Or continue with</span>
              </div>
            </div>
            <Button 
              className="w-full border-black/10 font-medium text-foreground hover:bg-black/5 dark:border-white/10 dark:hover:bg-white/5" 
              variant="outline" 
              onClick={handleGoogle}
            >
              Google
            </Button>
            <Button
              variant="ghost"
              className="mt-2 w-full text-muted-foreground hover:text-foreground"
              onClick={() => setIsSignup((value) => !value)}
            >
              {isSignup ? "Already have an account? Sign in" : "Need an account? Sign up"}
            </Button>
            {message ? <p className="text-center text-sm font-medium text-red-500">{message}</p> : null}
          </CardContent>
        </Card>
      </section>
    </main>
  );
}
