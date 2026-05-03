"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

export async function deleteAudit(auditId: string) {
  const supabase = await createClient();
  
  // Explicit Auth using getUser() for server-side security
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    throw new Error('Not authenticated');
  }

  console.log("Attempting to delete audit session:", auditId);

  // Hard Delete with id and user_id check
  const { error } = await supabase
    .from("sessions")
    .delete()
    .eq("id", auditId)
    .eq("user_id", user.id);

  // The Trigger: explicit log and throw
  if (error) {
    console.error("Database Delete Error:", error);
    throw error;
  }

  // Cache Kill
  revalidatePath("/dashboard", "page");
  
  return { success: true };
}
