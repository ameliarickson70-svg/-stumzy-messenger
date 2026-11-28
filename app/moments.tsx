
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera, Plus, X, Send, Heart, Eye, Trash2, Image as ImageIcon,
  Video, Loader2, RefreshCw, Clock3, Smile, Play, MessageCircle,
  ArrowLeft, Upload
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const supabase = createClient();

type Moment = {
  id: string;
  user_id: string;
  media_url: string;
  media_type: "image" | "video";
  caption: string | null;
  created_at: string;
  expires_at: string;
  signedUrl?: string;
  viewCount?: number;
  reactionCount?: number;
  replyCount?: number;
};

type Reply = {
  id: string;
  moment_id: string;
  user_id: string;
  message: string;
  created_at: string;
};

type Viewer = {
  id: string;
  viewer_id: string;
  viewed_at: string;
};

type Reaction = {
  id: string;
  user_id: string;
  reaction: string;
};

type Props = {
  userId: string;
  dark: boolean;
};

const reactions = ["❤️", "😂", "😮", "😢", "🔥", "👏"];

export default function Moments({ userId, dark }: Props) {
  const [moments, setMoments] = useState<Moment[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [selected, setSelected] = useState<Moment | null>(null);
  const [replies, setReplies] = useState<Reply[]>([]);
  const [viewers, setViewers] = useState<Viewer[]>([]);
  const [momentReactions, setMomentReactions] = useState<Reaction[]>([]);
  const [replyText, setReplyText] = useState("");
  const [caption, setCaption] = useState("");
  const [showComposer, setShowComposer] = useState(false);
  const [showViewers, setShowViewers] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [preview, setPreview] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const isDark = dark;

  const colors = {
    page: isDark ? "bg-[#10131c] text-white" : "bg-[#f5f6fa] text-[#171923]",
    panel: isDark ? "bg-[#191e2b] border-white/10" : "bg-white border-gray-200",
    muted: isDark ? "text-gray-400" : "text-gray-500",
    input: isDark
      ? "bg-[#111622] border-white/10 text-white placeholder:text-gray-500"
      : "bg-gray-50 border-gray-200 text-gray-900 placeholder:text-gray-400",
    soft: isDark ? "bg-white/5 hover:bg-white/10" : "bg-gray-100 hover:bg-gray-200",
    line: isDark ? "border-white/10" : "border-gray-200",
  };

  const notifyError = (message: string) => {
    setError(message);
    setSuccess("");
  };

  const loadMoments = useCallback(async () => {
    setLoading(true);
    setError("");

    const { data, error: queryError } = await supabase
      .from("stumzy_moments")
      .select("*")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false });

    if (queryError) {
      notifyError(queryError.message);
      setLoading(false);
      return;
    }

    const rows = (data || []) as Moment[];

    const withUrls = await Promise.all(
      rows.map(async (moment) => {
        const { data: signed, error: signedError } =
          await supabase.storage
            .from("stumzy-moments")
            .createSignedUrl(moment.media_url, 3600);

        return {
          ...moment,
          signedUrl: signedError ? "" : signed?.signedUrl || "",
        };
      })
    );

    setMoments(withUrls);
    setLoading(false);
  }, []);

  const loadMomentDetails = useCallback(async (moment: Moment) => {
    setSelected(moment);
    setShowViewers(false);
    setError("");

    const { error: viewError } = await supabase
      .from("stumzy_moment_views")
      .upsert(
        {
          moment_id: moment.id,
          viewer_id: userId,
        },
        { onConflict: "moment_id,viewer_id" }
      );

    if (viewError) {
      console.error("Moment view:", viewError.message);
    }

    const [replyResult, viewerResult, reactionResult] = await Promise.all([
      supabase
        .from("stumzy_moment_replies")
        .select("*")
        .eq("moment_id", moment.id)
        .order("created_at", { ascending: true }),

      supabase
        .from("stumzy_moment_views")
        .select("*")
        .eq("moment_id", moment.id)
        .order("viewed_at", { ascending: false }),

      supabase
        .from("stumzy_moment_reactions")
        .select("*")
        .eq("moment_id", moment.id),
    ]);

    if (replyResult.error) notifyError(replyResult.error.message);
    else setReplies((replyResult.data || []) as Reply[]);

    if (viewerResult.error) {
      setViewers([]);
    } else {
      setViewers((viewerResult.data || []) as Viewer[]);
    }

    if (reactionResult.error) {
      setMomentReactions([]);
    } else {
      setMomentReactions((reactionResult.data || []) as Reaction[]);
    }
  }, [userId]);

  useEffect(() => {
    loadMoments();

    const channel = supabase
      .channel("stumzy-moments-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "stumzy_moments" },
        () => loadMoments()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "stumzy_moment_replies" },
        () => {
          if (selected) loadMomentDetails(selected);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadMoments, loadMomentDetails, selected]);

  const groupedMoments = useMemo(() => {
    const groups = new Map<string, Moment[]>();

    moments.forEach((moment) => {
      const existing = groups.get(moment.user_id) || [];
      existing.push(moment);
      groups.set(moment.user_id, existing);
    });

    return Array.from(groups.entries()).map(([owner, items]) => ({
      owner,
      items,
      latest: items[0],
    }));
  }, [moments]);

  const ownMoments = moments.filter((moment) => moment.user_id === userId);
  const otherMoments = moments.filter((moment) => moment.user_id !== userId);

  const chooseFile = (file?: File) => {
    if (!file) return;

    const isImage = file.type.startsWith("image/");
    const isVideo = file.type.startsWith("video/");

    if (!isImage && !isVideo) {
      notifyError("Please choose an image or video.");
      return;
    }

    if (file.size > 100 * 1024 * 1024) {
      notifyError("Your file is larger than the 100 MB upload limit.");
      return;
    }

    setSelectedFile(file);
    setPreview(URL.createObjectURL(file));
    setError("");
  };

  const clearComposer = () => {
    if (preview) URL.revokeObjectURL(preview);
    setPreview("");
    setSelectedFile(null);
    setCaption("");
    setShowComposer(false);
  };

  const uploadMoment = async () => {
    if (!selectedFile || !userId) return;

    setUploading(true);
    setError("");
    setSuccess("");

    try {
      const safeName = selectedFile.name
        .replace(/[^a-zA-Z0-9._-]/g, "-")
        .slice(-100);

      const path = `${userId}/${crypto.randomUUID()}-${safeName}`;

      const { error: uploadError } = await supabase.storage
        .from("stumzy-moments")
        .upload(path, selectedFile, {
          cacheControl: "3600",
          upsert: false,
          contentType: selectedFile.type,
        });

      if (uploadError) throw uploadError;

      const { error: insertError } = await supabase
        .from("stumzy_moments")
        .insert({
          user_id: userId,
          media_url: path,
          media_type: selectedFile.type.startsWith("video/")
            ? "video"
            : "image",
          caption: caption.trim() || null,
        });

      if (insertError) {
        await supabase.storage.from("stumzy-moments").remove([path]);
        throw insertError;
      }

      clearComposer();
      setSuccess("Your Moment has been shared!");
      await loadMoments();
    } catch (err: any) {
      notifyError(err?.message || "Unable to upload your Moment.");
    } finally {
      setUploading(false);
    }
  };

  const sendReply = async () => {
    if (!selected || !replyText.trim()) return;

    const message = replyText.trim();
    setReplyText("");

    const { error: replyError } = await supabase
      .from("stumzy_moment_replies")
      .insert({
        moment_id: selected.id,
        user_id: userId,
        message,
      });

    if (replyError) {
      setReplyText(message);
      notifyError(replyError.message);
      return;
    }

    const { data } = await supabase
      .from("stumzy_moment_replies")
      .select("*")
      .eq("moment_id", selected.id)
      .order("created_at", { ascending: true });

    setReplies((data || []) as Reply[]);
  };

  const reactToMoment = async (reaction: string) => {
    if (!selected) return;

    const existing = momentReactions.find(
      (item) => item.user_id === userId
    );

    let result;

    if (existing?.reaction === reaction) {
      result = await supabase
        .from("stumzy_moment_reactions")
        .delete()
        .eq("moment_id", selected.id)
        .eq("user_id", userId);
    } else {
      result = await supabase
        .from("stumzy_moment_reactions")
        .upsert(
          {
            moment_id: selected.id,
            user_id: userId,
            reaction,
          },
          { onConflict: "moment_id,user_id" }
        );
    }

    if (result.error) {
      notifyError(result.error.message);
      return;
    }

    const { data } = await supabase
      .from("stumzy_moment_reactions")
      .select("*")
      .eq("moment_id", selected.id);

    setMomentReactions((data || []) as Reaction[]);
  };

  const deleteMoment = async (moment: Moment) => {
    if (moment.user_id !== userId) return;

    const confirmed = window.confirm(
      "Are you sure you want to delete this Moment?"
    );

    if (!confirmed) return;

    const { error: deleteError } = await supabase
      .from("stumzy_moments")
      .delete()
      .eq("id", moment.id)
      .eq("user_id", userId);

    if (deleteError) {
      notifyError(deleteError.message);
      return;
    }

    await supabase.storage
      .from("stumzy-moments")
      .remove([moment.media_url]);

    setSelected(null);
    setSuccess("Moment deleted.");
    await loadMoments();
  };

  const timeAgo = (date: string) => {
    const seconds = Math.max(
      0,
      Math.floor((Date.now() - new Date(date).getTime()) / 1000)
    );

    if (seconds < 60) return "Just now";
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    return "Yesterday";
  };

  const remainingTime = (date: string) => {
    const remaining = Math.max(
      0,
      new Date(date).getTime() - Date.now()
    );

    const hours = Math.floor(remaining / 3600000);
    const minutes = Math.floor((remaining % 3600000) / 60000);

    if (hours > 0) return `${hours}h ${minutes}m left`;
    return `${minutes}m left`;
  };

  const avatarLetter = (id: string) =>
    id === userId ? "Y" : id.slice(0, 1).toUpperCase();

  return (
    <div className={`min-h-full ${colors.page} p-4 md:p-7`}>
      <div className="mx-auto max-w-6xl">
        {!selected ? (
          <>
            <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-500 to-orange-400 text-white shadow-lg">
                    <Camera size={24} />
                  </div>
                  <div>
                    <h1 className="text-2xl font-bold tracking-tight">
                      Stumzy Moments
                    </h1>
                    <p className={`text-sm ${colors.muted}`}>
                      Share your day with your contacts
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={loadMoments}
                  className={`rounded-xl p-3 ${colors.soft}`}
                  title="Refresh Moments"
                >
                  <RefreshCw size={18} />
                </button>

                <button
                  onClick={() => setShowComposer(true)}
                  className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-orange-500 px-4 py-3 font-semibold text-white shadow-lg transition hover:opacity-90"
                >
                  <Plus size={19} />
                  Add Moment
                </button>
              </div>
            </div>

            {error && (
              <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-500">
                {error}
              </div>
            )}

            {success && (
              <div className="mb-4 rounded-xl border border-green-500/30 bg-green-500/10 p-3 text-sm text-green-500">
                {success}
              </div>
            )}

            <section className={`mb-7 rounded-3xl border p-5 ${colors.panel}`}>
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="font-bold">Recent Moments</h2>
                  <p className={`text-xs ${colors.muted}`}>
                    Only accepted contacts can see your updates
                  </p>
                </div>
                <span className={`text-xs ${colors.muted}`}>
                  {moments.length} active
                </span>
              </div>

              <div className="flex gap-5 overflow-x-auto pb-2">
                <button
                  onClick={() => setShowComposer(true)}
                  className="flex min-w-[76px] flex-col items-center gap-2"
                >
                  <div className="relative flex h-[66px] w-[66px] items-center justify-center rounded-full border-2 border-dashed border-fuchsia-500 bg-fuchsia-500/10">
                    <Plus className="text-fuchsia-500" size={27} />
                  </div>
                  <span className="text-xs font-medium">Your Moment</span>
                </button>

                {groupedMoments.map((group) => (
                  <button
                    key={group.owner}
                    onClick={() => loadMomentDetails(group.latest)}
                    className="flex min-w-[76px] flex-col items-center gap-2"
                  >
                    <div className="rounded-full bg-gradient-to-tr from-fuchsia-500 via-orange-400 to-yellow-300 p-[3px]">
                      <div className={`flex h-[60px] w-[60px] items-center justify-center overflow-hidden rounded-full border-2 ${isDark ? "border-[#191e2b] bg-[#252b3a]" : "border-white bg-gray-100"}`}>
                        {group.latest.signedUrl && group.latest.media_type === "image" ? (
                          <img
                            src={group.latest.signedUrl}
                            alt="Moment"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="text-xl font-bold">
                            {avatarLetter(group.owner)}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="max-w-[78px] truncate text-xs font-medium">
                      {group.owner === userId
                        ? "You"
                        : `Contact ${group.owner.slice(0, 5)}`}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {showComposer && (
              <section className={`mb-7 rounded-3xl border p-5 ${colors.panel}`}>
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-lg font-bold">Create a Moment</h2>
                  <button
                    onClick={clearComposer}
                    className={`rounded-lg p-2 ${colors.soft}`}
                  >
                    <X size={19} />
                  </button>
                </div>

                {!selectedFile ? (
                  <button
                    onClick={() => fileInput.current?.click()}
                    className={`flex min-h-48 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed ${isDark ? "border-white/15 bg-white/5" : "border-gray-300 bg-gray-50"}`}
                  >
                    <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-fuchsia-500/10 text-fuchsia-500">
                      <Upload size={27} />
                    </div>
                    <span className="font-semibold">Choose a photo or video</span>
                    <span className={`mt-1 text-xs ${colors.muted}`}>
                      Maximum file size: 100 MB
                    </span>
                  </button>
                ) : (
                  <div className="relative overflow-hidden rounded-2xl">
                    {selectedFile.type.startsWith("video/") ? (
                      <video
                        src={preview}
                        controls
                        className="max-h-[420px] w-full bg-black object-contain"
                      />
                    ) : (
                      <img
                        src={preview}
                        alt="Moment preview"
                        className="max-h-[420px] w-full bg-black object-contain"
                      />
                    )}
                    <button
                      onClick={() => {
                        URL.revokeObjectURL(preview);
                        setPreview("");
                        setSelectedFile(null);
                      }}
                      className="absolute right-3 top-3 rounded-full bg-black/70 p-2 text-white"
                    >
                      <X size={18} />
                    </button>
                  </div>
                )}

                <input
                  ref={fileInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
                  className="hidden"
                  onChange={(event) => chooseFile(event.target.files?.[0])}
                />

                <textarea
                  value={caption}
                  onChange={(event) => setCaption(event.target.value)}
                  placeholder="Write a caption..."
                  maxLength={500}
                  rows={3}
                  className={`mt-4 w-full resize-none rounded-xl border p-3 outline-none focus:border-fuchsia-500 ${colors.input}`}
                />

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <span className={`text-xs ${colors.muted}`}>
                    <Clock3 size={13} className="mr-1 inline" />
                    Disappears after 24 hours
                  </span>

                  <button
                    disabled={!selectedFile || uploading}
                    onClick={uploadMoment}
                    className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-orange-500 px-5 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {uploading ? (
                      <Loader2 size={17} className="animate-spin" />
                    ) : (
                      <Send size={17} />
                    )}
                    {uploading ? "Sharing..." : "Share Moment"}
                  </button>
                </div>
              </section>
            )}

            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Your Moments</h2>
                <p className={`text-xs ${colors.muted}`}>
                  Your active updates
                </p>
              </div>
              <span className={`text-xs ${colors.muted}`}>
                {ownMoments.length} updates
              </span>
            </div>

            {loading ? (
              <div className="flex justify-center py-16">
                <Loader2 className="animate-spin text-fuchsia-500" size={30} />
              </div>
            ) : moments.length === 0 ? (
              <div className={`rounded-3xl border p-12 text-center ${colors.panel}`}>
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-fuchsia-500/10 text-fuchsia-500">
                  <Camera size={30} />
                </div>
                <h3 className="text-lg font-bold">Your Moments start here</h3>
                <p className={`mx-auto mt-2 max-w-sm text-sm ${colors.muted}`}>
                  Share photos and videos with your accepted contacts. Your
                  Moments automatically disappear after 24 hours.
                </p>
                <button
                  onClick={() => setShowComposer(true)}
                  className="mt-5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-orange-500 px-5 py-3 font-semibold text-white"
                >
                  Create your first Moment
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {moments.map((moment) => (
                  <div
                    key={moment.id}
                    className={`overflow-hidden rounded-2xl border ${colors.panel}`}
                  >
                    <button
                      onClick={() => loadMomentDetails(moment)}
                      className="relative block h-64 w-full overflow-hidden bg-black text-left"
                    >
                      {moment.signedUrl ? (
                        moment.media_type === "video" ? (
                          <div className="flex h-full items-center justify-center">
                            <video
                              src={moment.signedUrl}
                              className="h-full w-full object-cover"
                              muted
                              playsInline
                            />
                            <div className="absolute rounded-full bg-black/50 p-4 text-white">
                              <Play size={25} fill="currentColor" />
                            </div>
                          </div>
                        ) : (
                          <img
                            src={moment.signedUrl}
                            alt="Stumzy Moment"
                            className="h-full w-full object-cover"
                          />
                        )
                      ) : (
                        <div className="flex h-full items-center justify-center text-gray-400">
                          <ImageIcon size={35} />
                        </div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-4 text-white">
                        <p className="text-sm font-semibold">
                          {moment.user_id === userId
                            ? "Your Moment"
                            : `Contact ${moment.user_id.slice(0, 6)}`}
                        </p>
                        <p className="mt-1 text-xs text-white/70">
                          {timeAgo(moment.created_at)}
                        </p>
                      </div>
                    </button>

                    <div className="p-4">
                      {moment.caption && (
                        <p className="mb-3 line-clamp-2 text-sm">
                          {moment.caption}
                        </p>
                      )}
                      <div className={`flex items-center justify-between text-xs ${colors.muted}`}>
                        <span>
                          <Clock3 size={13} className="mr-1 inline" />
                          {remainingTime(moment.expires_at)}
                        </span>
                        {moment.user_id === userId && (
                          <button
                            onClick={() => loadMomentDetails(moment)}
                            className="flex items-center gap-1 text-fuchsia-500"
                          >
                            <Eye size={14} />
                            View details
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className={`mt-8 flex items-center gap-2 text-xs ${colors.muted}`}>
              <Eye size={14} />
              Your Moments are visible only to accepted STUMZY contacts.
            </div>
          </>
        ) : (
          <div className="mx-auto max-w-3xl">
            <div className="mb-4 flex items-center justify-between">
              <button
                onClick={() => {
                  setSelected(null);
                  setShowViewers(false);
                }}
                className={`flex items-center gap-2 rounded-xl px-3 py-2 ${colors.soft}`}
              >
                <ArrowLeft size={18} />
                Back to Moments
              </button>

              {selected.user_id === userId && (
                <button
                  onClick={() => deleteMoment(selected)}
                  className="flex items-center gap-2 rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-500"
                >
                  <Trash2 size={16} />
                  Delete
                </button>
              )}
            </div>

            <div className={`overflow-hidden rounded-3xl border ${colors.panel}`}>
              <div className="flex items-center justify-between p-4">
                <div>
                  <p className="font-semibold">
                    {selected.user_id === userId
                      ? "Your Moment"
                      : `Contact ${selected.user_id.slice(0, 8)}`}
                  </p>
                  <p className={`text-xs ${colors.muted}`}>
                    {timeAgo(selected.created_at)}
                  </p>
                </div>
                <span className={`text-xs ${colors.muted}`}>
                  <Clock3 size={13} className="mr-1 inline" />
                  {remainingTime(selected.expires_at)}
                </span>
              </div>

              <div className="flex max-h-[65vh] min-h-64 items-center justify-center bg-black">
                {selected.signedUrl ? (
                  selected.media_type === "video" ? (
                    <video
                      src={selected.signedUrl}
                      controls
                      autoPlay
                      playsInline
                      className="max-h-[65vh] max-w-full"
                    />
                  ) : (
                    <img
                      src={selected.signedUrl}
                      alt="Moment"
                      className="max-h-[65vh] max-w-full object-contain"
                    />
                  )
                ) : (
                  <p className="text-white">Media could not be loaded.</p>
                )}
              </div>

              {selected.caption && (
                <div className="p-4">
                  <p className="text-sm">{selected.caption}</p>
                </div>
              )}

              <div className={`border-t p-4 ${colors.line}`}>
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  {reactions.map((reaction) => {
                    const active = momentReactions.some(
                      (item) =>
                        item.user_id === userId &&
                        item.reaction === reaction
                    );

                    return (
                      <button
                        key={reaction}
                        onClick={() => reactToMoment(reaction)}
                        className={`rounded-xl px-3 py-2 text-xl transition ${
                          active
                            ? "bg-fuchsia-500/20 ring-1 ring-fuchsia-500"
                            : colors.soft
                        }`}
                      >
                        {reaction}
                      </button>
                    );
                  })}
                  <span className={`ml-1 text-xs ${colors.muted}`}>
                    {momentReactions.length} reactions
                  </span>
                </div>

                {selected.user_id === userId && (
                  <button
                    onClick={() => setShowViewers(!showViewers)}
                    className={`mb-4 flex w-full items-center justify-between rounded-xl p-3 ${colors.soft}`}
                  >
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <Eye size={17} />
                      Viewers ({viewers.length})
                    </span>
                    <span className={`text-xs ${colors.muted}`}>
                      {showViewers ? "Hide" : "See viewers"}
                    </span>
                  </button>
                )}

                {showViewers && selected.user_id === userId && (
                  <div className={`mb-4 rounded-xl p-3 ${colors.soft}`}>
                    {viewers.length === 0 ? (
                      <p className={`text-sm ${colors.muted}`}>
                        Nobody has viewed this Moment yet.
                      </p>
                    ) : (
                      viewers.map((viewer) => (
                        <div
                          key={viewer.id}
                          className="flex items-center justify-between border-b border-white/5 py-2 last:border-0"
                        >
                          <span className="text-sm">
                            Contact {viewer.viewer_id.slice(0, 8)}
                          </span>
                          <span className={`text-xs ${colors.muted}`}>
                            {timeAgo(viewer.viewed_at)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}

                <div className="mb-3 flex items-center gap-2">
                  <MessageCircle size={17} />
                  <span className="text-sm font-semibold">
                    Replies ({replies.length})
                  </span>
                </div>

                <div className="mb-4 max-h-60 space-y-3 overflow-y-auto">
                  {replies.length === 0 ? (
                    <p className={`text-sm ${colors.muted}`}>
                      No replies yet. Start the conversation.
                    </p>
                  ) : (
                    replies.map((reply) => (
                      <div
                        key={reply.id}
                        className={`rounded-xl p-3 ${colors.soft}`}
                      >
                        <div className="mb-1 flex justify-between gap-2">
                          <span className="text-xs font-semibold">
                            {reply.user_id === userId
                              ? "You"
                              : `Contact ${reply.user_id.slice(0, 7)}`}
                          </span>
                          <span className={`text-xs ${colors.muted}`}>
                            {timeAgo(reply.created_at)}
                          </span>
                        </div>
                        <p className="break-words text-sm">{reply.message}</p>
                      </div>
                    ))
                  )}
                </div>

                {error && (
                  <p className="mb-3 text-sm text-red-500">{error}</p>
                )}

                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    sendReply();
                  }}
                  className="flex gap-2"
                >
                  <input
                    value={replyText}
                    onChange={(event) => setReplyText(event.target.value)}
                    placeholder="Reply to this Moment..."
                    maxLength={1000}
                    className={`min-w-0 flex-1 rounded-xl border px-4 py-3 text-sm outline-none focus:border-fuchsia-500 ${colors.input}`}
                  />
                  <button
                    type="submit"
                    disabled={!replyText.trim()}
                    className="rounded-xl bg-gradient-to-r from-fuchsia-600 to-orange-500 px-4 text-white disabled:opacity-40"
                  >
                    <Send size={18} />
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
