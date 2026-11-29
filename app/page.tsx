
"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  MessageCircle, Users, CirclePlay, UsersRound, Sparkles, Phone,
  LockKeyhole, Settings, Search, Plus, Sun, Moon, Send, Video,
  MoreHorizontal, ChevronDown, Bell, Menu, X, LogOut, Image as ImageIcon,
  Pin, Archive, VolumeX, Mail, RotateCcw, Reply,
  ShieldCheck, CalendarClock, CircleHelp, Check, ArrowUpRight
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import ScheduledMessages from "./scheduled-messages";
import MessageVault from "./message-vault";
import Calls from "./calls";
import StumzyAI from "./stumzy-ai";
import Communities from "./communities";
import Moments from "./moments";
import { VoiceNoteComposer, VoiceNoteBubble } from "./voice-notes";

type Section =
  | "Messages" | "People" | "Moments" | "Communities"
  | "Stumzy AI" | "Calls" | "Message Vault" | "Scheduled" | "Settings";

type Person = {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
};

type ConversationUserSettings = {
  conversation_id: string;
  user_id: string;
  is_pinned: boolean;
  is_archived: boolean;
  is_muted: boolean;
  is_marked_unread: boolean;
  last_read_at: string;
  pinned_at: string | null;
};

type ChatMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  media_type?: string | null;
  media_path?: string | null;
  duration_seconds?: number | null;
  reply_to_id?: string | null;
};

type ConversationPreview = {
  id: string;
  person: Person;
  lastMessage: ChatMessage | null;
  settings: ConversationUserSettings;
  unreadCount: number;
};

const supabase = createClient();

const navigation: { label: Section; icon: typeof MessageCircle; note?: string }[] = [
  { label: "Messages", icon: MessageCircle },
  { label: "People", icon: Users },
  { label: "Moments", icon: CirclePlay, note: "NEW" },
  { label: "Communities", icon: UsersRound },
  { label: "Stumzy AI", icon: Sparkles },
  { label: "Calls", icon: Phone },
  { label: "Message Vault", icon: LockKeyhole },
  { label: "Scheduled", icon: CalendarClock },
  { label: "Settings", icon: Settings },
];

const initials = (s: string) =>
  s.trim().split(/\s+/).slice(0, 2)
    .map(x => x[0]?.toUpperCase() ?? "").join("") || "S";

