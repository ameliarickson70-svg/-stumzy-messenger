"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  Clock3,
  Send,
  Trash2,
  RefreshCw,
  MessageCircle,
  User,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Person = {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
};

type ScheduledMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  recipient_id: string;
  body: string;
  scheduled_at: string;
  status: "pending" | "sent" | "cancelled" | "failed";
  created_at: string;
};

type Props = {
  userId: string;
  people: Person[];
  dark: boolean;
};

const supabase = createClient();

function toLocalDateTime(value: Date) {
  const offset = value.getTimezoneOffset();
  return new Date(value.getTime() - offset * 60000)
    .toISOString()
    .slice(0, 16);
}

function displayName(person?: Person) {
  if (!person) return "Unknown contact";
  return person.full_name || person.username || "STUMZY contact";
}

function formatDate(value: string) {
  return new Date(value).toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function ScheduledMessages({
  userId,
  people,
  dark,
}: Props) {
  const [recipientId, setRecipientId] = useState("");
  const [body, setBody] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [messages, setMessages] = useState<ScheduledMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [cancellingId, setCancellingId] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const personById = useMemo(
    () => new Map(people.map((person) => [person.id, person])),
    [people]
  );

  const loadMessages = useCallback(async () => {
    if (!userId) return;

    setLoading(true);
    const { data, error: loadError } = await supabase
      .from("scheduled_messages")
      .select(
        "id, conversation_id, sender_id, recipient_id, body, scheduled_at, status, created_at"
      )
      .eq("sender_id", userId)
      .order("scheduled_at", { ascending: true });

    if (loadError) {
      setError(loadError.message);
    } else {
      setMessages((data || []) as ScheduledMessage[]);
      setError("");
    }

    setLoading(false);
  }, [userId]);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  const scheduleMessage = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice("");
    setError("");

    if (!recipientId) {
      setError("Please choose a contact.");
      return;
    }

    if (!body.trim()) {
      setError("Please write a message first.");
      return;
    }

    const selectedDate = new Date(scheduledAt);

    if (!scheduledAt || Number.isNaN(selectedDate.getTime())) {
      setError("Please choose a valid date and time.");
      return;
    }

    if (selectedDate.getTime() <= Date.now()) {
      setError("Choose a time in the future.");
      return;
    }

    setSaving(true);

    try {
      const userOne = userId < recipientId ? userId : recipientId;
      const userTwo = userId < recipientId ? recipientId : userId;

      let { data: conversation, error: conversationError } = await supabase
        .from("conversations")
        .select("id")
        .eq("user_one", userOne)
        .eq("user_two", userTwo)
        .maybeSingle();

      if (conversationError) throw conversationError;

      if (!conversation) {
        const { data: createdConversation, error: createError } =
          await supabase
            .from("conversations")
            .insert({
              user_one: userOne,
              user_two: userTwo,
            })
            .select("id")
            .single();

        if (createError) throw createError;
        conversation = createdConversation;
      }

      const { error: insertError } = await supabase
        .from("scheduled_messages")
        .insert({
          conversation_id: conversation.id,
          sender_id: userId,
          recipient_id: recipientId,
          body: body.trim(),
          scheduled_at: selectedDate.toISOString(),
          status: "pending",
        });

      if (insertError) throw insertError;

      setBody("");
      setRecipientId("");
      setScheduledAt("");
      setNotice("Your message has been scheduled.");
      await loadMessages();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not schedule your message. Please try again."
      );
    } finally {
      setSaving(false);
    }
  };

  const cancelMessage = async (messageId: string) => {
    setCancellingId(messageId);
    setNotice("");
    setError("");

    const { error: cancelError } = await supabase
      .from("scheduled_messages")
      .update({ status: "cancelled" })
      .eq("id", messageId)
      .eq("sender_id", userId)
      .eq("status", "pending");

    if (cancelError) {
      setError(cancelError.message);
    } else {
      setNotice("Scheduled message cancelled.");
      await loadMessages();
    }

    setCancellingId("");
  };

  const pendingMessages = messages.filter(
    (message) => message.status === "pending"
  );

  const pastMessages = messages.filter(
    (message) => message.status !== "pending"
  );

  const inputClass = `w-full rounded-xl border px-4 py-3 text-sm outline-none transition ${
    dark
      ? "border-white/10 bg-[#171923] text-white placeholder:text-gray-500 focus:border-violet-500"
      : "border-gray-200 bg-white text-gray-900 placeholder:text-gray-400 focus:border-violet-500"
  }`;

  const mutedText = dark ? "text-gray-400" : "text-gray-500";
  const cardClass = dark
    ? "border-white/10 bg-[#171923]"
    : "border-gray-200 bg-white";

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="mb-2 flex items-center gap-2">
            <CalendarClock className="h-6 w-6 text-violet-500" />
            <h1 className="text-2xl font-bold">Scheduled Messages</h1>
          </div>
          <p className={`text-sm ${mutedText}`}>
            Prepare a message now and choose when you want it sent.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadMessages()}
          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${
            dark
              ? "border-white/10 hover:bg-white/5"
              : "border-gray-200 hover:bg-gray-50"
          }`}
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      <div className={`rounded-2xl border p-5 sm:p-6 ${cardClass}`}>
        <div className="mb-5 flex items-center gap-3">
          <div className="rounded-xl bg-violet-500/10 p-3 text-violet-500">
            <Send className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-semibold">Schedule a message</h2>
            <p className={`text-xs ${mutedText}`}>
              Choose a contact and delivery time.
            </p>
          </div>
        </div>

        <form onSubmit={scheduleMessage} className="space-y-4">
          <div>
            <label className="mb-2 block text-sm font-medium">
              Send to
            </label>
            <select
              value={recipientId}
              onChange={(event) => setRecipientId(event.target.value)}
              className={inputClass}
              required
            >
              <option value="">Choose a contact</option>
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {displayName(person)}
                  {person.username ? ` (@${person.username})` : ""}
                </option>
              ))}
            </select>
            {people.length === 0 && (
              <p className={`mt-2 text-xs ${mutedText}`}>
                Add an accepted contact before scheduling a message.
              </p>
            )}
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">
              Your message
            </label>
            <textarea
              value={body}
              onChange={(event) => setBody(event.target.value)}
              maxLength={10000}
              rows={5}
              placeholder="Write your message..."
              className={`${inputClass} resize-y`}
              required
            />
            <p className={`mt-1 text-right text-xs ${mutedText}`}>
              {body.length}/10,000
            </p>
          </div>

          <div>
            <label className="mb-2 flex items-center gap-2 text-sm font-medium">
              <Clock3 className="h-4 w-4 text-violet-500" />
              Delivery date and time
            </label>
            <input
              type="datetime-local"
              value={scheduledAt}
              min={toLocalDateTime(new Date(Date.now() + 60000))}
              onChange={(event) => setScheduledAt(event.target.value)}
              className={inputClass}
              required
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl bg-red-500/10 p-3 text-sm text-red-500">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="flex items-start gap-2 rounded-xl bg-green-500/10 p-3 text-sm text-green-600">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={saving || people.length === 0}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3 font-semibold text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            <CalendarClock className="h-4 w-4" />
            {saving ? "Scheduling..." : "Schedule message"}
          </button>
        </form>
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Upcoming messages</h2>
          <span className={`text-sm ${mutedText}`}>
            {pendingMessages.length} pending
          </span>
        </div>

        {loading ? (
          <div className={`rounded-2xl border p-8 text-center ${cardClass}`}>
            <RefreshCw className="mx-auto mb-2 h-5 w-5 animate-spin text-violet-500" />
            <p className={`text-sm ${mutedText}`}>Loading scheduled messages...</p>
          </div>
        ) : pendingMessages.length === 0 ? (
          <div className={`rounded-2xl border p-8 text-center ${cardClass}`}>
            <CalendarClock className={`mx-auto mb-3 h-9 w-9 ${mutedText}`} />
            <p className="font-medium">No scheduled messages yet</p>
            <p className={`mt-1 text-sm ${mutedText}`}>
              Messages you schedule will appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {pendingMessages.map((message) => (
              <article
                key={message.id}
                className={`rounded-2xl border p-4 ${cardClass}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <div className="rounded-full bg-violet-500/10 p-2 text-violet-500">
                      <User className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {displayName(personById.get(message.recipient_id))}
                      </p>
                      <p className={`text-xs ${mutedText}`}>
                        {personById.get(message.recipient_id)?.username
                          ? `@${personById.get(message.recipient_id)?.username}`
                          : "STUMZY contact"}
                      </p>
                    </div>
                  </div>

                  <span className="flex items-center gap-1 rounded-full bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-600">
                    <Clock3 className="h-3 w-3" />
                    Pending
                  </span>
                </div>

                <p className="my-4 whitespace-pre-wrap break-words text-sm">
                  {message.body}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-current/10 pt-3">
                  <p className={`flex items-center gap-2 text-xs ${mutedText}`}>
                    <CalendarClock className="h-4 w-4" />
                    {formatDate(message.scheduled_at)}
                  </p>

                  <button
                    type="button"
                    onClick={() => void cancelMessage(message.id)}
                    disabled={cancellingId === message.id}
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-red-500 transition hover:bg-red-500/10 disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" />
                    {cancellingId === message.id ? "Cancelling..." : "Cancel"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {pastMessages.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold">Message history</h2>
          <div className="space-y-2">
            {pastMessages.map((message) => (
              <div
                key={message.id}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${cardClass}`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <MessageCircle className={`h-4 w-4 ${mutedText}`} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {displayName(personById.get(message.recipient_id))}
                    </p>
                    <p className={`truncate text-xs ${mutedText}`}>
                      {message.body}
                    </p>
                  </div>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    message.status === "sent"
                      ? "text-green-500"
                      : message.status === "failed"
                        ? "text-red-500"
                        : mutedText
                  }`}
                >
                  {message.status.charAt(0).toUpperCase() +
                    message.status.slice(1)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}