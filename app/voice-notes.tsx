
"use client";

import { useEffect, useRef, useState } from "react";
import {
  Mic, Square, Play, Pause, Trash2, Send, Loader2,
  Volume2
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const supabase = createClient();

type VoiceNote = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  media_type?: string | null;
  media_path?: string | null;
  duration_seconds?: number | null;
};

type Props = {
  userId: string;
  conversationId: string;
  dark: boolean;
  onSent: (message: VoiceNote) => void;
};

const formatTime = (seconds: number) => {
  const safe = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
};

export function VoiceNoteComposer({
  userId,
  conversationId,
  dark,
  onSent
}: Props) {
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [playing, setPlaying] = useState(false);
  const [uploading, setUploading] = useState(false);
  const previewRef = useRef<HTMLAudioElement | null>(null);

  const muted = dark ? "text-[#929bb3]" : "text-[#89839b]";
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach(track => track.stop());
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const startRecording = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        throw new Error("Voice recording is not supported by this browser.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const preferredType = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus",
        "audio/mp4"
      ].find(type => MediaRecorder.isTypeSupported(type));

      const recorder = new MediaRecorder(
        stream,
        preferredType ? { mimeType: preferredType } : undefined
      );

      recorderRef.current = recorder;

      recorder.ondataavailable = event => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm"
        });

        setAudioBlob(blob);
        setPreviewUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach(track => track.stop());
        streamRef.current = null;
      };

      recorder.start(250);
      setSeconds(0);
      setRecording(true);

      timerRef.current = setInterval(() => {
        setSeconds(current => current + 1);
      }, 1000);
    } catch (error) {
      alert(
        error instanceof Error
          ? error.message
          : "Could not access your microphone."
      );
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (recorderRef.current?.state === "recording") {
      recorderRef.current.stop();
    }

    setRecording(false);
  };

  const discardRecording = () => {
    if (recording) stopRecording();

    previewRef.current?.pause();

    if (previewUrl) URL.revokeObjectURL(previewUrl);

    setAudioBlob(null);
    setPreviewUrl("");
    setSeconds(0);
    setPlaying(false);
  };

  const togglePreview = async () => {
    const audio = previewRef.current;
    if (!audio) return;

    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      try {
        await audio.play();
        setPlaying(true);
      } catch {
        alert("Could not play this recording.");
      }
    }
  };

  const sendVoiceNote = async () => {
    if (!audioBlob || !userId || !conversationId || uploading) return;

    setUploading(true);

    try {
      const extension = audioBlob.type.includes("ogg")
        ? "ogg"
        : audioBlob.type.includes("mp4")
          ? "mp4"
          : audioBlob.type.includes("mpeg")
            ? "mp3"
            : "webm";

      const path =
        `${conversationId}/${userId}/${crypto.randomUUID()}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from("stumzy-voice-notes")
        .upload(path, audioBlob, {
          contentType: audioBlob.type || "audio/webm",
          upsert: false
        });

      if (uploadError) throw uploadError;

      const { data, error } = await supabase.from("messages")
        .insert({
          conversation_id: conversationId,
          sender_id: userId,
          body: "Voice message",
          media_type: "audio",
          media_path: path,
          duration_seconds: seconds
        })
        .select(
          "id,conversation_id,sender_id,body,created_at,media_type,media_path,duration_seconds"
        )
        .single();

      if (error) {
        await supabase.storage.from("stumzy-voice-notes").remove([path]);
        throw error;
      }

      onSent(data as VoiceNote);
      discardRecording();
    } catch (error) {
      alert(
        error instanceof Error
          ? error.message
          : "Your voice note could not be sent."
      );
    } finally {
      setUploading(false);
    }
  };

  const bars = Array.from({ length: 34 }, (_, index) => {
    const height = 7 + ((index * 17 + index * index * 3) % 22);
    return height;
  });

  return (
    <div className="flex min-w-0 flex-1 items-center">
      {recording ? (
        <div className="flex min-w-0 flex-1 items-center gap-3 py-1">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500"/>
          <div className="flex flex-1 items-center gap-[3px] overflow-hidden">
            {bars.map((height, index) => (
              <span
                key={index}
                className="w-[3px] shrink-0 rounded-full bg-violet-400 animate-pulse"
                style={{
                  height: `${height}px`,
                  animationDelay: `${index * 35}ms`
                }}
              />
            ))}
          </div>
          <span className="text-xs font-semibold tabular-nums text-violet-400">
            {formatTime(seconds)}
          </span>
          <button
            type="button"
            onClick={stopRecording}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-500 text-white"
            title="Stop recording"
          >
            <Square size={16} fill="currentColor"/>
          </button>
        </div>
      ) : audioBlob ? (
        <div className="flex min-w-0 flex-1 items-center gap-3 py-1">
          <audio
            ref={previewRef}
            src={previewUrl}
            onEnded={() => setPlaying(false)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => void togglePreview()}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white"
            title="Preview recording"
          >
            {playing ? <Pause size={17}/> : <Play size={17} fill="currentColor"/>}
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex h-8 items-center gap-[3px] overflow-hidden">
              {bars.map((height, index) => (
                <span
                  key={index}
                  className="w-[3px] shrink-0 rounded-full bg-violet-400"
                  style={{ height: `${height}px` }}
                />
              ))}
            </div>
            <p className={`text-[10px] ${muted}`}>
              Voice note preview · {formatTime(seconds)}
            </p>
          </div>

          <button
            type="button"
            onClick={discardRecording}
            disabled={uploading}
            title="Delete recording"
            className={`rounded-lg p-2 ${muted} hover:text-red-400`}
          >
            <Trash2 size={17}/>
          </button>

          <button
            type="button"
            onClick={() => void sendVoiceNote()}
            disabled={uploading}
            title="Send voice note"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-600 text-white disabled:opacity-50"
          >
            {uploading
              ? <Loader2 size={17} className="animate-spin"/>
              : <Send size={16}/>}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void startRecording()}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition hover:bg-violet-500/10 ${muted}`}
          title="Record a voice note"
          aria-label="Record a voice note"
        >
          <Mic size={19} className="text-violet-400"/>
        </button>
      )}
    </div>
  );
}

