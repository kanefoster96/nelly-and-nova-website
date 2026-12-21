"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Avatar } from "@/components/community/Avatar";
import { DRILL_RATING_LABEL, fillQuickReply, longDay, OVERALL_LABEL, shortDay, type ChatCard, type RequestStatus } from "@/lib/chat/cards";
import { formatPence } from "@/lib/sessions/prices";
import { parseChatBody } from "@/lib/chat/links";
import {
  chatSupabase,
  findOpenEnquiry,
  getAttachmentUrl,
  HOMEWORK_VIDEO_PREFIX,
  getMessages,
  getMessagesSince,
  getNextSession,
  getQuickReplies,
  getRequestStatuses,
  getTeam,
  heartbeat,
  markChatRead,
  sendChatMessage,
  sendOnboardingLink,
  toChatMessage,
  uploadAttachment,
} from "@/lib/chat/client";
import type {
  ChatAttachmentType,
  ChatMessage,
  ChatMessageRow,
  ChatPresence,
} from "@/lib/chat/types";

/**
 * One conversation, ported from the Kanvas Academy chat: messages arrive live
 * over Realtime (with a 5-second poll as a back-up), your own message shows
 * straight away while it sends, time dividers group a back-and-forth, team
 * replies carry the trainer's photo and name, and the + button attaches a
 * photo, video or file.
 *
 * `viewerRole` picks the side. A member's chat beats a heartbeat while it's
 * on screen. Trainers see who else is in the chat ("Charlotte is typing…")
 * so two of them don't answer the same person, and "Seen" under their latest
 * message once the owner has read it; members never see either.
 *
 * Trainers' + menu (`owner`) also carries Nelly & Nova's versions of
 * Kanvas's share items: Send onboarding link (when the owner has an open
 * enquiry), and Book a meet & greet / Leave a review links into the box.
 */

type Team = Record<string, { name: string; avatarUrl: string | null }>;

