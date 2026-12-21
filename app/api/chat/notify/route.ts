import { createClient as createSupabase, type SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { notifyAccount } from "@/lib/notifications/send";
import { alertTrainersOnce, preview } from "@/lib/push/trainer-alerts";

/**
 * Someone has just sent a chat message. Called by the website's and the
 * app's chat after every send. Signed in by cookie (website) or a Bearer
 * token (the app). Never tells the sender.
 *
 * A trainer's reply: the owner of that conversation gets a push and a row
 * on their Notifications.
 * An owner's message: every trainer's phone gets a push that opens that
 * conversation (no Notifications row: the chat has its own unread count).
 * Only the caller's own latest message in their own conversation, once per
 * message (push_alert_keys), so a retry never pushes twice. Check ins,
 * homework and requests post their own chat cards and already alert the
 * trainers, so they're skipped here.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const conversationId = typeof body?.conversationId === "string" ? body.conversationId : "";
  if (!/^[0-9a-f-]{36}$/.test(conversationId)) return Response.json({ error: "Invalid request." }, { status: 400 });

  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const supabase = bearer
    ? createSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        global: { headers: { Authorization: `Bearer ${bearer}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : await createClient();

  const { data: isAdmin } = await supabase.rpc("nn_is_admin");
  if (isAdmin !== true) return ownerSent(supabase as SupabaseClient, conversationId);

  const { data: conv } = await supabase.from("conversations").select("account_id").eq("id", conversationId).maybeSingle();
  if (!conv?.account_id) return Response.json({ ok: true, pushed: false });

  const { data: last } = await supabase
    .from("messages")
    .select("body, sender_name, attachment_type, created_at")
    .eq("conversation_id", conversationId)
    .eq("sender_is_staff", true)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!last) return Response.json({ ok: true, pushed: false });
  // Already told them about this reply (a retry, or two calls for one
  // message): one notification per message.
  const { count: already } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("recipient_id", conv.account_id)
    .eq("kind", "chat_message")
    .gte("created_at", last.created_at as string);
  if ((already ?? 0) > 0) return Response.json({ ok: true, pushed: false });
  const preview = last.body || (last.attachment_type ? "Sent you a file" : "New message");
  // A row on their Notifications too, and the push.
  const { pushed } = await notifyAccount(supabase, conv.account_id as string, {
    title: `💬 ${last.sender_name || "Nelly & Nova"}`,
    body: preview.length > 140 ? `${preview.slice(0, 137)}…` : preview,
    path: "/chat",
    kind: "chat_message",
    sentByName: last.sender_name || undefined,
  });
  return Response.json({ ok: true, pushed });
}

/** An owner's message: push the trainers, once, opening the conversation. */
async function ownerSent(supabase: SupabaseClient, conversationId: string) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Please sign in." }, { status: 401 });
  // Row Level Security only shows an owner their own conversation.
  const { data: conv } = await supabase.from("conversations").select("account_id").eq("id", conversationId).maybeSingle();
  if (!conv || conv.account_id !== user.id) return Response.json({ error: "Not your conversation." }, { status: 403 });
  const { data: last } = await supabase
    .from("messages")
    .select("id, body, kind, attachment_type, created_at")
    .eq("conversation_id", conversationId)
    .eq("sender_id", user.id)
    .eq("sender_is_staff", false)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  // Only a message just sent, and only a plain one (cards alert on their own).
  if (!last || Date.now() - new Date(last.created_at as string).getTime() > 10 * 60_000) return Response.json({ ok: true, pushed: false });
  if (last.kind && last.kind !== "text" && last.kind !== "message") return Response.json({ ok: true, pushed: false });
  const { data: me } = await supabase.from("profiles").select("owner_name").eq("id", user.id).maybeSingle();
  const name = (me?.owner_name as string | null)?.trim() || "An owner";
  const what =
    preview(last.body as string | null) ||
    (last.attachment_type === "image" ? "Sent a photo" : last.attachment_type === "video" ? "Sent a video" : "Sent a file");
  const result = await alertTrainersOnce(`chat:${last.id}`, {
    title: `💬 ${name}`.slice(0, 120),
    body: what,
    path: `/conversation/${conversationId}`,
    bell: false,
  });
  return Response.json({ ok: true, pushed: result.pushed > 0 });
}