export function VoiceNoteBubble({
  message,
  mine,
  dark
}: {
  message: VoiceNote;
  mine: boolean;
  dark: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [url, setUrl] = useState("");
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(message.duration_seconds || 0);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    const loadAudio = async () => {
      if (!message.media_path) {
        setError("Audio file is unavailable.");
        return;
      }

      const { data, error: signedError } = await supabase.storage
        .from("stumzy-voice-notes")
        .createSignedUrl(message.media_path, 60 * 60);

      if (!active) return;

      if (signedError || !data?.signedUrl) {
        setError("Could not load this voice note.");
        return;
      }

      setUrl(data.signedUrl);
    };

    void loadAudio();

    return () => {
      active = false;
    };
  }, [message.media_path]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = speed;
  }, [speed, url]);

  const togglePlayback = async () => {
    const audio = audioRef.current;
    if (!audio || !url) return;

    if (playing) {
      audio.pause();
      setPlaying(false);
      return;
    }

    try {
      await audio.play();
      setPlaying(true);
    } catch {
      setError("Playback failed. Please try again.");
    }
  };

  const bars = Array.from({ length:  30 }, (_, index) =>
    7 + ((index * 13 + index * index * 5) % 22)
  );

  return (
    <div className={`min-w-[230px] max-w-[290px] rounded-2xl p-3 ${
      mine
        ? "bg-gradient-to-br from-violet-600 to-indigo-600 text-white"
        : dark
          ? "bg-[#1a2438] text-white"
          : "bg-[#f0eef7] text-[#29243a]"
    }`}>
      <audio
        ref={audioRef}
        src={url || undefined}
        onTimeUpdate={event => {
          const audio = event.currentTarget;
          setCurrentTime(audio.currentTime);
          setProgress(audio.duration ? audio.currentTime / audio.duration : 0);
        }}
        onLoadedMetadata={event => {
          if (event.currentTarget.duration) {
            setDuration(event.currentTarget.duration);
          }
        }}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
          setCurrentTime(0);
        }}
        className="hidden"
      />

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void togglePlayback()}
          disabled={!url || !!error}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/20 disabled:opacity-40"
          title={playing ? "Pause voice note" : "Play voice note"}
        >
          {playing
            ? <Pause size={17}/>
            : <Play size={17} fill="currentColor"/>}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex h-8 items-center gap-[3px]">
            {bars.map((height, index) => (
              <span
                key={index}
                className={`w-[3px] rounded-full ${
                  index / bars.length < progress
                    ? "bg-white"
                    : "bg-white/35"
                }`}
                style={{ height: `${height}px` }}
              />
            ))}
          </div>

          <div className="mt-1 flex items-center justify-between text-[9px] text-white/75">
            <span>{formatTime(playing ? currentTime : duration)}</span>
            <span>{playing ? "Playing" : "Voice message"}</span>
          </div>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between">
        <span className="text-[9px] text-white/60">
          <Volume2 size={11} className="mr-1 inline"/> STUMZY AUDIO
        </span>
        <button
          type="button"
          onClick={() =>
            setSpeed(current => current === 1 ? 1.5 : current === 1.5 ? 2 : 1)
          }
          className="rounded-md bg-white/15 px-2 py-1 text-[10px] font-bold"
          title="Change playback speed"
        >
          {speed}×
        </button>
      </div>

      {error && (
        <p className="mt-2 text-[10px] text-red-200">{error}</p>
      )}
    </div>
  );
}