const clock = (s: string) =>
  new Date(s).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export default function Home() {
  const [section, setSection] = useState<Section>("Messages");
  const [userId, setUserId] = useState("");
  const [userName, setUserName] = useState("Your space");
  const [people, setPeople] = useState<Person[]>([]);
  const [conversationPreviews, setConversationPreviews] = useState<ConversationPreview[]>([]);
  const [conversationFilter, setConversationFilter] = useState<"active" | "archived">("active");
  const [openConversationMenu, setOpenConversationMenu] = useState<string>("");
  const [selected, setSelected] = useState<Person | null>(null);
  const [conversationId, setConversationId] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [savingVaultId, setSavingVaultId] = useState("");
  const [dark, setDark] = useState(true);
  const [mobileNav, setMobileNav] = useState(false);
  const [notice, setNotice] = useState("");
  const [findQuery, setFindQuery] = useState("");
  const [findResults, setFindResults] = useState<Person[]>([]);
  const [findLoading, setFindLoading] = useState(false);
  const [incoming, setIncoming] = useState<
    { id: string; requester_id: string; profile: Person }[]
  >([]);
  const [outgoing, setOutgoing] = useState<string[]>([]);
  const [requestBusy, setRequestBusy] = useState("");

  const loadPeople = useCallback(async (uid: string): Promise<Person[]> => {
    const { data: contacts, error } = await supabase.from("contacts")
      .select("requester_id,recipient_id")
      .eq("status", "accepted")
      .or(`requester_id.eq.${uid},recipient_id.eq.${uid}`);

    if (error) throw error;

    const ids = [...new Set((contacts ?? []).map((c: any) =>
      c.requester_id === uid ? c.recipient_id : c.requester_id
    ))];

    if (!ids.length) {
      setPeople([]);
      return [];
    }

    const { data: profiles, error: profileError } = await supabase.from("profiles")
      .select("id,username,full_name,avatar_url")
      .in("id", ids);

    if (profileError) throw profileError;
    const loadedPeople = (profiles ?? []) as Person[];
    setPeople(loadedPeople);
    return loadedPeople;
  }, []);

  const loadConversationPreviews = useCallback(async (uid: string, contacts: Person[]) => {
    const { data: conversations, error: conversationError } = await supabase
      .from("conversations")
      .select("id,user_one,user_two")
      .or(`user_one.eq.${uid},user_two.eq.${uid}`);

    if (conversationError) throw conversationError;

    const rows = conversations ?? [];
    if (!rows.length) {
      setConversationPreviews([]);
      return;
    }

    const conversationIds = rows.map((row: any) => row.id);
    const [{ data: messageRows, error: messageError }, { data: settingRows, error: settingsError }] = await Promise.all([
      supabase.from("messages")
        .select("id,conversation_id,sender_id,body,created_at,media_type,media_path,duration_seconds,reply_to_id")
        .in("conversation_id", conversationIds)
        .is("deleted_at", null)
        .order("created_at", { ascending: false }),
      supabase.from("conversation_user_settings")
        .select("conversation_id,user_id,is_pinned,is_archived,is_muted,is_marked_unread,last_read_at,pinned_at")
        .eq("user_id", uid)
        .in("conversation_id", conversationIds)
    ]);

    if (messageError) throw messageError;
    if (settingsError) throw settingsError;

    const latestByConversation = new Map<string, ChatMessage>();
    for (const message of (messageRows ?? []) as ChatMessage[]) {
      if (!latestByConversation.has(message.conversation_id)) {
        latestByConversation.set(message.conversation_id, message);
      }
    }

    const settingsByConversation = new Map<string, ConversationUserSettings>();
    for (const setting of (settingRows ?? []) as ConversationUserSettings[]) {
      settingsByConversation.set(setting.conversation_id, setting);
    }

    const previews = rows.map((row: any) => {
      const otherUserId = row.user_one === uid ? row.user_two : row.user_one;
      const person = contacts.find(contact => contact.id === otherUserId);
      if (!person) return null;

      const setting = settingsByConversation.get(row.id) ?? {
        conversation_id: row.id,
        user_id: uid,
        is_pinned: false,
        is_archived: false,
        is_muted: false,
        is_marked_unread: false,
        last_read_at: "1970-01-01T00:00:00.000Z",
        pinned_at: null
      };

      const unreadCount = ((messageRows ?? []) as ChatMessage[]).filter(message =>
        message.conversation_id === row.id &&
        message.sender_id !== uid &&
        new Date(message.created_at).getTime() > new Date(setting.last_read_at).getTime()
      ).length;

      return {
        id: row.id as string,
        person,
        lastMessage: latestByConversation.get(row.id) ?? null,
        settings: setting,
        unreadCount: setting.is_marked_unread ? Math.max(1, unreadCount) : unreadCount
      };
    }).filter(Boolean) as ConversationPreview[];

    previews.sort((a, b) => {
      if (a.settings.is_pinned !== b.settings.is_pinned) return a.settings.is_pinned ? -1 : 1;
      if (a.settings.is_pinned && b.settings.is_pinned) {
        const pinDifference = new Date(b.settings.pinned_at ?? 0).getTime() - new Date(a.settings.pinned_at ?? 0).getTime();
        if (pinDifference) return pinDifference;
      }
      const aTime = a.lastMessage ? new Date(a.lastMessage.created_at).getTime() : 0;
      const bTime = b.lastMessage ? new Date(b.lastMessage.created_at).getTime() : 0;
      return bTime - aTime;
    });

    setConversationPreviews(previews);
  }, []);

  const loadRequests = useCallback(async (uid: string) => {
    const { data, error } = await supabase.from("contacts")
      .select("id,requester_id,recipient_id,status")
      .eq("status", "pending")
      .or(`requester_id.eq.${uid},recipient_id.eq.${uid}`);

    if (error) throw error;

    const rows = data ?? [];
    const incomingRows = rows.filter((r: any) => r.recipient_id === uid);
    const outgoingRows = rows.filter((r: any) => r.requester_id === uid);

    setOutgoing(outgoingRows.map((r: any) => r.recipient_id));

    if (!incomingRows.length) {
      setIncoming([]);
      return;
    }

    const ids = incomingRows.map((r: any) => r.requester_id);

    const { data: profiles, error: profileError } = await supabase.from("profiles")
      .select("id,username,full_name,avatar_url")
      .in("id", ids);

    if (profileError) throw profileError;

    setIncoming(incomingRows.map((r: any) => ({
      id: r.id,
      requester_id: r.requester_id,
      profile: (profiles ?? []).find((p: any) => p.id === r.requester_id) as Person
    })).filter((r: any) => r.profile));
  }, []);

  const findPeople = async () => {
    const term = findQuery.trim().replace(/^@/, "");
    if (!term) {
      setFindResults([]);
      return;
    }

    setFindLoading(true);
    setNotice("");

    try {
      const { data, error } = await supabase.from("profiles")
        .select("id,username,full_name,avatar_url")
        .neq("id", userId)
        .or(`username.ilike.%${term}%,full_name.ilike.%${term}%`)
        .limit(20);

      if (error) throw error;
      setFindResults((data ?? []) as Person[]);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not search people.");
    } finally {
      setFindLoading(false);
    }
  };

  const sendContactRequest = async (person: Person) => {
    setRequestBusy(person.id);
    setNotice("");

    try {
      const { error } = await supabase.from("contacts").insert({
        requester_id: userId,
        recipient_id: person.id,
        status: "pending"
      });

      if (error) throw error;
      setOutgoing(current => [...current, person.id]);
    } catch (e) {
      setNotice(e instanceof Error ? e.message :
        "Could not send request. You may already have a connection.");
    } finally {
      setRequestBusy("");
    }
  };

  const respondToRequest = async (requestId: string, accept: boolean) => {
    setRequestBusy(requestId);
    setNotice("");

    try {
      const { error } = await supabase.from("contacts")
        .update({ status: accept ? "accepted" : "rejected" })
        .eq("id", requestId);

      if (error) throw error;

      setIncoming(current => current.filter(r => r.id !== requestId));
      if (accept) await loadPeople(userId);
    } catch (e) {
      setNotice(e instanceof Error ? e.message :
        "Could not update contact request.");
    } finally {
      setRequestBusy("");
    }
  };

  useEffect(() => {
    let alive = true;

    (async () => {
      try {
        const { data, error } = await supabase.auth.getUser();
        if (error) throw error;

        if (!data.user) {
          window.location.href = "/login";
          return;
        }

        if (!alive) return;

        setUserId(data.user.id);
        setUserName(
          data.user.user_metadata?.full_name ||
          data.user.email?.split("@")[0] ||
          "Your space"
        );

        const loadedPeople = await loadPeople(data.user.id);
        await loadConversationPreviews(data.user.id, loadedPeople);
        await loadRequests(data.user.id);
      } catch (e) {
        if (alive) {
          setNotice(e instanceof Error ? e.message :
            "We couldn't load your workspace.");
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [loadPeople, loadConversationPreviews, loadRequests]);

  const updateConversationSetting = async (
    conversation: ConversationPreview,
    patch: Partial<Pick<ConversationUserSettings, "is_pinned" | "is_archived" | "is_muted" | "is_marked_unread" | "last_read_at" | "pinned_at">>
  ) => {
    if (!userId) return;
    setNotice("");

    const next = {
      conversation_id: conversation.id,
      user_id: userId,
      is_pinned: patch.is_pinned ?? conversation.settings.is_pinned,
      is_archived: patch.is_archived ?? conversation.settings.is_archived,
      is_muted: patch.is_muted ?? conversation.settings.is_muted,
      is_marked_unread: patch.is_marked_unread ?? conversation.settings.is_marked_unread,
      last_read_at: patch.last_read_at ?? conversation.settings.last_read_at,
      pinned_at: patch.pinned_at === undefined ? conversation.settings.pinned_at : patch.pinned_at,
      updated_at: new Date().toISOString()
    };

    const { error } = await supabase.from("conversation_user_settings")
      .upsert(next, { onConflict: "conversation_id,user_id" });

    if (error) {
      setNotice(error.message);
      return;
    }

    setOpenConversationMenu("");
    await loadConversationPreviews(userId, people);
  };

  const markConversationRead = async (id: string) => {
    if (!userId) return;
    const now = new Date().toISOString();

    const { error } = await supabase.from("conversation_user_settings")
      .upsert({
        conversation_id: id,
        user_id: userId,
        is_marked_unread: false,
        last_read_at: now,
        updated_at: now
      }, { onConflict: "conversation_id,user_id" });

    if (error) setNotice(error.message);
  };

  const openChat = async (person: Person) => {
    setOpenConversationMenu("");
    setSelected(person);
    setMessages([]);
    setConversationId("");
    setReplyingTo(null);
    setDraft("");
    setSection("Messages");
    setNotice("");

    try {
      const [a, b] = [userId, person.id].sort();

      let { data: convo, error } = await supabase.from("conversations")
        .select("id")
        .eq("user_one", a)
        .eq("user_two", b)
        .maybeSingle();

      if (error) throw error;

      if (!convo) {
        const created = await supabase.from("conversations")
          .insert({ user_one: a, user_two: b })
          .select("id")
          .single();

        if (created.error) {
          const retry = await supabase.from("conversations")
            .select("id")
            .eq("user_one", a)
            .eq("user_two", b)
            .single();

          if (retry.error) throw created.error;
          convo = retry.data;
        } else {
          convo = created.data;
        }
      }

      const id = convo!.id as string;

      const result = await supabase.from("messages")
        .select(
          "id,conversation_id,sender_id,body,created_at,media_type,media_path,duration_seconds,reply_to_id"
        )
        .eq("conversation_id", id)
        .is("deleted_at", null)
        .order("created_at", { ascending: true });

      if (result.error) throw result.error;

      setConversationId(id);
      setMessages((result.data ?? []) as ChatMessage[]);
      await markConversationRead(id);
      await loadConversationPreviews(userId, people);
    } catch (e) {
      setNotice(e instanceof Error ? e.message :
        "Unable to open conversation.");
    }
  };

  useEffect(() => {
    if (!conversationId) return;

    const channel = supabase.channel(`stumzy-live-${conversationId}`)
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "messages",
        filter: `conversation_id=eq.${conversationId}`
      }, payload => {
        const incomingMessage = payload.new as ChatMessage;

        setMessages(current =>
          current.some(m => m.id === incomingMessage.id)
            ? current
            : [...current, incomingMessage]
        );

        void loadConversationPreviews(userId, people);
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [conversationId, loadConversationPreviews, userId, people]);

  const sendMessage = async (event: FormEvent) => {
    event.preventDefault();

    const body = draft.trim();
    if (!body || !conversationId || !userId || sending) return;

    setSending(true);
    setNotice("");

    try {
      const { data, error } = await supabase.from("messages")
        .insert({
          conversation_id: conversationId,
          sender_id: userId,
          body,
          reply_to_id: replyingTo?.id ?? null
        })
        .select(
          "id,conversation_id,sender_id,body,created_at,media_type,media_path,duration_seconds,reply_to_id"
        )
        .single();

      if (error) throw error;

      setMessages(current =>
        current.some(m => m.id === data.id)
          ? current
          : [...current, data as ChatMessage]
      );

      setDraft("");
      setReplyingTo(null);
      void loadConversationPreviews(userId, people);
    } catch (e) {
      setNotice(e instanceof Error ? e.message :
        "Message could not be sent.");
    } finally {
      setSending(false);
    }
  };

  const addVoiceMessage = (message: ChatMessage) => {
    setMessages(current =>
      current.some(m => m.id === message.id)
        ? current
        : [...current, message]
    );
  };

  const saveMessageToVault = async (messageId: string) => {
    if (!userId || savingVaultId) return;

    setSavingVaultId(messageId);
    setNotice("");

    try {
      const { error } = await supabase.rpc("save_message_to_vault", {
        p_message_id: messageId
      });

      if (error) throw error;
      setNotice("Message saved to your Message Vault.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message :
        "Could not save this message to your Vault.");
    } finally {
      setSavingVaultId("");
    }
  };

  const filteredPeople = useMemo(
    () => people.filter(p =>
      `${p.full_name ?? ""} ${p.username ?? ""}`
        .toLowerCase().includes(search.toLowerCase())
    ),
    [people, search]
  );

  const filteredConversations = useMemo(
    () => conversationPreviews.filter(item =>
      item.settings.is_archived === (conversationFilter === "archived") &&
      `${item.person.full_name ?? ""} ${item.person.username ?? ""}`
        .toLowerCase().includes(search.toLowerCase())
    ),
    [conversationPreviews, search, conversationFilter]
  );

  const shell = dark
    ? "bg-[#090d19] text-[#f4f1ff]"
    : "bg-[#f4f3fa] text-[#211c35]";

  const panel = dark
    ? "bg-[#101729] border-white/[.07]"
    : "bg-white border-[#e8e4f1]";

  const muted = dark ? "text-[#8f96ad]" : "text-[#88839b]";

  const changeSection = (next: Section) => {
    if (next === "Settings") {
      window.location.href = "/settings";
      return;
    }

    setSection(next);
    setSelected(null);
    setConversationId("");
    setReplyingTo(null);
    setDraft("");
    setMobileNav(false);
    setNotice("");
  };

  useEffect(() => {
    if (!mobileNav) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileNav(false);
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileNav]);

  const signOut = async () => {
    await supabase.auth.signOut();
    window.location.href = "/login";
  };

  const replyPreviewText = (message: ChatMessage) =>
    message.media_type === "audio"
      ? "🎙 Voice message"
      : message.body || "Attachment";

  return (
    <main className={`h-screen min-h-[650px] overflow-hidden ${shell}`}>
      <div className="flex h-full">
        {mobileNav && (
          <button
            type="button"
            aria-label="Close navigation menu"
            onPointerDown={(event) => { event.preventDefault(); setMobileNav(false); }}
            onClick={() => setMobileNav(false)}
            className="fixed inset-0 z-[49] bg-black/55 lg:hidden"
          />
        )}

        <aside
          id="stumzy-mobile-navigation"
          className={`fixed inset-y-0 left-0 z-[50] flex h-dvh max-h-dvh w-[min(85vw,320px)] flex-col overflow-y-auto overscroll-contain border-r p-5 touch-pan-y transition-transform duration-300 lg:static lg:z-auto lg:h-auto lg:max-h-none lg:w-[82px] lg:translate-x-0 lg:items-center lg:overflow-visible lg:px-3 ${panel} ${mobileNav ? "translate-x-0" : "-translate-x-full"}`}
        >
          <div className="mb-9 flex w-full items-center gap-3 lg:justify-center">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 text-xl font-black text-white shadow-xl shadow-violet-900/30">
              S
            </div>
            <div className="lg:hidden">
              <p className="text-xs font-black tracking-[.2em] text-violet-400">STUMZY</p>
              <p className={`text-[10px] ${muted}`}>Your world, connected</p>
            </div>
            <button
              type="button"
              aria-label="Close navigation menu"
              aria-controls="stumzy-mobile-navigation"
              aria-expanded={mobileNav}
              onPointerDown={(event) => { event.preventDefault(); setMobileNav(false); }}
            onClick={() => setMobileNav(false)}
              className="ml-auto flex h-12 w-12 shrink-0 touch-manipulation items-center justify-center rounded-xl text-slate-300 hover:bg-white/10 active:bg-white/15 lg:hidden"
            >
              <X size={24} strokeWidth={2.5}/>
            </button>
          </div>

          <nav className="flex flex-1 flex-col gap-2">
            {navigation.map(item => {
              const Icon = item.icon;
              const active = section === item.label;

              return (
                <button
                  key={item.label}
                  onClick={() => changeSection(item.label)}
                  title={item.label}
                  className={`group flex h-11 items-center gap-3 rounded-2xl px-3 text-left transition lg:w-12 lg:justify-center lg:px-0 ${active ? "bg-violet-500/15 text-violet-300 ring-1 ring-violet-400/15" : `${muted} hover:bg-violet-500/[.08] hover:text-violet-300`}`}
                >
                  <Icon size={19}/>
                  <span className="text-xs font-semibold lg:hidden">{item.label}</span>
                  {item.note && (
                    <span className="ml-auto rounded-full bg-violet-500/15 px-2 py-1 text-[8px] font-bold text-violet-300 lg:hidden">
                      {item.note}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="mt-4 flex w-full flex-col gap-2">
            <a href="/report" title="Report an account" className={`flex h-10 items-center gap-3 rounded-xl px-3 text-xs font-semibold transition lg:w-12 lg:justify-center lg:px-0 ${muted} hover:bg-violet-500/10 hover:text-violet-300`}>
              <ShieldCheck size={18}/>
              <span className="lg:hidden">Report an account</span>
            </a>
            <a href="/appeal" title="Account review" className={`flex h-10 items-center gap-3 rounded-xl px-3 text-xs font-semibold transition lg:w-12 lg:justify-center lg:px-0 ${muted} hover:bg-violet-500/10 hover:text-violet-300`}>
              <CircleHelp size={18}/>
              <span className="lg:hidden">Account review</span>
            </a>
          </div>

          <div className="mt-5 flex w-full flex-col items-center gap-3">
            <button onClick={() => setDark(v => !v)} title="Toggle theme" className={`flex h-11 w-11 items-center justify-center rounded-2xl ${muted} hover:bg-violet-500/10`}>
              {dark ? <Sun size={18}/> : <Moon size={18}/>}
            </button>
            <button onClick={signOut} title="Sign out" className={`flex h-11 w-11 items-center justify-center rounded-2xl ${muted} hover:bg-red-500/10 hover:text-red-400`}>
              <LogOut size={18}/>
            </button>
          </div>
        </aside>

        <section className="flex min-w-0 flex-1">
          <aside className={`hidden w-[320px] shrink-0 flex-col border-r lg:flex ${panel}`}>
            <div className="px-6 pb-5 pt-7">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-bold tracking-[.28em] text-violet-400">STUMZY MESSENGER</p>
                  <h1 className="mt-2 text-[26px] font-extrabold tracking-[-1px]">{section}</h1>
                </div>
                <button onClick={() => changeSection("People")} className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-600 text-white shadow-lg shadow-violet-900/30">
                  <Plus size={18}/>
                </button>
              </div>

              <div className={`mt-6 flex h-11 items-center gap-2 rounded-xl border px-3 ${dark ? "border-white/[.08] bg-[#0b1221]" : "border-[#e8e4f1] bg-[#f8f7fc]"}`}>
                <Search size={16} className={muted}/>
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder={section === "Messages" ? "Search chats..." : "Search people..."}
                  className="w-full bg-transparent text-xs outline-none placeholder:text-slate-500"
                />
              </div>
            </div>

            {section === "Messages" || section === "People" ? (
              <div className="stumzy-scrollbar flex-1 overflow-y-auto px-3">
                {section === "Messages" && (
                  <div className="mb-3 flex gap-2 px-2">
                    <button onClick={() => setConversationFilter("active")} className={`flex-1 rounded-xl px-3 py-2 text-[10px] font-bold transition ${conversationFilter === "active" ? "bg-violet-600 text-white" : `${muted} hover:bg-violet-500/10`}`}>
                      Chats
                    </button>
                    <button onClick={() => setConversationFilter("archived")} className={`flex-1 rounded-xl px-3 py-2 text-[10px] font-bold transition ${conversationFilter === "archived" ? "bg-violet-600 text-white" : `${muted} hover:bg-violet-500/10`}`}>
                      Archived ({conversationPreviews.filter(item => item.settings.is_archived).length})
                    </button>
                  </div>
                )}

                <div className={`px-3 pb-3 pt-1 text-[10px] font-bold uppercase tracking-[.18em] ${muted}`}>
                  {section === "Messages" ? (conversationFilter === "archived" ? "Archived chats" : "Recent chats") : "Your people"}
                  <span className="ml-1 opacity-60">
                    {section === "Messages" ? filteredConversations.length : filteredPeople.length}
                  </span>
                </div>

                {loading ? (
                  <p className={`px-4 py-8 text-xs ${muted}`}>Loading your conversations…</p>
                ) : section === "Messages" ? (
                  filteredConversations.length ? (
                    filteredConversations.map(item => {
                      const p = item.person;
                      const last = item.lastMessage;
                      const preview = !last
                        ? "Start a conversation"
                        : last.media_type === "audio"
                          ? "🎙 Voice message"
                          : last.body || "Attachment";

                      return (
                        <div key={item.id} className={`relative mb-1 rounded-2xl transition ${selected?.id === p.id ? "bg-violet-500/15" : "hover:bg-violet-500/[.07]"}`}>
                          <button
                            onClick={() => void openChat(p)}
                            className="flex w-full items-center gap-3 rounded-2xl p-3 pr-10 text-left"
                          >
                            <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-[15px] bg-gradient-to-br from-violet-500/25 to-indigo-500/20 text-sm font-bold text-violet-300">
                              {p.avatar_url
                                ? <img src={p.avatar_url} alt="" className="h-full w-full object-cover"/>
                                : initials(p.full_name || p.username || "S")}
                              {item.unreadCount > 0 && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-[#101729] bg-violet-400"/>}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="truncate text-[13px] font-semibold">{p.full_name || p.username || "Stumzy user"}</p>
                                {last && <span className={`shrink-0 text-[9px] ${muted}`}>{clock(last.created_at)}</span>}
                              </div>
                              <div className="mt-1 flex items-center gap-1.5">
                                <p className={`min-w-0 flex-1 truncate text-[10px] ${muted}`}>{preview}</p>
                                {item.settings.is_pinned && <Pin size={10} className="shrink-0 text-violet-400"/>}
                                {item.settings.is_muted && <VolumeX size={10} className={`shrink-0 ${muted}`}/>}
                                {item.unreadCount > 0 && <span className="shrink-0 rounded-full bg-violet-600 px-1.5 py-0.5 text-[9px] font-bold text-white">{item.unreadCount > 99 ? "99+" : item.unreadCount}</span>}
                              </div>
                            </div>
                          </button>

                          <button
                            onClick={() => setOpenConversationMenu(current => current === item.id ? "" : item.id)}
                            title="Conversation options"
                            className={`absolute right-2 top-3 rounded-lg p-1 ${muted} hover:bg-violet-500/15 hover:text-violet-400`}
                          ><MoreHorizontal size={16}/></button>

                          {openConversationMenu === item.id && (
                            <div className={`absolute right-2 top-10 z-30 w-48 rounded-xl border p-1.5 shadow-2xl ${dark ? "border-white/10 bg-[#182238]" : "border-[#e8e4f1] bg-white"}`}>
                              <button onClick={() => void updateConversationSetting(item, { is_pinned: !item.settings.is_pinned, pinned_at: item.settings.is_pinned ? null : new Date().toISOString() })} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-[10px] hover:bg-violet-500/10"><Pin size={13}/>{item.settings.is_pinned ? "Unpin chat" : "Pin chat"}</button>
                              <button onClick={() => void updateConversationSetting(item, { is_archived: !item.settings.is_archived })} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-[10px] hover:bg-violet-500/10">{item.settings.is_archived ? <RotateCcw size={13}/> : <Archive size={13}/>}{item.settings.is_archived ? "Restore chat" : "Archive chat"}</button>
                              <button onClick={() => void updateConversationSetting(item, { is_muted: !item.settings.is_muted })} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-[10px] hover:bg-violet-500/10"><VolumeX size={13}/>{item.settings.is_muted ? "Unmute chat" : "Mute chat"}</button>
                              <button onClick={() => void updateConversationSetting(item, { is_marked_unread: !item.settings.is_marked_unread, last_read_at: item.settings.is_marked_unread ? new Date().toISOString() : item.settings.last_read_at })} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-[10px] hover:bg-violet-500/10"><Mail size={13}/>{item.settings.is_marked_unread ? "Mark as read" : "Mark as unread"}</button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div className={`px-5 py-12 text-center ${muted}`}>
                      <MessageCircle size={25} className="mx-auto mb-3 opacity-50"/>
                      <p className="text-xs font-semibold">{search.trim() ? "No matching chats" : conversationFilter === "archived" ? "No archived chats" : "No conversations yet"}</p>
                      <p className="mt-2 text-[10px] leading-5">{conversationFilter === "archived" ? "Chats you archive will appear here." : "Choose someone from your people to start a private conversation."}</p>
                      <button onClick={() => { changeSection("People"); setSearch(""); }} className="mt-4 rounded-xl bg-violet-600 px-4 py-2.5 text-[10px] font-semibold text-white">
                        Find people
                      </button>
                    </div>
                  )
                ) : filteredPeople.length ? (
                  filteredPeople.map(p => (
                    <button
                      key={p.id}
                      onClick={() => void openChat(p)}
                      className={`mb-1 flex w-full items-center gap-3 rounded-2xl p-3 text-left transition ${selected?.id === p.id ? "bg-violet-500/15" : "hover:bg-violet-500/[.07]"}`}
                    >
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-[15px] bg-gradient-to-br from-violet-500/25 to-indigo-500/20 text-sm font-bold text-violet-300">
                        {p.avatar_url
                          ? <img src={p.avatar_url} alt="" className="h-full w-full object-cover"/>
                          : initials(p.full_name || p.username || "S")}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-semibold">{p.full_name || p.username || "Stumzy user"}</p>
                        <p className={`mt-1 truncate text-[10px] ${muted}`}>@{p.username || "stumzy-user"}</p>
                      </div>
                      {selected?.id === p.id && <span className="h-2 w-2 rounded-full bg-violet-400"/>}
                    </button>
                  ))
                ) : (
                  <div className={`px-5 py-12 text-center ${muted}`}>
                    <Users size={25} className="mx-auto mb-3 opacity-50"/>
                    <p className="text-xs font-semibold">No contacts yet</p>
                    <p className="mt-2 text-[10px] leading-5">Find people and accept contact requests to start connecting.</p>
                    <button onClick={() => { changeSection("People"); setFindQuery(""); setFindResults([]); }} className="mt-4 rounded-xl bg-violet-600 px-4 py-2.5 text-[10px] font-semibold text-white">
                      Find people
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className={`flex-1 px-6 py-8 ${muted}`}>
                <div className="rounded-2xl border border-dashed border-current/20 p-5 text-center">
                  <Sparkles size={23} className="mx-auto mb-3 text-violet-400"/>
                  <p className="text-xs font-semibold text-current">{section}</p>
                  <p className="mt-2 text-[11px] leading-5">
                    {section === "Scheduled"
                      ? "Plan messages and keep track of when you want them sent."
                      : section === "Message Vault"
                        ? "Your saved messages are private to your account."
                        : section === "Calls"
                          ? "Voice and video calls with your STUMZY contacts."
                          : section === "Stumzy AI"
                            ? "Chat with your AI assistant and create images from your imagination."
                            : section === "Communities"
                              ? "Create communities, meet people and talk together."
                              : section === "Moments"
                                ? "Share photos and videos with your accepted contacts. Updates disappear after 24 hours."
                                : `Your ${section.toLowerCase()} space is ready to be built into the STUMZY experience.`}
                  </p>
                </div>
              </div>
            )}

            <div className={`border-t px-5 py-4 ${dark ? "border-white/[.07]" : "border-[#e8e4f1]"}`}>
              <p className={`text-[9px] ${muted}`}>PRIVATE · CONNECTED <span className="float-right">V 1.0</span></p>
            </div>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            <header className={`flex h-[76px] shrink-0 items-center justify-between border-b px-4 md:px-7 ${dark ? "border-white/[.07]" : "border-[#e8e4f1]"}`}>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label="Open navigation menu"
                  aria-controls="stumzy-mobile-navigation"
                  aria-expanded={mobileNav}
                  onPointerDown={(event) => { event.preventDefault(); setMobileNav(true); }}
                  onClick={() => setMobileNav(true)}
                  className={`touch-manipulation rounded-xl p-2 lg:hidden ${muted}`}
                >
                  <Menu size={19}/>
                </button>
                <div>
                  <p className={`text-[9px] font-bold uppercase tracking-[.25em] ${muted}`}>YOUR PERSONAL SPACE</p>
                  <h2 className="mt-1 text-sm font-bold">{selected ? (selected.full_name || selected.username) : section}</h2>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button className={`hidden rounded-xl p-2.5 sm:block ${muted} hover:bg-violet-500/10`} title="Notifications">
                  <Bell size={17}/>
                </button>
                <div className="flex items-center gap-2 rounded-full border border-violet-400/15 bg-violet-500/[.08] py-1 pl-1 pr-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 text-[11px] font-bold text-white">
                    {initials(userName)}
                  </div>
                  <span className="hidden max-w-[120px] truncate text-[10px] font-semibold sm:block">{userName}</span>
                  <ChevronDown size={13} className={muted}/>
                </div>
              </div>
            </header>

            {notice && (
              <div className="mx-5 mt-3 rounded-xl border border-amber-400/20 bg-amber-400/[.08] px-4 py-2 text-xs text-amber-200">
                {notice}
              </div>
            )}

            {section === "Moments" ? (
              userId ? (
                <div className="stumzy-scrollbar min-h-0 flex-1 overflow-y-auto">
                  <Moments userId={userId} dark={dark}/>
                </div>
              ) : (
                <div className={`flex-1 p-10 text-center text-sm ${muted}`}>Loading your account...</div>
              )
            ) : section === "Communities" ? (
              <Communities userId={userId} dark={dark}/>
            ) : section === "Stumzy AI" ? (
              <StumzyAI dark={dark}/>
            ) : section === "Calls" ? (
              <Calls userId={userId} people={people} dark={dark}/>
            ) : section === "Message Vault" ? (
              <div className="stumzy-scrollbar flex-1 overflow-y-auto">
                {userId
                  ? <MessageVault userId={userId} dark={dark}/>
                  : <div className={`p-10 text-center text-sm ${muted}`}>Loading your account...</div>}
              </div>
            ) : section === "Scheduled" ? (
              <div className="stumzy-scrollbar flex-1 overflow-y-auto">
                {userId
                  ? <ScheduledMessages userId={userId} people={people} dark={dark}/>
                  : <div className={`p-10 text-center text-sm ${muted}`}>Loading your account...</div>}
              </div>
            ) : section === "People" ? (
              <div className="stumzy-scrollbar flex-1 overflow-y-auto p-5 md:p-9">
                <div className="mx-auto max-w-4xl">
                  <p className="text-[10px] font-bold tracking-[.28em] text-violet-400">GROW YOUR CIRCLE</p>
                  <h1 className="mt-2 text-3xl font-extrabold tracking-[-1.5px] md:text-4xl">Find people<span className="text-violet-400">.</span></h1>
                  <p className={`mt-2 text-sm ${muted}`}>Search STUMZY by name or username and connect with people.</p>

                  <form onSubmit={e => { e.preventDefault(); void findPeople(); }} className={`mt-7 flex gap-2 rounded-2xl border p-2 ${dark ? "border-white/[.09] bg-[#111a2d]" : "border-[#e8e4f1] bg-white"}`}>
                    <Search size={19} className={`ml-2 mt-3 shrink-0 ${muted}`}/>
                    <input value={findQuery} onChange={e => setFindQuery(e.target.value)} placeholder="Search name or @username…" className="min-w-0 flex-1 bg-transparent px-2 text-sm outline-none"/>
                    <button type="submit" disabled={!findQuery.trim() || findLoading} className="rounded-xl bg-violet-600 px-5 py-3 text-xs font-bold text-white disabled:opacity-50">
                      {findLoading ? "Searching…" : "Search"}
                    </button>
                  </form>

                  <div className="mt-8">
                    <h2 className="mb-3 text-sm font-bold">Search results</h2>
                    {findResults.length ? (
                      <div className="grid gap-3 sm:grid-cols-2">
                        {findResults.map(person => (
                          <div key={person.id} className={`flex items-center gap-3 rounded-2xl border p-4 ${panel}`}>
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-violet-500/15 font-bold text-violet-300">
                              {person.avatar_url
                                ? <img src={person.avatar_url} alt="" className="h-full w-full object-cover"/>
                                : initials(person.full_name || person.username || "S")}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold">{person.full_name || person.username || "STUMZY user"}</p>
                              <p className={`mt-1 truncate text-xs ${muted}`}>@{person.username || "no-username"}</p>
                            </div>
                            {people.some(p => p.id === person.id) ? (
                              <span className="text-[10px] font-semibold text-emerald-400">Connected</span>
                            ) : outgoing.includes(person.id) ? (
                              <span className={`text-[10px] font-semibold ${muted}`}>Requested</span>
                            ) : (
                              <button onClick={() => void sendContactRequest(person)} disabled={!!requestBusy} className="rounded-xl bg-violet-600 px-3 py-2 text-[10px] font-bold text-white disabled:opacity-50">
                                {requestBusy === person.id ? "Sending…" : "Add"}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className={`rounded-2xl border border-dashed p-8 text-center ${dark ? "border-white/10" : "border-[#e8e4f1]"}`}>
                        <Users size={25} className={`mx-auto mb-3 ${muted}`}/>
                        <p className="text-xs font-semibold">{findQuery.trim() ? (findLoading ? "Searching STUMZY…" : "No results yet") : "Search for someone"}</p>
                        <p className={`mt-2 text-[11px] ${muted}`}>Enter a name or username above to discover people.</p>
                      </div>
                    )}
                  </div>

                  <div className="mt-9">
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="text-sm font-bold">Incoming requests</h2>
                      <span className={`text-xs ${muted}`}>{incoming.length}</span>
                    </div>

                    {incoming.length ? (
                      <div className="grid gap-3 sm:grid-cols-2">
                        {incoming.map(request => (
                          <div key={request.id} className={`flex items-center gap-3 rounded-2xl border p-4 ${panel}`}>
                            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-500/15 text-sm font-bold text-violet-300">
                              {initials(request.profile.full_name || request.profile.username || "S")}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold">{request.profile.full_name || request.profile.username}</p>
                              <p className={`mt-1 text-[10px] ${muted}`}>@{request.profile.username || "stumzy-user"}</p>
                            </div>
                            <button onClick={() => void respondToRequest(request.id, true)} disabled={!!requestBusy} className="rounded-lg bg-violet-600 px-3 py-2 text-[10px] font-bold text-white">Accept</button>
                            <button onClick={() => void respondToRequest(request.id, false)} disabled={!!requestBusy} className={`rounded-lg px-2 py-2 text-[10px] font-semibold ${muted}`}>Decline</button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className={`rounded-2xl border border-dashed p-5 text-center text-xs ${muted} ${dark ? "border-white/10" : "border-[#e8e4f1]"}`}>
                        No incoming requests right now.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ) : section === "Messages" && selected ? (
              <>
                <div className={`flex items-center justify-between border-b px-5 py-3 ${dark ? "border-white/[.06]" : "border-[#e8e4f1]"}`}>
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl bg-violet-500/15 text-xs font-bold text-violet-300">
                      {selected.avatar_url
                        ? <img src={selected.avatar_url} alt="" className="h-full w-full object-cover"/>
                        : initials(selected.full_name || selected.username || "S")}
                    </div>
                    <div>
                      <p className="text-xs font-semibold">{selected.full_name || selected.username}</p>
                      <p className={`mt-1 text-[9px] ${muted}`}>STUMZY CONTACT</p>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <button onClick={() => changeSection("Calls")} className={`rounded-xl p-2 ${muted}`} title="Open voice and video calls"><Phone size={17}/></button>
                    <button onClick={() => changeSection("Calls")} className={`rounded-xl p-2 ${muted}`} title="Open video calls"><Video size={17}/></button>
                    <button className={`rounded-xl p-2 ${muted}`} title="More"><MoreHorizontal size={18}/></button>
                  </div>
                </div>

                <div className="stumzy-scrollbar flex-1 overflow-y-auto px-4 py-6 md:px-8">
                  <div className="mx-auto flex max-w-3xl flex-col gap-3">
                    {messages.length === 0 ? (
                      <div className="flex flex-1 flex-col items-center justify-center py-24 text-center">
                        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-[22px] bg-violet-500/15 text-violet-300">
                          <MessageCircle size={28}/>
                        </div>
                        <p className="text-sm font-semibold">Start a conversation</p>
                        <p className={`mt-2 text-xs ${muted}`}>Send a message or record a voice note.</p>
                      </div>
                    ) : (
                      messages.map(m => {
                        const originalMessage = m.reply_to_id
                          ? messages.find(message => message.id === m.reply_to_id)
                          : null;

                        return (
                          <div key={m.id} className={`flex ${m.sender_id === userId ? "justify-end" : "justify-start"}`}>
                            <div className="flex max-w-[85%] flex-col">
                              {m.reply_to_id && (
                                <div className={`mb-1 rounded-xl border-l-[3px] px-3 py-2 text-[10px] ${
                                  m.sender_id === userId
                                    ? "border-violet-300 bg-violet-500/15 text-violet-100"
                                    : dark
                                      ? "border-violet-400 bg-[#202d45] text-slate-200"
                                      : "border-violet-500 bg-violet-50 text-slate-700"
                                }`}>
                                  <p className="mb-1 font-bold text-violet-400">
                                    {originalMessage
                                      ? originalMessage.sender_id === userId
                                        ? "You"
                                        : (selected.full_name || selected.username || "Contact")
                                      : "Original message"}
                                  </p>
                                  <p className="line-clamp-2 break-words opacity-90">
                                    {originalMessage
                                      ? replyPreviewText(originalMessage)
                                      : "Original message unavailable"}
                                  </p>
                                </div>
                              )}

                              {m.media_type === "audio" && m.media_path ? (
                                <VoiceNoteBubble
                                  message={m}
                                  mine={m.sender_id === userId}
                                  dark={dark}
                                />
                              ) : (
                                <div className={`rounded-[19px] px-4 py-3 text-[13px] leading-6 ${m.sender_id === userId ? "rounded-br-md bg-gradient-to-br from-violet-600 to-indigo-600 text-white" : dark ? "rounded-bl-md bg-[#1a2438]" : "rounded-bl-md bg-[#f0eef7] text-[#29243a]"}`}>
                                  {m.body}
                                  <div className={`mt-1 flex items-center justify-end gap-1 text-[9px] ${m.sender_id === userId ? "text-violet-100/70" : muted}`}>
                                    {clock(m.created_at)}
                                    {m.sender_id === userId && <Check size={12}/>}
                                  </div>
                                </div>
                              )}

                              <div className={`mt-1 flex items-center gap-2 ${m.sender_id === userId ? "justify-end" : "justify-start"}`}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyingTo(m);
                                    setDraft("");
                                  }}
                                  title="Reply to this message"
                                  className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold transition hover:bg-violet-500/10 hover:text-violet-400 ${muted}`}
                                >
                                  <Reply size={12}/>
                                  Reply
                                </button>

                                <button
                                  type="button"
                                  onClick={() => void saveMessageToVault(m.id)}
                                  disabled={!!savingVaultId}
                                  title="Save this message to your private Vault"
                                  className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-[10px] font-semibold transition hover:bg-violet-500/10 hover:text-violet-400 disabled:opacity-50 ${muted}`}
                                >
                                  <LockKeyhole size={11}/>
                                  {savingVaultId === m.id ? "Saving..." : "Save to Vault"}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className={`border-t p-4 md:px-7 md:py-5 ${dark ? "border-white/[.07]" : "border-[#e8e4f1]"}`}>
                  <div className="mx-auto max-w-3xl space-y-3">
                    {replyingTo && (
                      <div className={`flex items-center gap-3 rounded-xl border-l-4 border-violet-500 px-3 py-2.5 ${dark ? "bg-[#172238]" : "bg-violet-50"}`}>
                        <Reply size={17} className="shrink-0 text-violet-400"/>
                        <div className="min-w-0 flex-1">
                          <p className="text-[10px] font-bold text-violet-400">
                            Replying to {replyingTo.sender_id === userId ? "yourself" : (selected.full_name || selected.username || "contact")}
                          </p>
                          <p className={`mt-1 truncate text-[11px] ${muted}`}>
                            {replyPreviewText(replyingTo)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setReplyingTo(null)}
                          title="Cancel reply"
                          className={`rounded-lg p-1.5 ${muted} hover:bg-violet-500/10 hover:text-violet-400`}
                        >
                          <X size={16}/>
                        </button>
                      </div>
                    )}

                    <form onSubmit={sendMessage} className={`rounded-[20px] border p-2 ${dark ? "border-white/[.09] bg-[#111a2d]" : "border-[#e8e4f1] bg-white"}`}>
                      <textarea
                        value={draft}
                        onChange={e => setDraft(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            e.currentTarget.form?.requestSubmit();
                          }
                        }}
                        rows={2}
                        placeholder={replyingTo ? "Write your reply…" : "Write a message…"}
                        className="min-h-[48px] w-full resize-y bg-transparent px-3 py-2 text-[13px] outline-none"
                      />
                      <div className="flex min-w-0 items-center gap-2 px-1 pb-1">
                        <div className={`flex min-w-0 flex-1 items-center gap-1 ${muted}`}>
                          <button type="button" className="shrink-0 rounded-lg p-2 hover:bg-violet-500/10" title="Attachments"><ImageIcon size={17}/></button>
                          {userId && conversationId && (
                            <VoiceNoteComposer
                              userId={userId}
                              conversationId={conversationId}
                              dark={dark}
                              onSent={addVoiceMessage}
                            />
                          )}
                        </div>
                        <button type="submit" disabled={!draft.trim() || !conversationId || sending} className="flex shrink-0 items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-900/25 disabled:opacity-40">
                          <Send size={14}/> Send
                        </button>
                      </div>
                    </form>
                  </div>
                  <p className={`mt-2 text-center text-[9px] ${muted}`}>ENTER TO SEND · SHIFT + ENTER FOR A NEW LINE</p>
                </div>
              </>
            ) : (
              <div className="stumzy-scrollbar flex-1 overflow-y-auto p-5 md:p-9">
                <div className="mx-auto max-w-5xl">
                  <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <p className="text-[10px] font-bold tracking-[.28em] text-violet-400">WELCOME BACK</p>
                      <h1 className="mt-2 text-3xl font-extrabold tracking-[-1.5px] md:text-4xl">
                        {userName}<span className="text-violet-400">.</span>
                      </h1>
                      <p className={`mt-2 text-sm ${muted}`}>Your conversations, communities and moments — all in one place.</p>
                    </div>
                    <button onClick={() => changeSection("People")} className="flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-3 text-xs font-semibold text-white shadow-lg shadow-violet-900/25 hover:bg-violet-500">
                      <Plus size={15}/> Start something new
                    </button>
                  </div>

                  <div className="relative mb-7 overflow-hidden rounded-[28px] border border-violet-400/15 bg-gradient-to-br from-[#251a4d] via-[#171d3d] to-[#11182b] p-6 md:p-8">
                    <div className="absolute -right-10 -top-20 h-64 w-64 rounded-full bg-violet-500/20 blur-3xl"/>
                    <div className="relative max-w-xl">
                      <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-violet-300/20 bg-white/[.06] px-3 py-1.5 text-[9px] font-bold tracking-[.18em] text-violet-200">
                        <Sparkles size={12}/> THE STUMZY EXPERIENCE
                      </div>
                      <h2 className="text-2xl font-extrabold leading-tight tracking-[-.8px] md:text-3xl">
                        Closer connections.<br/>
                        <span className="text-violet-300">More meaningful moments.</span>
                      </h2>
                      <p className="mt-3 max-w-md text-xs leading-6 text-violet-100/65">
                        A private space for the people, conversations and communities that matter most.
                      </p>
                      <button onClick={() => changeSection("Messages")} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#24194b]">
                        Open messages <ArrowUpRight size={14}/>
                      </button>
                    </div>
                  </div>

                  <div className="mb-4 flex items-center justify-between">
                    <h3 className="text-sm font-bold">Your STUMZY spaces</h3>
                    <span className={`text-[10px] ${muted}`}>ALL IN ONE PLACE</span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {navigation.filter(n => n.label !== "Settings").map(item => {
                      const Icon = item.icon;
                      const descriptions: Record<string, string> = {
                        "Messages": "Private conversations with your people.",
                        "People": "Find friends and grow your circle.",
                        "Moments": "Share little highlights from your day.",
                        "Communities": "Bring your favourite people together.",
                        "Stumzy AI": "Your intelligent creative companion.",
                        "Calls": "Voice and video, closer than ever.",
                        "Message Vault": "Keep important messages safe.",
                        "Scheduled": "Plan a message for the perfect moment."
                      };

                      return (
                        <button
                          key={item.label}
                          onClick={() => changeSection(item.label)}
                          className={`group rounded-[22px] border p-5 text-left transition hover:-translate-y-0.5 hover:border-violet-400/30 ${dark ? "border-white/[.07] bg-[#111a2b] hover:bg-[#151f34]" : "border-[#e8e4f1] bg-white hover:bg-[#fbfaff]"}`}
                        >
                          <div className="mb-5 flex items-center justify-between">
                            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-500/12 text-violet-400">
                              <Icon size={20}/>
                            </div>
                            <ArrowUpRight size={15} className={`${muted} transition group-hover:text-violet-400`}/>
                          </div>
                          <p className="text-sm font-bold">{item.label}</p>
                          <p className={`mt-2 text-[11px] leading-5 ${muted}`}>{descriptions[item.label]}</p>
                        </button>
                      );
                    })}
                  </div>

                  <div className={`mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-4 ${dark ? "border-white/[.07] bg-[#101729]" : "border-[#e8e4f1] bg-white"}`}>
                    <div className="flex items-center gap-3">
                      <ShieldCheck size={18} className="text-emerald-400"/>
                      <div>
                        <p className="text-xs font-semibold">Your privacy matters</p>
                        <p className={`mt-1 text-[10px] ${muted}`}>Your STUMZY space is personal and protected.</p>
                      </div>
                    </div>
                    <button onClick={() => changeSection("Settings")} className="text-[10px] font-semibold text-violet-400">
                      Privacy settings <ArrowUpRight size={12} className="inline"/>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
