
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Phone, PhoneCall, PhoneOff, Video, VideoOff, Mic, MicOff,
  Volume2, VolumeX, Camera, Clock3, UserRound, RefreshCw,
  AlertCircle, Check, X, Loader2
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Person = {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
};

type CallType = "voice" | "video";

type CallRecord = {
  id: string;
  conversation_id: string;
  caller_id: string;
  callee_id: string;
  call_type: CallType;
  status: string;
  created_at: string;
  answered_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
};

type SignalRecord = {
  id: string;
  call_id: string;
  sender_id: string;
  recipient_id: string;
  signal_type: "offer" | "answer" | "ice-candidate";
  payload: any;
};

type ActiveCall = {
  id: string;
  person: Person;
  type: CallType;
  direction: "outgoing" | "incoming";
  status: string;
  startedAt: number | null;
};

const supabase = createClient();

const rtcConfiguration: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
  ]
};

function displayName(person?: Person | null) {
  return person?.full_name || person?.username || "STUMZY user";
}

function avatarLetters(person?: Person | null) {
  return displayName(person)
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? "")
    .join("");
}

function formatDuration(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function friendlyTime(value: string) {
  return new Date(value).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

export default function Calls({
  userId,
  people,
  dark
}: {
  userId: string;
  people: Person[];
  dark: boolean;
}) {
  const [history, setHistory] = useState<CallRecord[]>([]);
  const [incomingCalls, setIncomingCalls] = useState<CallRecord[]>([]);
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [callFilter, setCallFilter] = useState<"all" | "missed">("all");

  const peerRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const signalChannelRef = useRef<any>(null);
  const callChannelRef = useRef<any>(null);
  const activeCallRef = useRef<ActiveCall | null>(null);
  const processedSignalsRef = useRef<Set<string>>(new Set());
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const callTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const elapsedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);

  const panel = dark
    ? "border-white/[.07] bg-[#101729]"
    : "border-[#e8e4f1] bg-white";

  const mutedText = dark ? "text-[#9299b0]" : "text-[#89849b]";

  const personFor = useCallback((id: string) => {
    return people.find(person => person.id === id) ?? null;
  }, [people]);

  const updateActiveCall = (call: ActiveCall | null) => {
    activeCallRef.current = call;
    setActiveCall(call);
  };

  const loadHistory = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const { data, error } = await supabase
        .from("calls")
        .select("*")
        .or(`caller_id.eq.${userId},callee_id.eq.${userId}`)
        .order("created_at", { ascending: false })
        .limit(40);

      if (error) throw error;

      setHistory((data ?? []) as CallRecord[]);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not load call history."
      );
    } finally {
      setLoading(false);
    }
  }, [userId]);

  const stopTimers = () => {
    if (callTimerRef.current) {
      clearTimeout(callTimerRef.current);
      callTimerRef.current = null;
    }

    if (elapsedTimerRef.current) {
      clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
  };

  const closeConnections = async () => {
    stopTimers();

    if (signalChannelRef.current) {
      await supabase.removeChannel(signalChannelRef.current);
      signalChannelRef.current = null;
    }

    if (callChannelRef.current) {
      await supabase.removeChannel(callChannelRef.current);
      callChannelRef.current = null;
    }

    if (peerRef.current) {
      peerRef.current.onicecandidate = null;
      peerRef.current.ontrack = null;
      peerRef.current.onconnectionstatechange = null;
      peerRef.current.close();
      peerRef.current = null;
    }

    localStreamRef.current?.getTracks().forEach(track => track.stop());
    localStreamRef.current = null;

    remoteStreamRef.current?.getTracks().forEach(track => track.stop());
    remoteStreamRef.current = null;

    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;

    pendingCandidatesRef.current = [];
    processedSignalsRef.current.clear();
    setElapsed(0);
    setMuted(false);
    setSpeakerOn(true);
    setCameraOn(true);
  };

  const insertSignal = async (
    callId: string,
    recipientId: string,
    signalType: SignalRecord["signal_type"],
    payload: unknown
  ) => {
    const { error } = await supabase.from("call_signals").insert({
      call_id: callId,
      sender_id: userId,
      recipient_id: recipientId,
      signal_type: signalType,
      payload
    });

    if (error) throw error;
  };

  const applyPendingCandidates = async (peer: RTCPeerConnection) => {
    if (!peer.remoteDescription) return;

    const queued = [...pendingCandidatesRef.current];
    pendingCandidatesRef.current = [];

    for (const candidate of queued) {
      try {
        await peer.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (error) {
        console.warn("Could not apply queued ICE candidate:", error);
      }
    }
  };

  const processSignal = async (signal: SignalRecord) => {
    if (processedSignalsRef.current.has(signal.id)) return;

    const active = activeCallRef.current;
    const peer = peerRef.current;

    if (!active || !peer || signal.call_id !== active.id) return;

    processedSignalsRef.current.add(signal.id);

    try {
      if (signal.signal_type === "answer") {
        if (peer.signalingState !== "have-local-offer") return;

        await peer.setRemoteDescription(
          new RTCSessionDescription(signal.payload as RTCSessionDescriptionInit)
        );

        await applyPendingCandidates(peer);

        const started = {
          ...active,
          status: "ongoing",
          startedAt: Date.now()
        };

        updateActiveCall(started);
        setMessage("");
        await supabase.from("calls")
          .update({ status: "ongoing", answered_at: new Date().toISOString() })
          .eq("id", active.id);
      }

      if (signal.signal_type === "offer") {
        if (active.direction !== "incoming") return;
        if (peer.signalingState !== "stable") return;

        await peer.setRemoteDescription(
          new RTCSessionDescription(signal.payload as RTCSessionDescriptionInit)
        );

        await applyPendingCandidates(peer);

        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);

        await insertSignal(
          active.id,
          signal.sender_id,
          "answer",
          peer.localDescription
        );

        const started = {
          ...active,
          status: "ongoing",
          startedAt: Date.now()
        };

        updateActiveCall(started);
        setMessage("");

        await supabase.from("calls")
          .update({ status: "ongoing", answered_at: new Date().toISOString() })
          .eq("id", active.id);
      }

      if (signal.signal_type === "ice-candidate") {
        const candidate = signal.payload as RTCIceCandidateInit;

        if (peer.remoteDescription) {
          await peer.addIceCandidate(new RTCIceCandidate(candidate));
        } else {
          pendingCandidatesRef.current.push(candidate);
        }
      }
    } catch (error) {
      console.error("WebRTC signalling error:", error);
      setMessage(
        error instanceof Error
          ? `Connection error: ${error.message}`
          : "A connection error occurred."
      );
    }
  };

  const subscribeToSignals = async (
    callId: string,
    otherUserId: string
  ) => {
    if (signalChannelRef.current) {
      await supabase.removeChannel(signalChannelRef.current);
      signalChannelRef.current = null;
    }

    const channel = supabase
      .channel(`call-signals-${callId}-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "call_signals",
          filter: `recipient_id=eq.${userId}`
        },
        payload => {
          const signal = payload.new as SignalRecord;
          if (signal.call_id === callId && signal.sender_id === otherUserId) {
            void processSignal(signal);
          }
        }
      );

    signalChannelRef.current = channel;

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error("Could not connect to call signalling. Please try again."));
      }, 12000);

      channel.subscribe(status => {
        if (status === "SUBSCRIBED") {
          clearTimeout(timeout);
          resolve();
        }

        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          clearTimeout(timeout);
          reject(new Error("Call signalling connection failed."));
        }
      });
    });
  };

  const createPeerConnection = (
    callId: string,
    otherUserId: string,
    stream: MediaStream
  ) => {
    const peer = new RTCPeerConnection(rtcConfiguration);
    peerRef.current = peer;

    stream.getTracks().forEach(track => {
      peer.addTrack(track, stream);
    });

    const remoteStream = new MediaStream();
    remoteStreamRef.current = remoteStream;

    peer.ontrack = event => {
      event.track.onunmute = () => {
        event.streams[0]?.getTracks().forEach(track => {
          if (!remoteStream.getTracks().some(existing => existing.id === track.id)) {
            remoteStream.addTrack(track);
          }
        });

        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
          void remoteVideoRef.current.play().catch(() => {});
        }
      };

      if (event.streams[0]) {
        event.streams[0].getTracks().forEach(track => {
          if (!remoteStream.getTracks().some(existing => existing.id === track.id)) {
            remoteStream.addTrack(track);
          }
        });
      } else if (!remoteStream.getTracks().some(track => track.id === event.track.id)) {
        remoteStream.addTrack(event.track);
      }

      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStream;
        void remoteVideoRef.current.play().catch(() => {});
      }
    };

    peer.onicecandidate = event => {
      if (event.candidate) {
        void insertSignal(
          callId,
          otherUserId,
          "ice-candidate",
          event.candidate.toJSON()
        ).catch(error => {
          console.error("Could not send ICE candidate:", error);
        });
      }
    };

    peer.onconnectionstatechange = () => {
      const state = peer.connectionState;

      if (state === "connected") {
        setMessage("");
      }

      if (state === "failed") {
        setMessage("The call connection failed. Check your network and try again.");
      }

      if (state === "disconnected") {
        setMessage("Connection interrupted. Trying to reconnect…");
      }
    };

    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
    }

    return peer;
  };

  const subscribeToCallStatus = async (callId: string) => {
    if (callChannelRef.current) {
      await supabase.removeChannel(callChannelRef.current);
    }

    const channel = supabase
      .channel(`call-status-${callId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "calls",
          filter: `id=eq.${callId}`
        },
        payload => {
          const updated = payload.new as CallRecord;

          if (["ended", "declined", "missed", "cancelled"].includes(updated.status)) {
            const current = activeCallRef.current;

            if (current?.id === updated.id) {
              updateActiveCall(null);
              void closeConnections();
              setMessage(
                updated.status === "declined"
                  ? "The call was declined."
                  : updated.status === "missed"
                    ? "The call was missed."
                    : "The call has ended."
              );
              void loadHistory();
            }
          }

          if (updated.status === "ongoing") {
            const current = activeCallRef.current;
            if (current?.id === updated.id && current.status !== "ongoing") {
              updateActiveCall({
                ...current,
                status: "ongoing",
                startedAt: Date.now()
              });
            }
          }
        }
      );

    callChannelRef.current = channel;

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error("Could not subscribe to call status."));
      }, 12000);

      channel.subscribe(status => {
        if (status === "SUBSCRIBED") {
          clearTimeout(timeout);
          resolve();
        }

        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          clearTimeout(timeout);
          reject(new Error("Call status connection failed."));
        }
      });
    });
  };

  const getConversationId = async (otherUserId: string) => {
    const [firstUser, secondUser] = [userId, otherUserId].sort();

    const existing = await supabase
      .from("conversations")
      .select("id")
      .eq("user_one", firstUser)
      .eq("user_two", secondUser)
      .maybeSingle();

    if (existing.error) throw existing.error;
    if (existing.data?.id) return existing.data.id as string;

    const created = await supabase
      .from("conversations")
      .insert({ user_one: firstUser, user_two: secondUser })
      .select("id")
      .single();

    if (!created.error) return created.data.id as string;

    const retry = await supabase
      .from("conversations")
      .select("id")
      .eq("user_one", firstUser)
      .eq("user_two", secondUser)
      .single();

    if (retry.error) throw created.error;
    return retry.data.id as string;
  };

  const startCall = async (person: Person, type: CallType) => {
    if (busy || activeCallRef.current) return;

    setBusy(true);
    setMessage("");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Your browser does not support microphone or camera access.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        },
        video: type === "video"
          ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" }
          : false
      });

      localStreamRef.current = stream;

      const conversationId = await getConversationId(person.id);

      const { data: call, error } = await supabase
        .from("calls")
        .insert({
          conversation_id: conversationId,
          caller_id: userId,
          callee_id: person.id,
          call_type: type,
          status: "ringing"
        })
        .select("*")
        .single();

      if (error) throw error;

      const current: ActiveCall = {
        id: call.id,
        person,
        type,
        direction: "outgoing",
        status: "ringing",
        startedAt: null
      };

      updateActiveCall(current);

      const peer = createPeerConnection(call.id, person.id, stream);

      await subscribeToCallStatus(call.id);
      await subscribeToSignals(call.id, person.id);

      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);

      await insertSignal(call.id, person.id, "offer", peer.localDescription);

      callTimerRef.current = setTimeout(async () => {
        const latest = activeCallRef.current as ActiveCall | null;

        if (latest && latest.id === call.id && latest.status === "ringing") {
          await supabase.from("calls").update({
            status: "missed",
            ended_at: new Date().toISOString()
          }).eq("id", call.id);

          updateActiveCall(null);
          await closeConnections();
          setMessage("No answer. Your call was marked as missed.");
          await loadHistory();
        }
      }, 45000);
    } catch (error) {
      console.error("Could not start call:", error);

      const active = activeCallRef.current as ActiveCall | null;

      if (active) {
        await supabase.from("calls").update({
          status: "cancelled",
          ended_at: new Date().toISOString()
        }).eq("id", active.id);
      }

      updateActiveCall(null);
      await closeConnections();

      setMessage(
        error instanceof Error
          ? error.message
          : "Could not start your call. Check your device permissions."
      );
    } finally {
      setBusy(false);
    }
  };

  const acceptCall = async (call: CallRecord) => {
    if (busy || activeCallRef.current) return;

    const person = personFor(call.caller_id);

    if (!person) {
      setMessage("This caller is not in your contacts.");
      return;
    }

    setBusy(true);
    setMessage("");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        },
        video: call.call_type === "video"
          ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" }
          : false
      });

      localStreamRef.current = stream;

      const current: ActiveCall = {
        id: call.id,
        person,
        type: call.call_type,
        direction: "incoming",
        status: "connecting",
        startedAt: null
      };

      updateActiveCall(current);

      createPeerConnection(call.id, call.caller_id, stream);

      await subscribeToCallStatus(call.id);
      await subscribeToSignals(call.id, call.caller_id);

      const { data: offers, error } = await supabase
        .from("call_signals")
        .select("*")
        .eq("call_id", call.id)
        .eq("signal_type", "offer")
        .eq("sender_id", call.caller_id)
        .order("created_at", { ascending: true })
        .limit(1);

      if (error) throw error;

      if (!offers?.length) {
        throw new Error("The caller's connection offer was not found. Please try again.");
      }

      await processSignal(offers[0] as SignalRecord);

      setIncomingCalls(items => items.filter(item => item.id !== call.id));

      if (callTimerRef.current) {
        clearTimeout(callTimerRef.current);
        callTimerRef.current = null;
      }
    } catch (error) {
      console.error("Could not accept call:", error);

      await supabase.from("calls").update({
        status: "declined",
        ended_at: new Date().toISOString()
      }).eq("id", call.id);

      updateActiveCall(null);
      await closeConnections();

      setMessage(
        error instanceof Error
          ? error.message
          : "Could not connect this call."
      );
    } finally {
      setBusy(false);
      void loadHistory();
    }
  };

  const declineCall = async (call: CallRecord) => {
    setIncomingCalls(items => items.filter(item => item.id !== call.id));

    const { error } = await supabase.from("calls").update({
      status: "declined",
      ended_at: new Date().toISOString()
    }).eq("id", call.id);

    if (error) {
      setMessage(error.message);
    }

    void loadHistory();
  };

  const endCall = async () => {
    const current = activeCallRef.current;
    if (!current) return;

    updateActiveCall(null);

    const startedAt = current.startedAt;
    const duration = startedAt
      ? Math.max(0, Math.floor((Date.now() - startedAt) / 1000))
      : 0;

    await supabase.from("calls").update({
      status: current.status === "ringing" ? "cancelled" : "ended",
      ended_at: new Date().toISOString(),
      duration_seconds: duration
    }).eq("id", current.id);

    await closeConnections();
    setMessage("Call ended.");
    await loadHistory();
  };

  const toggleMute = () => {
    const next = !muted;
    localStreamRef.current?.getAudioTracks().forEach(track => {
      track.enabled = !next;
    });
    setMuted(next);
  };

  const toggleCamera = () => {
    const next = !cameraOn;
    localStreamRef.current?.getVideoTracks().forEach(track => {
      track.enabled = next;
    });
    setCameraOn(next);
  };

  const toggleSpeaker = () => {
    const next = !speakerOn;
    if (remoteVideoRef.current) {
      remoteVideoRef.current.muted = !next;
    }
    setSpeakerOn(next);
  };

  useEffect(() => {
    if (!userId) return;

    void loadHistory();

    const channel = supabase
      .channel(`incoming-calls-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "calls",
          filter: `callee_id=eq.${userId}`
        },
        payload => {
          const call = payload.new as CallRecord;

          if (call.status === "ringing" && !activeCallRef.current) {
            setIncomingCalls(current =>
              current.some(item => item.id === call.id)
                ? current
                : [call, ...current]
            );
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
      void closeConnections();
    };
  }, [userId, loadHistory]);

  useEffect(() => {
    if (!activeCall?.startedAt || activeCall.status !== "ongoing") {
      if (elapsedTimerRef.current) {
        clearInterval(elapsedTimerRef.current);
        elapsedTimerRef.current = null;
      }
      return;
    }

    const start = activeCall.startedAt;

    const update = () => {
      setElapsed(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    };

    update();
    elapsedTimerRef.current = setInterval(update, 1000);

    return () => {
      if (elapsedTimerRef.current) {
        clearInterval(elapsedTimerRef.current);
        elapsedTimerRef.current = null;
      }
    };
  }, [activeCall?.startedAt, activeCall?.status]);

  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }

    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
      remoteVideoRef.current.muted = !speakerOn;
    }
  }, [activeCall, speakerOn]);

  const filteredPeople = people.filter(person =>
    displayName(person).toLowerCase().includes(search.toLowerCase()) ||
    (person.username ?? "").toLowerCase().includes(search.toLowerCase())
  );

  const visibleHistory = history.filter(call => {
    if (callFilter === "missed") return call.status === "missed";
    return true;
  });

  const incomingPerson = (call: CallRecord) => personFor(call.caller_id);

  return (
    <div className="stumzy-scrollbar flex-1 overflow-y-auto">
      <div className="mx-auto max-w-6xl p-5 md:p-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold tracking-[.28em] text-violet-400">
              STUMZY CONNECTIONS
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-[-1.5px]">
              Calls<span className="text-violet-400">.</span>
            </h1>
            <p className={`mt-2 text-sm ${mutedText}`}>
              Hear their voice. See their face. Stay connected.
            </p>
          </div>

          <button
            onClick={() => void loadHistory()}
            className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold ${panel}`}
          >
            <RefreshCw size={14}/> Refresh
          </button>
        </div>

        {message && (
          <div className="mb-5 flex items-start gap-2 rounded-xl border border-amber-400/20 bg-amber-400/[.08] p-3 text-xs text-amber-200">
            <AlertCircle size={16} className="mt-0.5 shrink-0"/>
            <span>{message}</span>
            <button onClick={() => setMessage("")} className="ml-auto">
              <X size={14}/>
            </button>
          </div>
        )}

        {incomingCalls.map(call => {
          const caller = incomingPerson(call);

          return (
            <div key={call.id} className="mb-5 flex flex-wrap items-center gap-4 rounded-2xl border border-violet-400/30 bg-violet-500/[.09] p-5">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500/20 text-sm font-bold text-violet-300">
                {avatarLetters(caller)}
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">{displayName(caller)}</p>
                <p className={`mt-1 text-xs ${mutedText}`}>
                  Incoming {call.call_type} call…
                </p>
              </div>

              <button
                onClick={() => void declineCall(call)}
                disabled={busy}
                className="flex items-center gap-2 rounded-xl bg-red-500/15 px-4 py-3 text-xs font-bold text-red-400"
              >
                <PhoneOff size={15}/> Decline
              </button>

              <button
                onClick={() => void acceptCall(call)}
                disabled={busy || !!activeCall}
                className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-xs font-bold text-white disabled:opacity-50"
              >
                {busy ? <Loader2 size={15} className="animate-spin"/> : <Phone size={15}/>}
                Accept
              </button>
            </div>
          );
        })}

        {activeCall && (
          <div className="mb-8 overflow-hidden rounded-[28px] border border-violet-400/20 bg-[#11182b] text-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
              <div>
                <p className="text-[10px] font-bold tracking-[.2em] text-violet-300">
                  {activeCall.direction === "incoming" ? "INCOMING CALL" : "OUTGOING CALL"}
                </p>
                <p className="mt-1 text-sm font-bold">{displayName(activeCall.person)}</p>
              </div>

              <div className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold">
                {activeCall.status === "ongoing"
                  ? formatDuration(elapsed)
                  : activeCall.status === "ringing"
                    ? "Ringing…"
                    : "Connecting…"}
              </div>
            </div>

            <div className="relative grid min-h-[300px] place-items-center bg-[#090e1b] p-4">
              {activeCall.type === "video" ? (
                <>
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                  <div className="absolute bottom-4 right-4 h-28 w-40 overflow-hidden rounded-2xl border border-white/20 bg-[#171f33] shadow-xl">
                    <video
                      ref={localVideoRef}
                      autoPlay
                      muted
                      playsInline
                      className="h-full w-full object-cover"
                    />
                  </div>
                </>
              ) : (
                <>
                  <video ref={remoteVideoRef} autoPlay playsInline className="hidden"/>
                  <video ref={localVideoRef} autoPlay muted playsInline className="hidden"/>
                  <div className="flex flex-col items-center">
                    <div className="flex h-28 w-28 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 text-3xl font-bold shadow-2xl shadow-violet-950/50">
                      {avatarLetters(activeCall.person)}
                    </div>
                    <p className="mt-5 text-lg font-bold">{displayName(activeCall.person)}</p>
                    <p className="mt-2 text-xs text-violet-200/70">
                      {activeCall.status === "ongoing" ? "Connected" : "Waiting for connection"}
                    </p>
                  </div>
                </>
              )}

              {activeCall.type === "video" && activeCall.status !== "ongoing" && (
                <div className="absolute left-4 top-4 rounded-full bg-black/50 px-3 py-1.5 text-[10px] font-semibold">
                  Connecting video…
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 px-4 py-5">
              <button
                onClick={toggleMute}
                className={`flex h-12 w-12 items-center justify-center rounded-full ${muted ? "bg-red-500 text-white" : "bg-white/10 text-white"}`}
                title={muted ? "Unmute microphone" : "Mute microphone"}
              >
                {muted ? <MicOff size={19}/> : <Mic size={19}/>}
              </button>

              {activeCall.type === "video" && (
                <button
                  onClick={toggleCamera}
                  className={`flex h-12 w-12 items-center justify-center rounded-full ${!cameraOn ? "bg-red-500 text-white" : "bg-white/10 text-white"}`}
                  title={cameraOn ? "Turn camera off" : "Turn camera on"}
                >
                  {cameraOn ? <Video size={19}/> : <VideoOff size={19}/>}
                </button>
              )}

              <button
                onClick={toggleSpeaker}
                className={`flex h-12 w-12 items-center justify-center rounded-full ${!speakerOn ? "bg-red-500 text-white" : "bg-white/10 text-white"}`}
                title={speakerOn ? "Mute speaker" : "Enable speaker"}
              >
                {speakerOn ? <Volume2 size={19}/> : <VolumeX size={19}/>}
              </button>

              <button
                onClick={() => void endCall()}
                className="flex h-14 w-14 items-center justify-center rounded-full bg-red-600 text-white shadow-lg shadow-red-950/40 hover:bg-red-500"
                title="End call"
              >
                <PhoneOff size={21}/>
              </button>
            </div>
          </div>
        )}

        <div className="mb-8">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold">Start a call</h2>
              <p className={`mt-1 text-xs ${mutedText}`}>Choose a contact to call.</p>
            </div>
            <span className={`text-[10px] ${mutedText}`}>{people.length} contacts</span>
          </div>

          <div className={`mb-4 flex items-center gap-2 rounded-xl border px-3 py-3 ${panel}`}>
            <UserRound size={16} className={mutedText}/>
            <input
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Search your contacts…"
              className="w-full bg-transparent text-xs outline-none"
            />
          </div>

          {filteredPeople.length ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {filteredPeople.map(person => (
                <div key={person.id} className={`flex items-center gap-3 rounded-2xl border p-4 ${panel}`}>
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-violet-500/15 text-sm font-bold text-violet-300">
                    {person.avatar_url
                      ? <img src={person.avatar_url} alt="" className="h-full w-full object-cover"/>
                      : avatarLetters(person)}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold">{displayName(person)}</p>
                    <p className={`mt-1 truncate text-[10px] ${mutedText}`}>
                      @{person.username || "stumzy-user"}
                    </p>
                  </div>

                  <div className="flex gap-1.5">
                    <button
                      onClick={() => void startCall(person, "voice")}
                      disabled={busy || !!activeCall}
                      title="Voice call"
                      className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400 hover:bg-violet-500/25 disabled:opacity-40"
                    >
                      <Phone size={15}/>
                    </button>

                    <button
                      onClick={() => void startCall(person, "video")}
                      disabled={busy || !!activeCall}
                      title="Video call"
                      className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400 hover:bg-indigo-500/25 disabled:opacity-40"
                    >
                      <Video size={15}/>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className={`rounded-2xl border border-dashed p-8 text-center ${panel}`}>
              <UserRound size={25} className={`mx-auto mb-3 ${mutedText}`}/>
              <p className="text-xs font-semibold">
                {people.length ? "No matching contacts" : "No contacts to call yet"}
              </p>
              <p className={`mt-2 text-[11px] ${mutedText}`}>
                Add people to your STUMZY contacts before calling them.
              </p>
            </div>
          )}
        </div>

        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold">Recent calls</h2>
              <p className={`mt-1 text-xs ${mutedText}`}>Your latest voice and video calls.</p>
            </div>

            <div className={`flex rounded-xl border p-1 ${panel}`}>
              <button
                onClick={() => setCallFilter("all")}
                className={`rounded-lg px-3 py-1.5 text-[10px] font-semibold ${callFilter === "all" ? "bg-violet-600 text-white" : mutedText}`}
              >
                All calls
              </button>
              <button
                onClick={() => setCallFilter("missed")}
                className={`rounded-lg px-3 py-1.5 text-[10px] font-semibold ${callFilter === "missed" ? "bg-violet-600 text-white" : mutedText}`}
              >
                Missed
              </button>
            </div>
          </div>

          {loading ? (
            <div className={`flex items-center justify-center gap-2 rounded-2xl border p-10 text-xs ${panel} ${mutedText}`}>
              <Loader2 size={16} className="animate-spin"/> Loading call history…
            </div>
          ) : visibleHistory.length ? (
            <div className={`overflow-hidden rounded-2xl border ${panel}`}>
              {visibleHistory.map((call, index) => {
                const otherId = call.caller_id === userId ? call.callee_id : call.caller_id;
                const person = personFor(otherId);
                const missed = call.status === "missed";
                const outgoing = call.caller_id === userId;

                return (
                  <div
                    key={call.id}
                    className={`flex items-center gap-3 px-4 py-4 ${index ? dark ? "border-t border-white/[.06]" : "border-t border-[#eeeaf4]" : ""}`}
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-xs font-bold text-violet-300">
                      {avatarLetters(person)}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className={`truncate text-xs font-semibold ${missed ? "text-red-400" : ""}`}>
                        {displayName(person)}
                      </p>
                      <p className={`mt-1 flex items-center gap-1.5 text-[10px] ${mutedText}`}>
                        {call.call_type === "video" ? <Video size={11}/> : <Phone size={11}/>}
                        {outgoing ? "Outgoing" : "Incoming"} · {call.status}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className={`text-[10px] ${mutedText}`}>{friendlyTime(call.created_at)}</p>
                      {call.duration_seconds != null && (
                        <p className={`mt-1 text-[10px] ${mutedText}`}>
                          {formatDuration(call.duration_seconds)}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className={`rounded-2xl border border-dashed p-8 text-center ${panel}`}>
              <Clock3 size={25} className={`mx-auto mb-3 ${mutedText}`}/>
              <p className="text-xs font-semibold">No calls here yet</p>
              <p className={`mt-2 text-[11px] ${mutedText}`}>
                Your call history will appear here.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
