
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  LockKeyhole,
  Search,
  Trash2,
  MessageCircle,
  Clock3,
  ShieldCheck,
  RefreshCw,
  Inbox,
  AlertCircle,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type VaultMessage = {
  id: string;
  message_id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  original_created_at: string;
  saved_at: string;
};

type Props = {
  userId: string;
  dark: boolean;
};

export default function MessageVault({ userId, dark }: Props) {
  const supabase = useMemo(() => createClient(), []);

  const [messages, setMessages] = useState<VaultMessage[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<VaultMessage | null>(null);

  const panel = dark
    ? "bg-[#101729] border-white/[.07]"
    : "bg-white border-[#e8e4f1]";

  const muted = dark ? "text-[#8f96ad]" : "text-[#88839b]";

  const loadMessages = useCallback(async () => {
    if (!userId) return;

    setLoading(true);
    setNotice("");

    try {
      const { data, error } = await supabase
        .from("message_vault")
        .select(
          "id,message_id,conversation_id,sender_id,body,original_created_at,saved_at"
        )
        .eq("user_id", userId)
        .order("saved_at", { ascending: false });

      if (error) throw error;

      setMessages((data ?? []) as VaultMessage[]);
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Could not load your Message Vault."
      );
    } finally {
      setLoading(false);
    }
  }, [supabase, userId]);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  const deleteMessage = async (message: VaultMessage) => {
    const confirmed = window.confirm(
      "Remove this message from your Vault? The original conversation message will not be deleted."
    );

    if (!confirmed) return;

    setDeleting(message.id);
    setNotice("");

    try {
      const { error } = await supabase
        .from("message_vault")
        .delete()
        .eq("id", message.id)
        .eq("user_id", userId);

      if (error) throw error;

      setMessages((current) =>
        current.filter((item) => item.id !== message.id)
      );

      if (selected?.id === message.id) {
        setSelected(null);
      }
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Could not remove this message."
      );
    } finally {
      setDeleting("");
    }
  };

  const filteredMessages = messages.filter((message) =>
    message.body.toLowerCase().includes(search.toLowerCase())
  );

  const formatDate = (value: string) =>
    new Date(value).toLocaleString([], {
      dateStyle: "medium",
      timeStyle: "short",
    });

  return (
    <div className="stumzy-scrollbar flex-1 overflow-y-auto p-5 md:p-9">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="mb-3 flex items-center gap-2">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-400">
                <LockKeyhole size={22} />
              </div>
              <span className="text-[10px] font-bold tracking-[.25em] text-violet-400">
                STUMZY PRIVATE SPACE
              </span>
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight">
              Message Vault
            </h1>

            <p className={`mt-2 text-sm ${muted}`}>
              Your saved messages, kept in one private place.
            </p>
          </div>

          <button
            onClick={() => void loadMessages()}
            disabled={loading}
            className={`flex h-11 items-center justify-center gap-2 rounded-xl border px-4 text-xs font-semibold transition hover:border-violet-400/40 ${panel}`}
          >
            <RefreshCw
              size={15}
              className={loading ? "animate-spin" : ""}
            />
            Refresh
          </button>
        </div>

        <div className="mt-7 grid gap-4 sm:grid-cols-2">
          <div className={`rounded-2xl border p-5 ${panel}`}>
            <div className="flex items-center justify-between">
              <div>
                <p className={`text-xs ${muted}`}>Saved messages</p>
                <p className="mt-2 text-3xl font-extrabold tabular-nums">
                  {messages.length}
                </p>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
                <MessageCircle size={21} />
              </div>
            </div>
          </div>

          <div className={`rounded-2xl border p-5 ${panel}`}>
            <div className="flex items-center justify-between">
              <div>
                <p className={`text-xs ${muted}`}>Privacy status</p>
                <p className="mt-2 text-sm font-bold text-emerald-400">
                  Owner-only access
                </p>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400">
                <ShieldCheck size={22} />
              </div>
            </div>
          </div>
        </div>

        <div className="mt-7">
          <div
            className={`flex h-12 items-center gap-3 rounded-2xl border px-4 ${panel}`}
          >
            <Search size={17} className={muted} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search your saved messages..."
              className="w-full bg-transparent text-sm outline-none placeholder:text-slate-500"
            />
            {search && (
              <button onClick={() => setSearch("")} className={muted}>
                <X size={16} />
              </button>
            )}
          </div>
        </div>

        {notice && (
          <div className="mt-5 flex items-start gap-3 rounded-xl border border-amber-400/20 bg-amber-400/[.08] p-4 text-sm text-amber-300">
            <AlertCircle size={18} className="mt-0.5 shrink-0" />
            <p>{notice}</p>
          </div>
        )}

        <div className="mb-4 mt-8 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold">Your saved messages</h2>
            <p className={`mt-1 text-xs ${muted}`}>
              Only messages saved to your Vault appear here.
            </p>
          </div>
          <span className={`text-xs ${muted}`}>
            {filteredMessages.length} items
          </span>
        </div>

        {loading ? (
          <div className={`rounded-2xl border p-12 text-center ${panel}`}>
            <RefreshCw
              size={25}
              className="mx-auto animate-spin text-violet-400"
            />
            <p className={`mt-4 text-sm ${muted}`}>
              Loading your private Vault...
            </p>
          </div>
        ) : filteredMessages.length === 0 ? (
          <div className={`rounded-2xl border p-12 text-center ${panel}`}>
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-violet-500/10 text-violet-400">
              <Inbox size={30} />
            </div>
            <h3 className="mt-5 text-base font-bold">
              {search ? "No matching messages" : "Your Vault is empty"}
            </h3>
            <p className={`mx-auto mt-2 max-w-sm text-xs leading-6 ${muted}`}>
              {search
                ? "Try another search term."
                : "When you save an individual message from a conversation, it will appear here."}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredMessages.map((message) => (
              <div
                key={message.id}
                className={`rounded-2xl border p-4 transition hover:border-violet-400/30 sm:p-5 ${panel}`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
                    <MessageCircle size={19} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-3 whitespace-pre-wrap break-words text-sm leading-6">
                      {message.body || "No text content"}
                    </p>

                    <div
                      className={`mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[10px] ${muted}`}
                    >
                      <span className="flex items-center gap-1">
                        <Clock3 size={12} />
                        Saved {formatDate(message.saved_at)}
                      </span>
                      <span>
                        Original: {formatDate(message.original_created_at)}
                      </span>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        onClick={() => setSelected(message)}
                        className="rounded-xl bg-violet-600 px-4 py-2 text-[11px] font-semibold text-white transition hover:bg-violet-500"
                      >
                        View details
                      </button>

                      <button
                        onClick={() => void deleteMessage(message)}
                        disabled={deleting === message.id}
                        className="flex items-center gap-2 rounded-xl border border-red-400/20 px-4 py-2 text-[11px] font-semibold text-red-400 transition hover:bg-red-500/10 disabled:opacity-50"
                      >
                        <Trash2 size={13} />
                        {deleting === message.id ? "Removing..." : "Remove"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div
          className={`mt-8 flex items-start gap-3 rounded-2xl border p-4 ${panel}`}
        >
          <ShieldCheck
            size={19}
            className="mt-0.5 shrink-0 text-emerald-400"
          />
          <div>
            <p className="text-xs font-bold">Your privacy matters</p>
            <p className={`mt-1 text-[11px] leading-5 ${muted}`}>
              Vault entries are protected by Supabase Row Level Security.
              Only the account that saved a message can access or remove its
              Vault copy. This version stores message text; attachment support
              and additional encryption will be built separately.
            </p>
          </div>
        </div>
      </div>

      {selected && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4">
          <div className={`w-full max-w-lg rounded-3xl border p-6 shadow-2xl ${panel}`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
                  <LockKeyhole size={19} />
                </div>
                <div>
                  <h3 className="font-bold">Vault message</h3>
                  <p className={`text-[10px] ${muted}`}>
                    Private message details
                  </p>
                </div>
              </div>

              <button
                onClick={() => setSelected(null)}
                className={`rounded-xl p-2 ${muted} hover:bg-violet-500/10`}
              >
                <X size={19} />
              </button>
            </div>

            <div className="mt-6 rounded-2xl bg-violet-500/[.07] p-4">
              <p className="whitespace-pre-wrap break-words text-sm leading-7">
                {selected.body || "No text content"}
              </p>
            </div>

            <div className={`mt-5 space-y-3 text-xs ${muted}`}>
              <p>Saved: {formatDate(selected.saved_at)}</p>
              <p>Original date: {formatDate(selected.original_created_at)}</p>
              <p className="break-all">
                Conversation ID: {selected.conversation_id}
              </p>
              <p className="break-all">
                Original message ID: {selected.message_id}
              </p>
            </div>

            <button
              onClick={() => void deleteMessage(selected)}
              disabled={deleting === selected.id}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-red-500/10 py-3 text-xs font-bold text-red-400 hover:bg-red-500/15 disabled:opacity-50"
            >
              <Trash2 size={15} />
              Remove from Vault
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
