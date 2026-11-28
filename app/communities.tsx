
"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  Users, Plus, Search, Hash, Megaphone, Send, ArrowLeft,
  Copy, LogOut, Settings, ShieldCheck, Crown, Link2,
  Loader2, X, Check, Globe, LockKeyhole, MessageCircle
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Community = {
  id: string;
  name: string;
  description: string;
  avatar_url: string | null;
  is_public: boolean;
  owner_id: string;
  created_at: string;
};

type Channel = {
  id: string;
  community_id: string;
  name: string;
  description: string;
  channel_type: "chat" | "announcement";
};

type CommunityMessage = {
  id: string;
  community_id: string;
  channel_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

type Membership = {
  community_id: string;
  user_id: string;
  role: string;
};

type Props = {
  userId: string;
  dark: boolean;
};

const supabase = createClient();

const initials = (value: string) =>
  value.trim().split(/\s+/).slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? "").join("") || "S";

const timeLabel = (value: string) =>
  new Date(value).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit"
  });

export default function Communities({ userId, dark }: Props) {
  const [communities, setCommunities] = useState<Community[]>([]);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [selected, setSelected] = useState<Community | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [activeChannel, setActiveChannel] = useState<Channel | null>(null);
  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin] = useState(false);
  const [showChannel, setShowChannel] = useState(false);
  const [communityName, setCommunityName] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [inviteCode, setInviteCode] = useState("");
  const [channelName, setChannelName] = useState("");
  const [channelType, setChannelType] = useState<"chat" | "announcement">("chat");
  const [busy, setBusy] = useState(false);
  const [inviteLink, setInviteLink] = useState("");

  const myRole =
    memberships.find(m => m.community_id === selected?.id)?.role ?? "";

  const canManage = ["owner", "admin"].includes(myRole);

  const muted = dark ? "text-[#929ab0]" : "text-[#89839b]";
  const card = dark
    ? "border-white/[.08] bg-[#111a2b]"
    : "border-[#e8e4f1] bg-white";
  const field = dark
    ? "border-white/[.09] bg-[#0b1221] text-white"
    : "border-[#e8e4f1] bg-white text-[#211c35]";

  const loadCommunities = useCallback(async () => {
    if (!userId) return;

    setLoading(true);
    setNotice("");

    try {
      const [communityResult, membershipResult] = await Promise.all([
        supabase.from("stumzy_communities")
          .select("id,name,description,avatar_url,is_public,owner_id,created_at")
          .order("created_at", { ascending: false }),

        supabase.from("stumzy_community_members")
          .select("community_id,user_id,role")
          .eq("user_id", userId)
      ]);

      if (communityResult.error) throw communityResult.error;
      if (membershipResult.error) throw membershipResult.error;

      setCommunities((communityResult.data ?? []) as Community[]);
      setMemberships((membershipResult.data ?? []) as Membership[]);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not load communities.");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadCommunities();
  }, [loadCommunities]);

  const openCommunity = async (community: Community) => {
    setSelected(community);
    setActiveChannel(null);
    setChannels([]);
    setMessages([]);
    setInviteLink("");
    setNotice("");

    try {
      const { data, error } = await supabase
        .from("stumzy_community_channels")
        .select("id,community_id,name,description,channel_type")
        .eq("community_id", community.id)
        .order("created_at", { ascending: true });

      if (error) throw error;

      const loadedChannels = (data ?? []) as Channel[];
      setChannels(loadedChannels);

      if (loadedChannels.length) {
        await openChannel(loadedChannels[0]);
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not open this community.");
    }
  };

  const openChannel = async (channel: Channel) => {
    setActiveChannel(channel);
    setMessages([]);
    setNotice("");

    const { data, error } = await supabase
      .from("stumzy_community_messages")
      .select("id,community_id,channel_id,sender_id,body,created_at")
      .eq("channel_id", channel.id)
      .order("created_at", { ascending: true })
      .limit(200);

    if (error) {
      setNotice(error.message);
      return;
    }

    setMessages((data ?? []) as CommunityMessage[]);
  };

  useEffect(() => {
    if (!activeChannel) return;

    const channel = supabase
      .channel(`stumzy-community-${activeChannel.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "stumzy_community_messages",
          filter: `channel_id=eq.${activeChannel.id}`
        },
        payload => {
          const message = payload.new as CommunityMessage;
          setMessages(current =>
            current.some(m => m.id === message.id)
              ? current
              : [...current, message]
          );
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [activeChannel]);

  const createCommunity = async (event: FormEvent) => {
    event.preventDefault();

    if (!communityName.trim() || !userId || busy) return;

    setBusy(true);
    setNotice("");

    try {
      const { data, error } = await supabase
        .from("stumzy_communities")
        .insert({
          name: communityName.trim(),
          description: description.trim(),
          is_public: isPublic,
          owner_id: userId
        })
        .select("id,name,description,avatar_url,is_public,owner_id,created_at")
        .single();

      if (error) throw error;

      setCommunityName("");
      setDescription("");
      setIsPublic(true);
      setShowCreate(false);

      await loadCommunities();
      await openCommunity(data as Community);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not create your community.");
    } finally {
      setBusy(false);
    }
  };

  const joinCommunity = async (event: FormEvent) => {
    event.preventDefault();

    const code = inviteCode.trim();
    if (!code || busy) return;

    setBusy(true);
    setNotice("");

    try {
      const { data, error } = await supabase.rpc(
        "join_stumzy_community",
        { p_invite_code: code }
      );

      if (error) throw error;

      setInviteCode("");
      setShowJoin(false);
      await loadCommunities();

      const joined = communities.find(c => c.id === data);
      if (joined) {
        await openCommunity(joined);
      } else {
        const { data: community, error: communityError } = await supabase
          .from("stumzy_communities")
          .select("id,name,description,avatar_url,is_public,owner_id,created_at")
          .eq("id", data)
          .single();

        if (communityError) throw communityError;
        await openCommunity(community as Community);
      }

      setNotice("You joined the community successfully!");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not join this community.");
    } finally {
      setBusy(false);
    }
  };

  const sendMessage = async (event: FormEvent) => {
    event.preventDefault();

    const body = draft.trim();
    if (!body || !selected || !activeChannel || sending) return;

    setSending(true);
    setNotice("");

    try {
      const { data, error } = await supabase
        .from("stumzy_community_messages")
        .insert({
          community_id: selected.id,
          channel_id: activeChannel.id,
          sender_id: userId,
          body
        })
        .select("id,community_id,channel_id,sender_id,body,created_at")
        .single();

      if (error) throw error;

      setMessages(current =>
        current.some(m => m.id === data.id)
          ? current
          : [...current, data as CommunityMessage]
      );

      setDraft("");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Message could not be sent.");
    } finally {
      setSending(false);
    }
  };

  const createChannel = async (event: FormEvent) => {
    event.preventDefault();

    if (!selected || !channelName.trim() || busy) return;

    setBusy(true);
    setNotice("");

    try {
      const { data, error } = await supabase
        .from("stumzy_community_channels")
        .insert({
          community_id: selected.id,
          name: channelName.trim().toLowerCase().replace(/\s+/g, "-"),
          description: "",
          channel_type: channelType,
          created_by: userId
        })
        .select("id,community_id,name,description,channel_type")
        .single();

      if (error) throw error;

      setChannels(current => [...current, data as Channel]);
      setChannelName("");
      setShowChannel(false);
      await openChannel(data as Channel);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not create the channel.");
    } finally {
      setBusy(false);
    }
  };

  const createInvite = async () => {
    if (!selected || !canManage || busy) return;

    setBusy(true);
    setNotice("");

    try {
      const { data, error } = await supabase
        .from("stumzy_community_invites")
        .insert({
          community_id: selected.id,
          created_by: userId
        })
        .select("invite_code")
        .single();

      if (error) throw error;

      const link = `${window.location.origin}/?communityInvite=${data.invite_code}`;
      setInviteLink(link);

      try {
        await navigator.clipboard.writeText(link);
        setNotice("Invitation link created and copied!");
      } catch {
        setNotice("Invitation link created. Copy it below.");
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not create invitation.");
    } finally {
      setBusy(false);
    }
  };

  const leaveCommunity = async () => {
    if (!selected || !userId || busy) return;

    if (myRole === "owner") {
      setNotice("Community owners cannot leave until they transfer ownership or delete the community.");
      return;
    }

    if (!window.confirm("Are you sure you want to leave this community?")) return;

    setBusy(true);

    try {
      const { error } = await supabase
        .from("stumzy_community_members")
        .delete()
        .eq("community_id", selected.id)
        .eq("user_id", userId);

      if (error) throw error;

      setSelected(null);
      setActiveChannel(null);
      await loadCommunities();
      setNotice("You have left the community.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not leave community.");
    } finally {
      setBusy(false);
    }
  };

  const isMember = (id: string) =>
    memberships.some(m => m.community_id === id);

  const filtered = communities.filter(c =>
    `${c.name} ${c.description}`.toLowerCase().includes(search.toLowerCase())
  );

  if (!userId) {
    return (
      <div className={`flex flex-1 items-center justify-center ${muted}`}>
        Loading your account...
      </div>
    );
  }

  return (
    <div className="stumzy-scrollbar flex-1 overflow-y-auto p-4 md:p-7">
      <div className="mx-auto max-w-6xl">

        {notice && (
          <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-violet-400/20 bg-violet-500/[.08] px-4 py-3 text-xs text-violet-300">
            <span>{notice}</span>
            <button onClick={() => setNotice("")}><X size={15}/></button>
          </div>
        )}

        {!selected ? (
          <>
            <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-[10px] font-bold tracking-[.28em] text-violet-400">
                  FIND YOUR PEOPLE
                </p>
                <h1 className="mt-2 text-3xl font-extrabold tracking-tight md:text-4xl">
                  STUMZY Communities<span className="text-violet-400">.</span>
                </h1>
                <p className={`mt-2 max-w-xl text-sm ${muted}`}>
                  Build your space, bring people together and make conversations happen.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setShowJoin(true)}
                  className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${card}`}
                >
                  <Link2 size={15}/> Join with link
                </button>
                <button
                  onClick={() => setShowCreate(true)}
                  className="flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-3 text-xs font-bold text-white shadow-lg shadow-violet-900/20"
                >
                  <Plus size={15}/> Create community
                </button>
              </div>
            </div>

            <div className={`mb-6 flex items-center gap-3 rounded-2xl border px-4 py-3 ${card}`}>
              <Search size={17} className={muted}/>
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search communities..."
                className="w-full bg-transparent text-sm outline-none"
              />
            </div>

            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-bold">Discover communities</h2>
              <span className={`text-[10px] ${muted}`}>
                {filtered.length} communities
              </span>
            </div>

            {loading ? (
              <div className={`flex items-center justify-center gap-2 py-16 text-xs ${muted}`}>
                <Loader2 size={17} className="animate-spin"/> Loading communities...
              </div>
            ) : filtered.length ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {filtered.map(community => (
                  <div key={community.id} className={`overflow-hidden rounded-[22px] border ${card}`}>
                    <div className="flex h-28 items-center justify-center bg-gradient-to-br from-violet-600/35 via-indigo-600/20 to-transparent">
                      <div className="flex h-16 w-16 items-center justify-center rounded-[22px] border border-white/15 bg-violet-500/20 text-2xl font-black text-violet-300">
                        {initials(community.name)}
                      </div>
                    </div>

                    <div className="p-5">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <h3 className="truncate text-sm font-bold">{community.name}</h3>
                        <span className={`flex shrink-0 items-center gap-1 text-[9px] ${muted}`}>
                          {community.is_public ? <Globe size={11}/> : <LockKeyhole size={11}/>}
                          {community.is_public ? "Public" : "Private"}
                        </span>
                      </div>

                      <p className={`min-h-[40px] text-[11px] leading-5 ${muted}`}>
                        {community.description || "A place for people to connect."}
                      </p>

                      <button
                        onClick={() => void openCommunity(community)}
                        className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 py-3 text-[11px] font-bold text-white"
                      >
                        {isMember(community.id) ? "Open community" : "View community"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className={`rounded-3xl border border-dashed p-12 text-center ${dark ? "border-white/10" : "border-[#e8e4f1]"}`}>
                <Users size={34} className={`mx-auto mb-4 ${muted}`}/>
                <h3 className="text-sm font-bold">
                  {search ? "No communities found" : "Your community journey starts here"}
                </h3>
                <p className={`mx-auto mt-2 max-w-sm text-xs leading-6 ${muted}`}>
                  {search
                    ? "Try another search."
                    : "Create your first community and invite people to join your space."}
                </p>
                {!search && (
                  <button
                    onClick={() => setShowCreate(true)}
                    className="mt-5 rounded-xl bg-violet-600 px-5 py-3 text-xs font-bold text-white"
                  >
                    Create your first community
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <button
                onClick={() => {
                  setSelected(null);
                  setActiveChannel(null);
                  setMessages([]);
                  setInviteLink("");
                  setNotice("");
                }}
                className={`flex items-center gap-2 text-xs font-semibold ${muted}`}
              >
                <ArrowLeft size={16}/> All communities
              </button>

              <div className="flex flex-wrap gap-2">
                {canManage && (
                  <>
                    <button
                      onClick={() => void createInvite()}
                      disabled={busy}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-[10px] font-semibold ${card}`}
                    >
                      <Link2 size={14}/> Invite
                    </button>
                    <button
                      onClick={() => setShowChannel(true)}
                      className="flex items-center gap-2 rounded-xl bg-violet-600 px-3 py-2.5 text-[10px] font-bold text-white"
                    >
                      <Plus size={14}/> Add channel
                    </button>
                  </>
                )}
                <button
                  onClick={() => void leaveCommunity()}
                  disabled={busy}
                  title="Leave community"
                  className={`rounded-xl border p-2.5 ${card} ${muted}`}
                >
                  <LogOut size={15}/>
                </button>
              </div>
            </div>

            <div className="mb-6 overflow-hidden rounded-[26px] border border-violet-400/15 bg-gradient-to-br from-[#251a4d] via-[#171d3d] to-[#11182b] p-6 md:p-8">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex h-16 w-16 items-center justify-center rounded-[22px] bg-violet-500/20 text-2xl font-black text-violet-200">
                  {initials(selected.name)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[9px] font-bold tracking-[.2em] text-violet-300">
                    STUMZY COMMUNITY
                  </p>
                  <h1 className="mt-1 text-2xl font-extrabold">{selected.name}</h1>
                  <p className="mt-1 text-xs text-violet-100/60">
                    {selected.description || "Welcome to this community."}
                  </p>
                </div>
                <div className="rounded-full border border-violet-200/15 bg-white/[.06] px-3 py-2 text-[10px] font-semibold text-violet-200">
                  {myRole ? myRole.toUpperCase() : "NOT A MEMBER"}
                </div>
              </div>
            </div>

            {inviteLink && (
              <div className={`mb-5 rounded-2xl border p-4 ${card}`}>
                <p className="mb-2 text-xs font-bold">Community invitation link</p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    readOnly
                    value={inviteLink}
                    className={`min-w-0 flex-1 rounded-xl border px-3 py-3 text-xs ${field}`}
                  />
                  <button
                    onClick={() => {
                      void navigator.clipboard.writeText(inviteLink);
                      setNotice("Invitation link copied!");
                    }}
                    className="flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-3 text-xs font-bold text-white"
                  >
                    <Copy size={14}/> Copy
                  </button>
                </div>
              </div>
            )}

            {isMember(selected.id) ? (
              <div className="grid min-h-[500px] gap-4 lg:grid-cols-[230px_1fr]">
                <aside className={`rounded-2xl border p-4 ${card}`}>
                  <div className="mb-4 flex items-center justify-between">
                    <p className="text-[10px] font-bold tracking-wider text-violet-400">
                      CHANNELS
                    </p>
                    {canManage && (
                      <button onClick={() => setShowChannel(true)} className={muted}>
                        <Plus size={15}/>
                      </button>
                    )}
                  </div>

                  <div className="space-y-1">
                    {channels.map(channel => (
                      <button
                        key={channel.id}
                        onClick={() => void openChannel(channel)}
                        className={`flex w-full items-center gap-2 rounded-xl px-3 py-3 text-left text-xs font-semibold transition ${
                          activeChannel?.id === channel.id
                            ? "bg-violet-500/15 text-violet-300"
                            : `${muted} hover:bg-violet-500/[.08]`
                        }`}
                      >
                        {channel.channel_type === "announcement"
                          ? <Megaphone size={15}/>
                          : <Hash size={15}/>}
                        <span className="truncate">{channel.name}</span>
                      </button>
                    ))}
                  </div>

                  <div className={`mt-6 border-t pt-4 ${dark ? "border-white/[.08]" : "border-[#e8e4f1]"}`}>
                    <p className={`text-[10px] leading-5 ${muted}`}>
                      <ShieldCheck size={13} className="mr-1 inline text-violet-400"/>
                      {canManage ? "You can manage this community." : "You're a community member."}
                    </p>
                  </div>
                </aside>

                <section className={`flex min-h-[500px] flex-col overflow-hidden rounded-2xl border ${card}`}>
                  <div className={`flex items-center gap-3 border-b px-5 py-4 ${dark ? "border-white/[.07]" : "border-[#e8e4f1]"}`}>
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
                      {activeChannel?.channel_type === "announcement"
                        ? <Megaphone size={17}/>
                        : <Hash size={17}/>}
                    </div>
                    <div>
                      <p className="text-xs font-bold">
                        {activeChannel?.name || "Select a channel"}
                      </p>
                      <p className={`mt-1 text-[9px] ${muted}`}>
                        {activeChannel?.channel_type === "announcement"
                          ? "COMMUNITY ANNOUNCEMENTS"
                          : "COMMUNITY CONVERSATION"}
                      </p>
                    </div>
                  </div>

                  <div className="stumzy-scrollbar flex-1 space-y-4 overflow-y-auto p-5">
                    {!activeChannel ? (
                      <div className={`py-20 text-center text-xs ${muted}`}>
                        Choose a channel to start.
                      </div>
                    ) : messages.length === 0 ? (
                      <div className={`py-20 text-center ${muted}`}>
                        <MessageCircle size={30} className="mx-auto mb-3 opacity-50"/>
                        <p className="text-xs font-semibold">No messages yet</p>
                        <p className="mt-2 text-[10px]">Start the conversation!</p>
                      </div>
                    ) : (
                      messages.map(message => {
                        const mine = message.sender_id === userId;

                        return (
                          <div
                            key={message.id}
                            className={`flex ${mine ? "justify-end" : "justify-start"}`}
                          >
                            <div className={`max-w-[85%] rounded-[18px] px-4 py-3 ${
                              mine
                                ? "rounded-br-md bg-gradient-to-br from-violet-600 to-indigo-600 text-white"
                                : dark
                                  ? "rounded-bl-md bg-[#1a2438]"
                                  : "rounded-bl-md bg-[#f0eef7] text-[#29243a]"
                            }`}>
                              {!mine && (
                                <p className="mb-1 text-[9px] font-bold text-violet-400">
                                  COMMUNITY MEMBER
                                </p>
                              )}
                              <p className="whitespace-pre-wrap break-words text-xs leading-6">
                                {message.body}
                              </p>
                              <p className={`mt-1 text-right text-[9px] ${mine ? "text-white/60" : muted}`}>
                                {timeLabel(message.created_at)}
                              </p>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {activeChannel && (
                    <form
                      onSubmit={sendMessage}
                      className={`border-t p-4 ${dark ? "border-white/[.07]" : "border-[#e8e4f1]"}`}
                    >
                      {activeChannel.channel_type === "announcement" && !canManage ? (
                        <p className={`py-3 text-center text-xs ${muted}`}>
                          Only community admins can post announcements.
                        </p>
                      ) : (
                        <div className={`flex items-center gap-2 rounded-xl border p-2 ${field}`}>
                          <input
                            value={draft}
                            onChange={e => setDraft(e.target.value)}
                            placeholder={`Message #${activeChannel.name}...`}
                            className="min-w-0 flex-1 bg-transparent px-2 py-2 text-xs outline-none"
                          />
                          <button
                            type="submit"
                            disabled={!draft.trim() || sending}
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white disabled:opacity-40"
                          >
                            {sending ? <Loader2 size={16} className="animate-spin"/> : <Send size={16}/>}
                          </button>
                        </div>
                      )}
                    </form>
                  )}
                </section>
              </div>
            ) : (
              <div className={`rounded-3xl border p-10 text-center ${card}`}>
                <LockKeyhole size={30} className={`mx-auto mb-4 ${muted}`}/>
                <h3 className="text-sm font-bold">Join this community</h3>
                <p className={`mt-2 text-xs ${muted}`}>
                  You need to join before you can see its channels and conversations.
                </p>
                <p className={`mt-3 text-[10px] ${muted}`}>
                  {selected.is_public ? "This community is public." : "This community is private. Ask a member for an invitation."}
                </p>
              </div>
            )}
          </>
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
          <form onSubmit={createCommunity} className={`w-full max-w-md rounded-3xl border p-6 shadow-2xl ${card}`}>
            <div className="mb-5 flex items-center justify-between">
              <div>
                <p className="text-[9px] font-bold tracking-[.2em] text-violet-400">BUILD YOUR SPACE</p>
                <h2 className="mt-1 text-xl font-extrabold">Create community</h2>
              </div>
              <button type="button" onClick={() => setShowCreate(false)} className={muted}><X size={19}/></button>
            </div>

            <label className="mb-2 block text-xs font-semibold">Community name</label>
            <input
              required
              maxLength={60}
              value={communityName}
              onChange={e => setCommunityName(e.target.value)}
              placeholder="e.g. Creative Minds"
              className={`mb-4 w-full rounded-xl border px-4 py-3 text-sm outline-none focus:border-violet-500 ${field}`}
            />

            <label className="mb-2 block text-xs font-semibold">Description</label>
            <textarea
              maxLength={500}
              rows={3}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="What is your community about?"
              className={`mb-4 w-full resize-none rounded-xl border px-4 py-3 text-sm outline-none focus:border-violet-500 ${field}`}
            />

            <div className={`mb-5 flex items-center justify-between rounded-xl border p-4 ${field}`}>
              <div className="flex items-center gap-3">
                {isPublic ? <Globe size={18} className="text-violet-400"/> : <LockKeyhole size={18} className="text-violet-400"/>}
                <div>
                  <p className="text-xs font-semibold">{isPublic ? "Public community" : "Private community"}</p>
                  <p className={`mt-1 text-[10px] ${muted}`}>
                    {isPublic ? "Anyone can discover it." : "Only invited people can discover it."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPublic(v => !v)}
                className={`h-6 w-11 rounded-full p-1 transition ${isPublic ? "bg-violet-600" : "bg-slate-500"}`}
              >
                <span className={`block h-4 w-4 rounded-full bg-white transition ${isPublic ? "translate-x-5" : ""}`}/>
              </button>
            </div>

            <button
              type="submit"
              disabled={!communityName.trim() || busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 py-3.5 text-xs font-bold text-white disabled:opacity-50"
            >
              {busy ? <Loader2 size={15} className="animate-spin"/> : <Plus size={15}/>}
              Create community
            </button>
          </form>
        </div>
      )}

      {showJoin && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
          <form onSubmit={joinCommunity} className={`w-full max-w-md rounded-3xl border p-6 shadow-2xl ${card}`}>
            <div className="mb-5 flex items-center justify-between">
              <div>
                <p className="text-[9px] font-bold tracking-[.2em] text-violet-400">FIND YOUR PEOPLE</p>
                <h2 className="mt-1 text-xl font-extrabold">Join a community</h2>
              </div>
              <button type="button" onClick={() => setShowJoin(false)} className={muted}><X size={19}/></button>
            </div>

            <p className={`mb-4 text-xs leading-5 ${muted}`}>
              Paste the invitation code shared with you by a community member.
            </p>

            <input
              required
              value={inviteCode}
              onChange={e => setInviteCode(e.target.value)}
              placeholder="Paste invitation code..."
              className={`mb-4 w-full rounded-xl border px-4 py-3 text-sm outline-none focus:border-violet-500 ${field}`}
            />

            <button
              type="submit"
              disabled={!inviteCode.trim() || busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 py-3.5 text-xs font-bold text-white disabled:opacity-50"
            >
              {busy ? <Loader2 size={15} className="animate-spin"/> : <Users size={15}/>}
              Join community
            </button>
          </form>
        </div>
      )}

      {showChannel && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
          <form onSubmit={createChannel} className={`w-full max-w-md rounded-3xl border p-6 shadow-2xl ${card}`}>
            <div className="mb-5 flex items-center justify-between">
              <div>
                <p className="text-[9px] font-bold tracking-[.2em] text-violet-400">ORGANIZE CONVERSATIONS</p>
                <h2 className="mt-1 text-xl font-extrabold">Create channel</h2>
              </div>
              <button type="button" onClick={() => setShowChannel(false)} className={muted}><X size={19}/></button>
            </div>

            <label className="mb-2 block text-xs font-semibold">Channel name</label>
            <input
              required
              maxLength={50}
              value={channelName}
              onChange={e => setChannelName(e.target.value)}
              placeholder="e.g. gaming"
              className={`mb-4 w-full rounded-xl border px-4 py-3 text-sm outline-none focus:border-violet-500 ${field}`}
            />

            <label className="mb-2 block text-xs font-semibold">Channel type</label>
            <div className="mb-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setChannelType("chat")}
                className={`rounded-xl border p-3 text-xs font-semibold ${channelType === "chat" ? "border-violet-500 bg-violet-500/15 text-violet-400" : field}`}
              >
                <Hash size={16} className="mx-auto mb-2"/>
                Chat
              </button>
              <button
                type="button"
                onClick={() => setChannelType("announcement")}
                className={`rounded-xl border p-3 text-xs font-semibold ${channelType === "announcement" ? "border-violet-500 bg-violet-500/15 text-violet-400" : field}`}
              >
                <Megaphone size={16} className="mx-auto mb-2"/>
                Announcements
              </button>
            </div>

            <button
              type="submit"
              disabled={!channelName.trim() || busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 py-3.5 text-xs font-bold text-white disabled:opacity-50"
            >
              {busy ? <Loader2 size={15} className="animate-spin"/> : <Plus size={15}/>}
              Create channel
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