const TYPING_IDLE_MS = 3000;
const HEARTBEAT_MS = 30 * 1000;
const POLL_MS = 5000;
const DIVIDER_GAP_MS = 5 * 60 * 1000;
const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
const TEAM_FALLBACK_NAME = "Nelly & Nova";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Built by hand (not toLocaleString) so server and client always agree.
function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  const hours = date.getHours().toString().padStart(2, "0");
  const minutes = date.getMinutes().toString().padStart(2, "0");
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()} · ${hours}:${minutes}`;
}

function needsDivider(current: ChatMessage, previous: ChatMessage | undefined) {
  if (!previous) return true;
  return new Date(current.createdAt).getTime() - new Date(previous.createdAt).getTime() > DIVIDER_GAP_MS;
}

function presenceSummary(others: ChatPresence[], viewerRole: ChatPresence["role"]): string | null {
  if (viewerRole === "member" || others.length === 0) return null;
  const unique = (list: ChatPresence[]) => [...new Set(list.map((p) => p.name))];
  const join = (names: string[]) =>
    names.length <= 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  const typing = unique(others.filter((p) => p.typing));
  if (typing.length > 0) return `${join(typing)} ${typing.length === 1 ? "is" : "are"} typing…`;
  const here = unique(others);
  return `${join(here)} ${here.length === 1 ? "is" : "are"} in this chat`;
}

/**
 * Folds a freshly-arrived message (Realtime or the poll) into the list —
 * idempotent by id, and it replaces our own oldest still-sending message
 * instead of showing it twice.
 */
function mergeMessage(
  prev: ChatMessage[],
  incoming: ChatMessage,
  viewerId: string,
  pending: { current: string[] }
): ChatMessage[] {
  const existing = prev.findIndex((m) => m.id === incoming.id);
  if (existing !== -1) {
    const next = [...prev];
    next[existing] = { ...prev[existing], ...incoming, attachmentUrl: prev[existing].attachmentUrl ?? incoming.attachmentUrl };
    return next;
  }
  if (incoming.senderId === viewerId && pending.current.length > 0) {
    const [oldest, ...rest] = pending.current;
    const index = prev.findIndex((m) => m.id === oldest);
    if (index !== -1) {
      pending.current = rest;
      const next = [...prev];
      next[index] = { ...incoming, attachmentUrl: prev[index].attachmentUrl ?? incoming.attachmentUrl };
      return next;
    }
  }
  return [...prev, incoming].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}

function ChatBody({ body, linkify, className = "" }: { body: string; linkify: boolean; className?: string }) {
  if (!linkify) return <span className={`whitespace-pre-wrap break-words ${className}`}>{body}</span>;
  return (
    <span className={`whitespace-pre-wrap break-words ${className}`}>
      {parseChatBody(body).map((part, i) =>
        part.type === "link" ? (
          <a
            key={i}
            href={part.href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium underline underline-offset-2 hover:opacity-80"
          >
            {part.text}
          </a>
        ) : (
          <span key={i}>{part.text}</span>
        )
      )}
    </span>
  );
}

function Glyph({ d, children }: { d?: string; children?: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4" aria-hidden="true">
      {d ? <path strokeLinecap="round" strokeLinejoin="round" d={d} /> : children}
    </svg>
  );
}
const LinkGlyph = () => <Glyph d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />;
const CalendarGlyph = () => <Glyph d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />;
const StarGlyph = () => <Glyph d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" />;
const PhotoGlyph = () => (
  <Glyph>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <circle cx="9" cy="10" r="1.75" />
    <path strokeLinecap="round" strokeLinejoin="round" d="m4 17 5-5 4 4 3-3 4 4" />
  </Glyph>
);
const VideoGlyph = () => (
  <Glyph>
    <rect x="3" y="6" width="13" height="12" rx="1.5" />
    <path strokeLinecap="round" strokeLinejoin="round" d="m16.5 10.5 4.5-2.7v8.4l-4.5-2.7" />
  </Glyph>
);
const FileGlyph = () => (
  <Glyph>
    <path strokeLinecap="round" strokeLinejoin="round" d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M14 3v5h5" />
  </Glyph>
);

function AttachmentContent({
  message,
  resolveUrl,
}: {
  message: ChatMessage;
  resolveUrl: (path: string) => void;
}) {
  useEffect(() => {
    if (message.attachmentPath && message.attachmentUrl === undefined) resolveUrl(message.attachmentPath);
  }, [message.attachmentPath, message.attachmentUrl, resolveUrl]);

  if (!message.attachmentPath || !message.attachmentType) return null;
  if (!message.attachmentUrl) {
    return (
      <div className="flex h-32 w-48 items-center justify-center rounded-lg bg-white/5 text-xs text-paper-dim">
        {message.attachmentUrl === null
          ? message.attachmentPath.startsWith(HOMEWORK_VIDEO_PREFIX)
            ? message.card?.kind === "checkin"
              ? "Video removed after 90 days"
              : "Video removed, homework completed"
            : "Couldn't load this file"
          : "Loading…"}
      </div>
    );
  }
  if (message.attachmentType === "image") {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={message.attachmentUrl} alt={message.attachmentName ?? "Photo"} className="max-h-64 max-w-full rounded-lg object-cover" />
    );
  }
  if (message.attachmentType === "video") {
    return <video src={message.attachmentUrl} controls className="max-h-64 max-w-full rounded-lg" />;
  }
  return (
    <a
      href={message.attachmentUrl}
      target="_blank"
      rel="noopener noreferrer"
      download={message.attachmentName ?? undefined}
      className="flex items-center gap-2 rounded-lg bg-black/10 px-3 py-2 text-sm underline underline-offset-4"
    >
      <FileGlyph />
      {message.attachmentName ?? "File"}
    </a>
  );
}

const TONES = {
  amber: { pill: "bg-amber-500/15 text-amber-300", icon: "bg-amber-500/15 text-amber-300" },
  green: { pill: "bg-emerald-500/15 text-emerald-300", icon: "bg-emerald-500/15 text-emerald-300" },
  red: { pill: "bg-red-500/15 text-red-300", icon: "bg-red-500/15 text-red-300" },
  blue: { pill: "bg-sky-500/15 text-sky-300", icon: "bg-sky-500/15 text-sky-300" },
  grey: { pill: "bg-white/[0.08] text-paper-dim", icon: "bg-white/[0.08] text-paper-dim" },
} as const;
type Tone = keyof typeof TONES;

const REQUEST_STATUS: Record<RequestStatus, { label: string; tone: Tone }> = {
  pending: { label: "Waiting", tone: "amber" },
  offered: { label: "Days offered", tone: "blue" },
  confirmed: { label: "Confirmed", tone: "green" },
  declined: { label: "Declined", tone: "red" },
  withdrawn: { label: "Withdrawn", tone: "grey" },
};

const CalendarCardGlyph = () => <Glyph d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />;
const CancelGlyph = () => <Glyph d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9 9l6 6M15 9l-6 6" />;
const HomeworkGlyph = () => <Glyph d="m3 9 9-5 9 5-9 5-9-5ZM7 11.5V16c0 1.5 2.2 3 5 3s5-1.5 5-3v-4.5" />;
const ReportGlyph = () => <Glyph d="M7 3h7l5 5v13H5V3h2ZM14 3v5h5M9 13h6M9 17h6" />;

type CardAction = { key: string; label: string; href?: string; onClick?: () => void; solid?: boolean };

/**
 * A system line as a compact card — the Kanvas chat's payment and discount
 * cards, for Nelly & Nova's things: an icon, the title, a details line, a
 * status pill, and buttons where there's something to do. Requests open the
 * Session requests page (trainers) or the owner's sessions; a report card
 * opens the reports; a day of homework shows the owner's note and video,
 * with Reply for a trainer.
 */
function ChatCardView({
  card,
  isStaff,
  liveStatus,
  media,
  onReply,
}: {
  card: ChatCard;
  isStaff: boolean;
  liveStatus?: RequestStatus;
  media?: React.ReactNode;
  onReply?: (text: string) => void;
}) {
  let glyph: React.ReactNode;
  let iconTone: Tone;
  let title: string;
  let details: string;
  let pill: { label: string; tone: Tone };
  let note: string | null = null;
  let actions: CardAction[] = [];

  if (card.kind === "request") {
    const status = liveStatus ?? card.status;
    const href = isStaff ? "/admin/requests" : "/profile/sessions";
    glyph = <CalendarCardGlyph />;
    pill = REQUEST_STATUS[status];
    iconTone = pill.tone;
    title = card.title;
    details = [card.dog, card.dates].filter(Boolean).join(" · ");
    note = card.note;
    actions = isStaff
      ? status === "pending"
        ? [
            { key: "accept", label: "Accept", href, solid: true },
            { key: "suggest", label: "Suggest", href },
            { key: "decline", label: "Decline", href },
          ]
        : [{ key: "view", label: "View", href }]
      : [{ key: "view", label: status === "offered" ? "Pick a day" : "View", href, solid: status === "offered" }];
  } else if (card.kind === "cancellation") {
    glyph = <CancelGlyph />;
    iconTone = "red";
    title = card.count > 1 ? `${card.count} sessions cancelled` : "Session cancelled";
    const when = card.count > 1 && card.from && card.to ? `${shortDay(card.from)} to ${shortDay(card.to)}` : card.when || longDay(card.from);
    details = [card.dog, when].filter(Boolean).join(" · ");
    pill = { label: "Cancelled", tone: "red" };
    note = card.reason;
    actions = isStaff ? [] : [{ key: "view", label: "View sessions", href: "/profile/sessions" }];
  } else if (card.kind === "homework_day") {
    const complete = card.day >= card.of;
    glyph = <HomeworkGlyph />;
    iconTone = complete ? "green" : "blue";
    title = `Homework: ${card.title}`;
    details = [card.dog, `Day ${card.day} of ${card.of}`].filter(Boolean).join(" · ");
    pill = complete ? { label: "Complete", tone: "green" } : { label: `Day ${card.day} of ${card.of}`, tone: "blue" };
    note = card.note;
    actions = isStaff
      ? onReply
        ? [{ key: "reply", label: "Reply", onClick: () => onReply(`${card.title}, day ${card.day}: `), solid: true }]
        : []
      : [{ key: "view", label: "View homework", href: "/profile/practice" }];
  } else if (card.kind === "membership") {
    glyph = <CalendarCardGlyph />;
    iconTone = "green";
    title = card.service === "online" ? "Online Training" : card.service === "one_to_one" ? "1-1 membership" : "Full Day membership";
    details = [card.dog, card.schedule].filter(Boolean).join(" · ");
    pill = { label: card.refundPence > 0 ? `${formatPence(card.refundPence)} to refund` : "Welcome", tone: card.refundPence > 0 ? "amber" : "green" };
    actions = isStaff ? [] : [{ key: "view", label: "View sessions", href: "/profile/sessions" }];
  } else if (card.kind === "checkin") {
    glyph = <HomeworkGlyph />;
    iconTone = card.overall === "tough" ? "amber" : "blue";
    title = `Weekly check-in: ${card.dog ?? "your dog"}`;
    details = card.drills.map((d) => `${d.name}: ${DRILL_RATING_LABEL[d.rating]}`).join(" · ");
    pill = { label: card.overall ? OVERALL_LABEL[card.overall] : "Checked in", tone: card.overall === "tough" ? "amber" : card.overall === "great" ? "green" : "blue" };
    note = card.note;
    actions = isStaff && onReply ? [{ key: "reply", label: "Reply", onClick: () => onReply(`${card.dog ?? "Your dog"}'s week: `), solid: true }] : [];
  } else {
    glyph = <ReportGlyph />;
    iconTone = "green";
    title = `Report card: ${card.title}`;
    details = [card.dog, longDay(card.date)].filter(Boolean).join(" · ");
    pill = card.homework > 0 ? { label: "Homework set", tone: "green" } : { label: "Report", tone: "grey" };
    actions = [{ key: "open", label: "Open report", href: isStaff ? "/admin/reports" : "/profile/reports", solid: true }];
  }

  const button = (a: CardAction) =>
    `flex min-h-9 flex-1 items-center justify-center rounded-full px-4 text-sm font-semibold transition-opacity hover:opacity-85 ${
      a.solid ? "bg-accent text-accent-ink" : "border border-white/15 text-paper"
    }`;

  return (
    <div className="flex w-[17rem] max-w-full flex-col gap-2.5 rounded-[1.25rem] border border-white/10 bg-white/[0.06] p-3 text-paper">
      <div className="flex items-start gap-2.5">
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${TONES[iconTone].icon}`}>{glyph}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold leading-snug">{title}</span>
          {details && <span className="block text-[13px] text-paper-dim">{details}</span>}
        </span>
      </div>
      <span className={`self-start rounded-full px-2.5 py-0.5 text-xs font-bold ${TONES[pill.tone].pill}`}>{pill.label}</span>
      {note && <p className="whitespace-pre-wrap break-words text-sm">{card.kind === "homework_day" || card.kind === "checkin" ? note : `“${note}”`}</p>}
      {media}
      {actions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {actions.map((a) =>
            a.href ? (
              <Link key={a.key} href={a.href} className={button(a)}>
                {a.label}
              </Link>
            ) : (
              <button key={a.key} type="button" onClick={a.onClick} className={button(a)}>
                {a.label}
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}

export function ChatThread({
  conversationId,
  viewerId,
  viewerRole,
  presenceName,
  emptyLabel = "No messages yet. Say hello!",
  locked = false,
  lockedMessage,
  owner,
  memberLastReadAt,
}: {
  conversationId: string;
  viewerId: string;
  viewerRole: ChatPresence["role"];
  /** What others in the chat see in "X is typing…". */
  presenceName: string;
  emptyLabel?: string;
  /** Hides the composer — a completed conversation on the trainer side. */
  locked?: boolean;
  lockedMessage?: string;
  /** Trainer, an owner's chat: whose it is, for the + menu's onboarding link. */
  owner?: { accountId: string; email: string | null };
  /** Trainer only: when the owner last read their chat (undefined hides "Seen"). */
  memberLastReadAt?: string | null;
}) {
  const isStaff = viewerRole === "staff";
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [team, setTeam] = useState<Team>({});
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [others, setOthers] = useState<ChatPresence[]>([]);
  const [enquiryId, setEnquiryId] = useState<string | null>(null);
  const [sendingOnboarding, setSendingOnboarding] = useState(false);

  const messagesRef = useRef<ChatMessage[]>([]);
  const pendingRef = useRef<string[]>([]);
  const resolvingRef = useRef<Set<string>>(new Set());
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const presenceChannelRef = useRef<ReturnType<ReturnType<typeof chatSupabase>["channel"]> | null>(null);
  const typingRef = useRef(false);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    messagesRef.current = messages ?? [];
  }, [messages]);

  // Trainer: is there an open enquiry to send an onboarding link from?
  const ownerAccountId = owner?.accountId;
  const ownerEmail = owner?.email ?? null;
  useEffect(() => {
    if (!isStaff || !ownerAccountId) return;
    let cancelled = false;
    findOpenEnquiry(ownerAccountId, ownerEmail)
      .then((id) => {
        if (!cancelled) setEnquiryId(id);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isStaff, ownerAccountId, ownerEmail]);

  // Request cards: their status now, so an old card doesn't offer Accept on a
  // request that's been decided since. Looked up again as new cards arrive.
  const requestIds = useMemo(
    () => [...new Set((messages ?? []).flatMap((m) => (m.card?.kind === "request" ? [m.card.requestId] : [])))].sort().join(","),
    [messages]
  );
  const [requestStatuses, setRequestStatuses] = useState<Record<string, RequestStatus>>({});
  useEffect(() => {
    if (!requestIds) return;
    let cancelled = false;
    getRequestStatuses(requestIds.split(","))
      .then((statuses) => {
        if (!cancelled) setRequestStatuses(statuses);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [requestIds]);

  // Trainer: quick replies above the composer ("{day}" from the owner's next session).
  const [quickReplies, setQuickReplies] = useState<string[]>([]);
  const [nextSession, setNextSession] = useState<string | null>(null);
  useEffect(() => {
    if (!isStaff) return;
    let cancelled = false;
    getQuickReplies()
      .then((list) => {
        if (!cancelled) setQuickReplies(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isStaff]);
  useEffect(() => {
    if (!isStaff || !ownerAccountId) return;
    let cancelled = false;
    getNextSession(ownerAccountId)
      .then((date) => {
        if (!cancelled) setNextSession(date);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isStaff, ownerAccountId]);

  // First load: the messages and the team's photos, then mark it read.
  useEffect(() => {
    let cancelled = false;
    Promise.all([getMessages(conversationId), getTeam()])
      .then(([loaded, loadedTeam]) => {
        if (cancelled) return;
        setTeam(loadedTeam);
        setMessages(loaded);
      })
      .catch(() => {
        if (!cancelled) {
          setMessages([]);
          setError("Couldn't load the conversation. Please refresh.");
        }
      });
    markChatRead(conversationId).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [conversationId]);

  const fold = useCallback(
    (incoming: ChatMessage[]) => {
      if (incoming.length === 0) return;
      setMessages((prev) =>
        incoming.reduce((acc, m) => mergeMessage(acc, m, viewerId, pendingRef), prev ?? [])
      );
      if (incoming.some((m) => m.senderId !== viewerId)) markChatRead(conversationId).catch(() => {});
    },
    [conversationId, viewerId]
  );

  // Live: Realtime INSERTs for this conversation.
  useEffect(() => {
    const supabase = chatSupabase();
    let channel: ReturnType<typeof supabase.channel> | undefined;
    try {
      channel = supabase
        .channel(`messages:${conversationId}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` },
          (payload) => fold([toChatMessage(payload.new as ChatMessageRow)])
        )
        .subscribe();
    } catch (err) {
      console.error("ChatThread: realtime failed", err);
    }
    return () => {
      if (channel) supabase.removeChannel(channel);
    };
  }, [conversationId, fold]);

  // Back-up: poll for anything Realtime missed.
  useEffect(() => {
    const poll = setInterval(async () => {
      const lastReal = [...messagesRef.current].reverse().find((m) => !m.id.startsWith("temp-"));
      try {
        fold(await getMessagesSince(conversationId, lastReal?.createdAt ?? new Date(0).toISOString()));
      } catch {
        // the next poll tries again
      }
    }, POLL_MS);
    return () => clearInterval(poll);
  }, [conversationId, fold]);

  // Presence: everyone with this conversation open shares one channel.
  useEffect(() => {
    const supabase = chatSupabase();
    let channel: ReturnType<typeof supabase.channel> | undefined;
    try {
      channel = supabase.channel(`presence:${conversationId}`, {
        config: { presence: { key: `${viewerId}:${crypto.randomUUID()}` } },
      });
      presenceChannelRef.current = channel;
      channel
        .on("presence", { event: "sync" }, () => {
          const state = channel!.presenceState<ChatPresence>();
          setOthers(
            Object.entries(state)
              .filter(([key]) => !key.startsWith(`${viewerId}:`))
              .flatMap(([, entries]) => entries)
              .map((e) => ({ role: e.role, name: e.name, typing: e.typing }))
          );
        })
        .subscribe(async (status) => {
          if (status === "SUBSCRIBED") {
            await channel!.track({ role: viewerRole, name: presenceName, typing: false });
          }
        });
    } catch (err) {
      console.error("ChatThread: presence failed", err);
    }
    return () => {
      presenceChannelRef.current = null;
      if (channel) supabase.removeChannel(channel);
    };
  }, [conversationId, viewerId, viewerRole, presenceName]);

  const setTyping = useCallback(
    (typing: boolean) => {
      if (typingRef.current === typing) return;
      typingRef.current = typing;
      presenceChannelRef.current?.track({ role: viewerRole, name: presenceName, typing }).catch(() => {});
    },
    [viewerRole, presenceName]
  );

  useEffect(
    () => () => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    },
    []
  );

  // Member heartbeat — only while the tab is actually visible.
  useEffect(() => {
    if (isStaff) return;
    const beat = () => {
      if (document.visibilityState === "visible") heartbeat().catch(() => {});
    };
    beat();
    const interval = setInterval(beat, HEARTBEAT_MS);
    document.addEventListener("visibilitychange", beat);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", beat);
    };
  }, [isStaff, conversationId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages?.length]);

  // The composer grows with what's typed, up to a few lines.
  useEffect(() => {
    const el = draftRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [draft]);

  const resolveAttachmentUrl = useCallback(async (path: string) => {
    if (resolvingRef.current.has(path)) return;
    resolvingRef.current.add(path);
    const url = await getAttachmentUrl(path);
    setMessages((prev) => (prev ?? []).map((m) => (m.attachmentPath === path ? { ...m, attachmentUrl: url } : m)));
  }, []);

  function addOptimistic(partial: Partial<ChatMessage>): string {
    const tempId = `temp-${crypto.randomUUID()}`;
    pendingRef.current.push(tempId);
    setMessages((prev) => [
      ...(prev ?? []),
      {
        id: tempId,
        conversationId,
        senderId: viewerId,
        senderIsStaff: isStaff,
        senderName: null,
        body: "",
        attachmentPath: null,
        attachmentType: null,
        attachmentName: null,
        createdAt: new Date().toISOString(),
        ...partial,
      },
    ]);
    return tempId;
  }

  function dropOptimistic(tempId: string) {
    pendingRef.current = pendingRef.current.filter((id) => id !== tempId);
    setMessages((prev) => (prev ?? []).filter((m) => m.id !== tempId));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    const tempId = addOptimistic({ body });
    setDraft("");
    setTyping(false);
    const result = await sendChatMessage(conversationId, { body }, isStaff);
    setSending(false);
    if (!result.success) {
      setError(result.error);
      dropOptimistic(tempId);
      setDraft(body);
    }
  }

  async function handleAttach(file: File, type: ChatAttachmentType) {
    setAttachMenuOpen(false);
    setError(null);
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setError("That file is too large. Please keep it under 25MB.");
      return;
    }
    const caption = draft.trim();
    const tempId = addOptimistic({
      body: caption,
      attachmentPath: `pending/${file.name}`,
      attachmentType: type,
      attachmentName: file.name,
      attachmentUrl: type === "image" ? URL.createObjectURL(file) : undefined,
    });
    setDraft("");
    setSending(true);

    const path = await uploadAttachment(conversationId, file);
    if (!path) {
      setSending(false);
      setError("Could not upload that file. Please try again.");
      dropOptimistic(tempId);
      setDraft(caption);
      return;
    }
    const result = await sendChatMessage(
      conversationId,
      { body: caption, attachmentPath: path, attachmentType: type, attachmentName: file.name },
      isStaff
    );
    setSending(false);
    if (!result.success) {
      setError(result.error);
      dropOptimistic(tempId);
    }
  }

  /** A quick reply or a card's Reply: into the box (after what's typed), not sent. */
  function fillDraft(text: string) {
    setDraft((current) => (current.trim() ? `${current.trimEnd()} ${text}` : text));
    draftRef.current?.focus();
  }

  /** A link from the + menu, after whatever's already typed, ready to add to before sending. */
  function addToDraft(text: string) {
    setAttachMenuOpen(false);
    setDraft((current) => (current.trim() ? `${current.trimEnd()} ${text}` : text));
    draftRef.current?.focus();
  }

  // Set straight away (state waits for a render), so a double tap can't send
  // twice. The server sends once as well.
  const sendingOnboardingRef = useRef(false);
  async function handleSendOnboarding() {
    setAttachMenuOpen(false);
    if (!enquiryId || sendingOnboarding || sendingOnboardingRef.current) return;
    sendingOnboardingRef.current = true;
    if (!window.confirm("Send their onboarding link? It goes in this chat and by email, with their Direct Debit set-up.")) {
      sendingOnboardingRef.current = false;
      return;
    }
    setSendingOnboarding(true);
    setError(null);
    const result = await sendOnboardingLink(enquiryId);
    sendingOnboardingRef.current = false;
    setSendingOnboarding(false);
    // The message itself arrives over Realtime like any other.
    if (!result.ok) setError(result.error);
  }

  const presenceLine = presenceSummary(others, viewerRole);
  const list = messages ?? [];

  // "Seen" goes under our latest message, unless they've written since (a
  // reply says they've seen it). One way: only a trainer gets this.
  let seen: { id: string; label: string } | null = null;
  if (isStaff && memberLastReadAt !== undefined) {
    const lastOurs = [...list].reverse().find((m) => m.senderIsStaff && !m.id.startsWith("temp-"));
    const theyWroteSince = lastOurs && list.some((m) => !m.senderIsStaff && m.createdAt > lastOurs.createdAt);
    if (lastOurs && !theyWroteSince) {
      const read = !!memberLastReadAt && memberLastReadAt >= lastOurs.createdAt;
      seen = { id: lastOurs.id, label: read ? `Seen ${formatMessageTime(memberLastReadAt!)}` : "Not opened yet" };
    }
  }
  type MenuKey = "photo" | "video" | "file" | "onboarding" | "book" | "review";
  const menuItems: { key: MenuKey; label: string; glyph: React.ReactNode }[] = [
    { key: "photo", label: "Photo", glyph: <PhotoGlyph /> },
    { key: "video", label: "Video", glyph: <VideoGlyph /> },
    { key: "file", label: "File", glyph: <FileGlyph /> },
    ...(isStaff && owner && enquiryId
      ? [{ key: "onboarding" as const, label: sendingOnboarding ? "Sending…" : "Send onboarding link", glyph: <LinkGlyph /> }]
      : []),
    ...(isStaff && owner
      ? [
          { key: "book" as const, label: "Book a meet & greet link", glyph: <CalendarGlyph /> },
          { key: "review" as const, label: "Leave a review link", glyph: <StarGlyph /> },
        ]
      : []),
  ];

  function pickMenu(key: MenuKey) {
    const origin = window.location.origin;
    if (key === "photo") photoInputRef.current?.click();
    else if (key === "video") videoInputRef.current?.click();
    else if (key === "file") fileInputRef.current?.click();
    else if (key === "onboarding") void handleSendOnboarding();
    else if (key === "book") addToDraft(`[Book a meet & greet](${origin}/book)`);
    else addToDraft(`[Leave us a review](${origin}/review)`);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {messages === null ? (
          <p className="mt-6 text-center text-sm text-paper-dim">Loading…</p>
        ) : list.length === 0 ? (
          <p className="mt-6 text-center text-sm text-paper-dim">{emptyLabel}</p>
        ) : (
          <div className="flex flex-col gap-1">
            {list.map((message, i) => {
              const isMine = message.senderId === viewerId;
              const hasDivider = needsDivider(message, list[i - 1]);
              // A trainer's message from someone else gets a name and photo
              // on the first bubble of a run, like any chat app.
              const fromTeam = !isMine && message.senderIsStaff;
              const showSender =
                fromTeam && (hasDivider || i === 0 || list[i - 1].senderId !== message.senderId);
              const member = message.senderId ? team[message.senderId] : undefined;
              const senderName = message.senderName ?? member?.name ?? TEAM_FALLBACK_NAME;
              const pending = message.id.startsWith("temp-");
              const card = message.card;
              return (
                <div key={message.id}>
                  {hasDivider && (
                    <p className="my-3 text-center text-[11px] text-paper-dim">{formatMessageTime(message.createdAt)}</p>
                  )}
                  <div className={`flex items-end gap-2 ${isMine ? "justify-end" : "justify-start"}`}>
                    {fromTeam && (
                      <div className="h-7 w-7 shrink-0">
                        {showSender && <Avatar name={senderName} avatarUrl={member?.avatarUrl ?? undefined} size="sm" />}
                      </div>
                    )}
                    <div className="flex max-w-[80%] flex-col gap-1">
                      {showSender && <span className="px-1 text-xs font-medium text-paper-dim">{senderName}</span>}
                      {card ? (
                        // A request, cancellation, homework day or report card: a card in place of its text.
                        <div className={pending ? "opacity-70" : ""}>
                          <ChatCardView
                            card={card}
                            isStaff={isStaff}
                            liveStatus={card.kind === "request" ? requestStatuses[card.requestId] : undefined}
                            media={message.attachmentPath ? <AttachmentContent message={message} resolveUrl={resolveAttachmentUrl} /> : undefined}
                            onReply={isStaff && !locked ? fillDraft : undefined}
                          />
                        </div>
                      ) : (
                      <div
                        className={`flex flex-col gap-2 rounded-[1.375rem] text-sm ${
                          isMine ? "bg-accent text-accent-ink" : "border border-white/10 bg-white/[0.06] text-paper"
                        } ${message.attachmentPath ? "p-2" : "px-4 py-2.5"} ${pending ? "opacity-70" : ""}`}
                      >
                        {message.attachmentPath && (
                          <AttachmentContent message={message} resolveUrl={resolveAttachmentUrl} />
                        )}
                        {message.body && (
                          <ChatBody
                            body={message.body}
                            linkify={message.senderIsStaff}
                            className={message.attachmentPath ? "px-2 pb-1" : ""}
                          />
                        )}
                      </div>
                      )}
                    </div>
                  </div>
                  {seen?.id === message.id && (
                    <p className="mt-1 px-1 text-right text-[11px] text-paper-dim">{seen.label}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {presenceLine && (
        <p aria-live="polite" className="flex items-center gap-1.5 border-t border-white/10 px-4 py-1.5 text-xs text-paper-dim">
          <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
          {presenceLine}
        </p>
      )}

      {locked ? (
        <p className="border-t border-white/10 px-4 py-3 text-center text-sm text-paper-dim">
          {lockedMessage ?? "This conversation is marked complete."}
        </p>
      ) : (
        <>
          {isStaff && quickReplies.length > 0 && (
            // Quick replies: a tap puts one in the box, ready to change or send.
            <div className="flex gap-1.5 overflow-x-auto border-t border-white/10 px-3 pt-2 [scrollbar-width:none]">
              {quickReplies.map((reply, i) => (
                <button
                  key={`${i}-${reply}`}
                  type="button"
                  onClick={() => fillDraft(fillQuickReply(reply, nextSession))}
                  className="shrink-0 whitespace-nowrap rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-paper transition-colors hover:bg-white/10"
                >
                  {fillQuickReply(reply, nextSession)}
                </button>
              ))}
            </div>
          )}
          <form onSubmit={handleSubmit} className={`flex items-end gap-2 p-3 ${isStaff && quickReplies.length > 0 ? "" : "border-t border-white/10"}`}>
            <div className="relative">
              <button
                type="button"
                aria-label="Attach a photo, video or file"
                onClick={() => setAttachMenuOpen((v) => !v)}
                className="glass flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-paper-dim transition-colors hover:text-paper"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-5 w-5" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
                </svg>
              </button>
              {attachMenuOpen && (
                <>
                  <button
                    type="button"
                    aria-label="Close attach menu"
                    onClick={() => setAttachMenuOpen(false)}
                    className="fixed inset-0 z-10 cursor-default"
                  />
                  <div
                    className={`absolute bottom-14 left-0 z-20 flex flex-col gap-1 rounded-2xl border border-white/10 bg-[#121212] p-2 shadow-lg ${
                      menuItems.length > 3 ? "w-60" : "w-40"
                    }`}
                  >
                    {menuItems.map((item, i) => (
                      <div key={item.key}>
                        {i === 3 && <div className="mx-2 my-1 h-px bg-white/10" />}
                        <button
                          type="button"
                          onClick={() => pickMenu(item.key)}
                          disabled={item.key === "onboarding" && sendingOnboarding}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-paper transition-colors hover:bg-white/5 disabled:opacity-60"
                        >
                          {item.glyph}
                          {item.label}
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {(
              [
                [photoInputRef, "image/*", "image"],
                [videoInputRef, "video/*", "video"],
                [fileInputRef, undefined, "file"],
              ] as const
            ).map(([ref, accept, type]) => (
              <input
                key={type}
                ref={ref}
                type="file"
                accept={accept}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) handleAttach(file, type);
                }}
              />
            ))}

            <textarea
              ref={draftRef}
              value={draft}
              rows={1}
              aria-label="Message"
              onChange={(e) => {
                setDraft(e.target.value);
                if (e.target.value.trim()) {
                  setTyping(true);
                  if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
                  typingTimerRef.current = setTimeout(() => setTyping(false), TYPING_IDLE_MS);
                } else {
                  setTyping(false);
                }
              }}
              onKeyDown={(e) => {
                // Enter sends, Shift+Enter makes a new line — like every chat app.
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              placeholder="Type a message…"
              className="max-h-40 min-h-[44px] min-w-0 flex-1 resize-none rounded-2xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-[16px] leading-6 text-paper placeholder:text-paper-dim focus:border-accent focus:outline-none sm:text-sm"
            />
            <button
              type="submit"
              aria-label="Send message"
              disabled={sending || !draft.trim()}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 19V5M5 12l7-7 7 7" />
              </svg>
            </button>
          </form>
          {!isStaff && (
            <p className="px-4 pb-2 text-center text-[11px] text-paper-dim">
              Please keep it friendly. By messaging us you agree to our{" "}
              <a href="/terms" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-paper">
                terms
              </a>
              .
            </p>
          )}
        </>
      )}

      {error && (
        <p className="border-t border-red-400/30 bg-red-500/10 px-4 py-2 text-center text-xs text-red-300">{error}</p>
      )}
    </div>
  );
}
