import { adminConfigured, createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Server-side helpers for API routes: saving enquiries from the public forms
 * and checking a request comes from a signed-in trainer.
 */

const supabaseConfigured = () =>
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

export type NewEnquiry = {
  kind: "contact" | "booking";
  name: string;
  email: string;
  phone?: string;
  message?: string;
  service?: string;
  dogNames?: string;
  details?: Record<string, unknown>;
};

/**
 * Save a contact-form message or meet & greet request to the `enquiries`
 * table (the trainer's onboarding list). Never throws: the caller decides
 * what to tell the visitor.
 *
 * Saved with the service-role client when it's set up, so the new row's id
 * comes back for the trainers' push (it opens that exact enquiry). The same
 * person sending the same form again within two minutes (a double tap, a
 * retry after a slow answer) gets the first one back with `duplicate`, so
 * nothing is saved, emailed or pushed twice.
 */
export async function saveEnquiry(e: NewEnquiry): Promise<{ saved: boolean; id: string | null; duplicate: boolean }> {
  const none = { saved: false, id: null, duplicate: false };
  if (!supabaseConfigured()) return none;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const row = {
      kind: e.kind,
      name: e.name.slice(0, 200),
      email: e.email.slice(0, 200),
      phone: e.phone?.slice(0, 50) || null,
      message: e.message?.slice(0, 5000) || null,
      service: e.service || null,
      dog_names: e.dogNames || null,
      details: e.details ?? {},
      account_id: user?.id ?? null,
    };
    if (adminConfigured()) {
      const admin = createAdminClient();
      const since = new Date(Date.now() - 2 * 60_000).toISOString();
      const same = admin.from("enquiries").select("id").eq("kind", row.kind).eq("email", row.email).gte("created_at", since);
      const { data: recent } = await (row.message === null ? same.is("message", null) : same.eq("message", row.message))
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (recent?.id) return { saved: true, id: recent.id as string, duplicate: true };
      const { data, error } = await admin.from("enquiries").insert(row).select("id").single();
      if (error) {
        console.error("[enquiries] insert failed", error.message);
        return none;
      }
      return { saved: true, id: (data?.id as string) ?? null, duplicate: false };
    }
    const { error } = await supabase.from("enquiries").insert(row);
    if (error) {
      console.error("[enquiries] insert failed", error.message);
      return none;
    }
    return { saved: true, id: null, duplicate: false };
  } catch (err) {
    console.error("[enquiries] insert failed", err);
    return none;
  }
}

/**
 * For trainer-only API routes (sending customer emails). Returns null when the
 * caller is a signed-in trainer, otherwise a 401/403 Response to return.
 */
export async function requireTrainer(): Promise<Response | null> {
  if (!supabaseConfigured()) {
    return Response.json({ error: "Sign-in isn't set up." }, { status: 503 });
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Please log in." }, { status: 401 });
  const { data } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (data?.role !== "admin") return Response.json({ error: "Trainers only." }, { status: 403 });
  return null;
}
