function clean(value: string | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function getSupabaseEnv() {
  const url =
    clean(process.env.SUPABASE_URL) ?? clean(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const anonKey =
    clean(process.env.SUPABASE_ANON_KEY) ??
    clean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  if (!url || !anonKey) {
    throw new Error(
      "Missing Supabase env. Set SUPABASE_URL + SUPABASE_ANON_KEY (and NEXT_PUBLIC_* for browser).",
    );
  }

  return { url, anonKey };
}
