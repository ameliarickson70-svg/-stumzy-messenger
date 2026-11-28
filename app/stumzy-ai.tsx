
"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import {
  Sparkles, Send, Image as ImageIcon, MessageCircle, Plus,
  Loader2, WandSparkles, ChevronDown, Bot, User, Copy,
  Download, RefreshCw
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const supabase = createClient();

type ChatItem = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

type Mode = "chat" | "image";

const starterPrompts = [
  "Help me write a professional email",
  "Give me creative business ideas",
  "Explain something difficult simply",
  "Help me plan my week"
];

export default function StumzyAI({ dark }: { dark: boolean }) {
  const [mode, setMode] = useState<Mode>("chat");
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [imagePrompt, setImagePrompt] = useState("");
  const [imageSize, setImageSize] = useState("square");
  const [imageStyle, setImageStyle] = useState("realistic");
  const [showSettings, setShowSettings] = useState(false);
  const [copied, setCopied] = useState("");
  const [generatedImage, setGeneratedImage] = useState("");
  const [generatingImage, setGeneratingImage] = useState(false);

  const chatScrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const muted = dark ? "text-[#929ab2]" : "text-[#817b96]";

  const panel = dark
    ? "border-white/[.08] bg-[#111a2c]"
    : "border-[#e8e4f1] bg-white";

  const field = dark
    ? "border-white/[.09] bg-[#0b1221] text-white"
    : "border-[#e8e4f1] bg-[#faf9fd] text-[#211c35]";

  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "end"
    });
  }, [messages, loading]);

  const getAccessToken = async () => {
    const { data, error } = await supabase.auth.getSession();

    if (error) throw error;

    if (!data.session?.access_token) {
      throw new Error("Your session has expired. Please sign in again.");
    }

    return data.session.access_token;
  };

  const sendChat = async (event?: FormEvent) => {
    event?.preventDefault();

    const text = prompt.trim();

    if (!text || loading) return;

    setError("");
    setPrompt("");

    const nextMessages: ChatItem[] = [
      ...messages,
      {
        id: crypto.randomUUID(),
        role: "user",
        content: text
      }
    ];

    setMessages(nextMessages);
    setLoading(true);

    try {
      const token = await getAccessToken();

      const response = await fetch("/api/stumzy-ai", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          action: "chat",
          messages: nextMessages.map(({ role, content }) => ({
            role,
            content
          }))
        })
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "STUMZY AI could not respond.");
      }

      if (typeof result.text !== "string" || !result.text.trim()) {
        throw new Error("STUMZY AI returned an empty response. Please try again.");
      }

      setMessages(current => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: result.text
        }
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const generateImage = async () => {
    const text = imagePrompt.trim();

    if (!text || generatingImage) return;

    setError("");
    setGeneratingImage(true);

    try {
      const token = await getAccessToken();

      const response = await fetch("/api/stumzy-ai", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          action: "image",
          prompt: text,
          style: imageStyle,
          size: imageSize
        })
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Image generation failed. Please try again."
        );
      }

      const imageUrl = result.imageUrl || result.image;

      if (typeof imageUrl !== "string" || !imageUrl) {
        throw new Error("No generated image was returned.");
      }

      setGeneratedImage(imageUrl);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not generate your image. Please try again."
      );
    } finally {
      setGeneratingImage(false);
    }
  };

  const downloadImage = async () => {
    if (!generatedImage) return;

    try {
      const response = await fetch(generatedImage);

      if (!response.ok) {
        throw new Error("Could not download the image.");
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = objectUrl;
      link.download = `stumzy-ai-${Date.now()}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();

      URL.revokeObjectURL(objectUrl);
    } catch {
      window.open(generatedImage, "_blank", "noopener,noreferrer");
    }
  };

  const copyMessage = async (item: ChatItem) => {
    try {
      await navigator.clipboard.writeText(item.content);
      setCopied(item.id);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      setError("Could not copy this message.");
    }
  };

  const newChat = () => {
    setMessages([]);
    setPrompt("");
    setError("");
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden">
      <div className="mx-auto flex h-full min-h-0 w-full max-w-[1600px] flex-1 flex-col px-3 py-3 sm:px-5 sm:py-4 lg:px-8">

        {/* HEADER */}
        <div className="mb-4 flex shrink-0 flex-wrap items-center justify-between gap-3">
          <div>
            <div className="mb-1 flex items-center gap-2 text-[9px] font-bold tracking-[.25em] text-violet-400">
              <Sparkles size={12} />
              YOUR CREATIVE COMPANION
            </div>

            <h1 className="text-2xl font-extrabold tracking-[-1px] sm:text-3xl">
              Stumzy AI<span className="text-violet-400">.</span>
            </h1>

            <p className={`mt-1 text-xs ${muted}`}>
              Think, create, explore and bring your ideas to life.
            </p>
          </div>

          <button
            onClick={newChat}
            className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition hover:border-violet-400/40 ${panel}`}
          >
            <Plus size={15} />
            New chat
          </button>
        </div>

        {/* MODE SELECTOR */}
        <div className={`mb-4 flex w-fit shrink-0 gap-1 rounded-xl border p-1 ${panel}`}>
          <button
            onClick={() => {
              setMode("chat");
              setError("");
            }}
            className={`flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-bold ${
              mode === "chat" ? "bg-violet-600 text-white" : muted
            }`}
          >
            <MessageCircle size={15} />
            AI Chat
          </button>

          <button
            onClick={() => {
              setMode("image");
              setError("");
            }}
            className={`flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-bold ${
              mode === "image" ? "bg-violet-600 text-white" : muted
            }`}
          >
            <ImageIcon size={15} />
            Image Studio
          </button>
        </div>

        {error && (
          <div className="mb-3 shrink-0 rounded-xl border border-red-400/20 bg-red-500/[.08] px-4 py-3 text-xs text-red-400">
            {error}
          </div>
        )}

        {mode === "chat" ? (
          <div className={`flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border sm:rounded-[26px] ${panel}`}>

            {messages.length === 0 ? (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-6 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-[20px] bg-gradient-to-br from-violet-500 to-indigo-600 text-white">
                  <Sparkles size={26} />
                </div>

                <p className="text-lg font-extrabold sm:text-xl">
                  What can I help you with?
                </p>

                <p className={`mt-2 max-w-md text-xs leading-6 ${muted}`}>
                  Ask questions, brainstorm ideas, write content, learn new things
                  or work through a problem.
                </p>

                <div className="mt-6 grid w-full max-w-2xl gap-2 sm:grid-cols-2">
                  {starterPrompts.map(item => (
                    <button
                      key={item}
                      onClick={() => setPrompt(item)}
                      className={`rounded-xl border p-3 text-left text-xs font-medium hover:border-violet-400/40 hover:bg-violet-500/[.06] sm:p-4 ${
                        dark ? "border-white/[.07]" : "border-[#e8e4f1]"
                      }`}
                    >
                      <Sparkles size={14} className="mb-2 text-violet-400" />
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div
                ref={chatScrollRef}
                className="stumzy-scrollbar flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain p-3 sm:p-5 lg:p-7"
                style={{
                  scrollbarWidth: "thin",
                  WebkitOverflowScrolling: "touch"
                }}
              >
                <div className="mt-auto flex flex-col gap-5">
                  {messages.map(item => (
                    <div
                      key={item.id}
                      className={`flex gap-2 sm:gap-3 ${
                        item.role === "user" ? "justify-end" : "justify-start"
                      }`}
                    >
                      {item.role === "assistant" && (
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white">
                          <Bot size={16} />
                        </div>
                      )}

                      <div
                        className={`min-w-0 max-w-[88%] break-words rounded-2xl px-3 py-3 sm:px-4 ${
                          item.role === "user"
                            ? "rounded-br-md bg-violet-600 text-white"
                            : dark
                              ? "rounded-bl-md bg-[#1b263c]"
                              : "rounded-bl-md bg-[#f2eff9] text-[#211c35]"
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words text-[13px] leading-7">
                          {item.content}
                        </p>

                        {item.role === "assistant" && (
                          <button
                            onClick={() => void copyMessage(item)}
                            className={`mt-3 flex items-center gap-1.5 text-[10px] ${muted}`}
                          >
                            <Copy size={11} />
                            {copied === item.id ? "Copied" : "Copy"}
                          </button>
                        )}
                      </div>

                      {item.role === "user" && (
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
                          <User size={16} />
                        </div>
                      )}
                    </div>
                  ))}

                  {loading && (
                    <div className="flex items-center gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white">
                        <Bot size={16} />
                      </div>

                      <div className={`flex items-center gap-2 rounded-xl px-4 py-3 text-xs ${
                        dark ? "bg-[#1b263c]" : "bg-[#f2eff9]"
                      }`}>
                        <Loader2 size={14} className="animate-spin text-violet-400" />
                        STUMZY AI is thinking…
                      </div>
                    </div>
                  )}

                  <div ref={bottomRef} />
                </div>
              </div>
            )}

            <form
              onSubmit={sendChat}
              className={`shrink-0 border-t p-3 sm:p-4 ${
                dark ? "border-white/[.07]" : "border-[#e8e4f1]"
              }`}
            >
              <div className={`flex items-end gap-2 rounded-2xl border p-2 ${field}`}>
                <textarea
                  value={prompt}
                  onChange={e => setPrompt(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void sendChat();
                    }
                  }}
                  rows={2}
                  placeholder="Message STUMZY AI…"
                  className="max-h-28 min-h-[44px] flex-1 resize-none bg-transparent px-3 py-2 text-xs leading-6 outline-none"
                />

                <button
                  type="submit"
                  disabled={!prompt.trim() || loading}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white hover:bg-violet-500 disabled:opacity-40"
                  title="Send message"
                >
                  {loading
                    ? <Loader2 size={17} className="animate-spin" />
                    : <Send size={17} />
                  }
                </button>
              </div>

              <p className={`mt-2 text-center text-[9px] ${muted}`}>
                STUMZY AI CAN MAKE MISTAKES. CHECK IMPORTANT INFORMATION.
              </p>
            </form>
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_minmax(280px,.85fr)]">

            {/* IMAGE GENERATION SETTINGS */}
            <div className={`rounded-2xl border p-4 sm:rounded-[26px] sm:p-6 ${panel}`}>
              <div className="mb-5 flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-400">
                  <WandSparkles size={21} />
                </div>

                <div>
                  <h2 className="text-sm font-extrabold">Create an image</h2>
                  <p className={`mt-1 text-[10px] ${muted}`}>
                    Turn your imagination into visuals.
                  </p>
                </div>
              </div>

              <label className="mb-2 block text-xs font-bold">
                Describe your image
              </label>

              <textarea
                value={imagePrompt}
                onChange={e => setImagePrompt(e.target.value)}
                rows={5}
                maxLength={2000}
                placeholder="Example: A futuristic city in Lagos at sunset, cinematic lighting, beautiful architecture, ultra-detailed..."
                className={`w-full resize-y rounded-2xl border p-4 text-xs leading-6 outline-none focus:border-violet-400/50 ${field}`}
              />

              <div className={`mt-2 text-right text-[9px] ${muted}`}>
                {imagePrompt.length}/2000
              </div>

              <button
                type="button"
                onClick={() => setShowSettings(v => !v)}
                className={`mt-3 flex w-full items-center justify-between rounded-xl border px-4 py-3 text-xs font-semibold ${
                  dark ? "border-white/[.08]" : "border-[#e8e4f1]"
                }`}
              >
                Image settings
                <ChevronDown
                  size={15}
                  className={`transition ${showSettings ? "rotate-180" : ""}`}
                />
              </button>

              {showSettings && (
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className={`mb-2 block text-[10px] font-bold ${muted}`}>
                      STYLE
                    </label>

                    <select
                      value={imageStyle}
                      onChange={e => setImageStyle(e.target.value)}
                      className={`w-full rounded-xl border px-3 py-3 text-xs outline-none ${field}`}
                    >
                      <option value="realistic">Photorealistic</option>
                      <option value="photography">Photography</option>
                      <option value="anime">Anime</option>
                      <option value="cartoon">Cartoon</option>
                      <option value="3d">3D render</option>
                      <option value="painting">Painting</option>
                      <option value="digital">Digital art</option>
                      <option value="cinematic">Cinematic</option>
                      <option value="watercolor">Watercolor</option>
                    </select>
                  </div>

                  <div>
                    <label className={`mb-2 block text-[10px] font-bold ${muted}`}>
                      IMAGE SIZE
                    </label>

                    <select
                      value={imageSize}
                      onChange={e => setImageSize(e.target.value)}
                      className={`w-full rounded-xl border px-3 py-3 text-xs outline-none ${field}`}
                    >
                      <option value="square">Square · 1:1</option>
                      <option value="portrait">Portrait · 3:4</option>
                      <option value="landscape">Landscape · 4:3</option>
                      <option value="9:16">Vertical · 9:16</option>
                      <option value="16:9">Wide · 16:9</option>
                    </select>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => void generateImage()}
                disabled={!imagePrompt.trim() || generatingImage}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-4 text-xs font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {generatingImage ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Creating your image…
                  </>
                ) : (
                  <>
                    <Sparkles size={16} />
                    Generate image
                  </>
                )}
              </button>

              <p className={`mt-4 text-[10px] leading-5 ${muted}`}>
                Powered by fal.ai FLUX. Image generation may use your fal.ai account credits.
              </p>
            </div>

            {/* IMAGE PREVIEW */}
            <div className={`flex min-h-[300px] flex-col rounded-2xl border p-4 sm:rounded-[26px] sm:p-6 ${panel}`}>
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold">Your creation</h2>
                  <p className={`mt-1 text-[10px] ${muted}`}>
                    Your generated image appears here.
                  </p>
                </div>

                {generatedImage && (
                  <button
                    type="button"
                    onClick={() => void generateImage()}
                    disabled={generatingImage}
                    className="flex items-center gap-1.5 rounded-lg border border-violet-400/20 px-3 py-2 text-[10px] font-bold text-violet-400 disabled:opacity-40"
                  >
                    <RefreshCw size={12} />
                    Regenerate
                  </button>
                )}
              </div>

              <div className={`relative flex min-h-[260px] flex-1 items-center justify-center overflow-hidden rounded-2xl border ${
                dark
                  ? "border-white/[.06] bg-[#0b1221]"
                  : "border-[#e8e4f1] bg-[#f8f7fc]"
              }`}>
                {generatedImage ? (
                  <img
                    src={generatedImage}
                    alt="Image generated by STUMZY AI"
                    className="h-full max-h-[600px] w-full object-contain"
                  />
                ) : generatingImage ? (
                  <div className="px-6 text-center">
                    <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-400">
                      <Loader2 size={30} className="animate-spin" />
                    </div>
                    <p className="text-xs font-bold">Creating your masterpiece…</p>
                    <p className={`mt-2 text-[10px] ${muted}`}>
                      STUMZY AI is bringing your idea to life.
                    </p>
                  </div>
                ) : (
                  <div className="px-6 text-center">
                    <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-400">
                      <ImageIcon size={25} />
                    </div>

                    <p className="text-xs font-bold">Your canvas is ready</p>

                    <p className={`mt-2 max-w-[220px] text-[10px] leading-5 ${muted}`}>
                      Describe your idea and click Generate image to create your first masterpiece.
                    </p>
                  </div>
                )}
              </div>

              {generatedImage && (
                <button
                  type="button"
                  onClick={() => void downloadImage()}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3.5 text-xs font-bold text-white transition hover:bg-violet-500"
                >
                  <Download size={15} />
                  Download image
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
