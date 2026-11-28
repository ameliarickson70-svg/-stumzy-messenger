
"use client";

import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ShieldCheck, LockKeyhole, ArrowRight, LogOut } from "lucide-react";

const supabase = createClient();

export default function VerifyTwoStepPage() {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(false);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  function updateDigit(value: string, index: number) {
    const digit = value.replace(/\D/g, "").slice(-1);

    const next = pin.split("");
    next[index] = digit;

    const updated = next.join("").slice(0, 6);
    setPin(updated);
    setError("");

    if (digit && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(
    event: React.KeyboardEvent<HTMLInputElement>,
    index: number
  ) {
    if (event.key === "Backspace" && !pin[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }

    if (event.key === "ArrowLeft" && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }

    if (event.key === "ArrowRight" && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  async function verifyPin(event: React.FormEvent) {
    event.preventDefault();

    if (pin.length !== 6) {
      setError("Please enter all six digits.");
      return;
    }

    setBusy(true);
    setError("");
    setLocked(false);

    const { data, error: verifyError } = await supabase.rpc(
      "verify_two_step_pin",
      { p_pin: pin }
    );

    setBusy(false);

    if (verifyError) {
      setError(verifyError.message);
      setPin("");
      inputRefs.current[0]?.focus();
      return;
    }

    if (data === true) {
      window.location.replace("/");
      return;
    }

    setPin("");
    inputRefs.current[0]?.focus();
    setError("Incorrect PIN. Please try again.");
  }

  async function signOut() {
    await supabase.auth.signOut();
    window.location.replace("/login");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#090d19] px-5 py-10 text-white">
      <div className="w-full max-w-[420px]">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 shadow-lg shadow-violet-500/20">
            <ShieldCheck size={32} />
          </div>

          <p className="text-[10px] font-bold tracking-[.3em] text-violet-400">
            STUMZY MESSENGER
          </p>

          <h1 className="mt-4 text-3xl font-extrabold tracking-tight">
            Two-step verification
          </h1>

          <p className="mx-auto mt-3 max-w-[300px] text-sm leading-6 text-slate-400">
            Enter your six-digit security PIN to continue to your account.
          </p>
        </div>

        <form
          onSubmit={verifyPin}
          className="rounded-[28px] border border-white/[.08] bg-[#11182a] p-7 shadow-2xl shadow-black/20"
        >
          <div className="mb-7 flex items-center justify-center gap-2 text-xs font-semibold text-slate-400">
            <LockKeyhole size={15} className="text-violet-400" />
            YOUR ACCOUNT IS PROTECTED
          </div>

          <div className="flex justify-center gap-2">
            {Array.from({ length: 6 }).map((_, index) => (
              <input
                key={index}
                ref={(element) => {
                  inputRefs.current[index] = element;
                }}
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={1}
                value={pin[index] || ""}
                onChange={(event) =>
                  updateDigit(event.target.value, index)
                }
                onKeyDown={(event) => handleKeyDown(event, index)}
                onPaste={(event) => {
                  event.preventDefault();

                  const pasted = event.clipboardData
                    .getData("text")
                    .replace(/\D/g, "")
                    .slice(0, 6);

                  setPin(pasted);
                  setError("");

                  inputRefs.current[
                    Math.min(pasted.length, 5)
                  ]?.focus();
                }}
                className="h-12 w-10 rounded-xl border border-white/10 bg-[#0b1221] text-center text-xl font-bold outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                aria-label={`PIN digit ${index + 1}`}
              />
            ))}
          </div>

          {error && (
            <p className="mt-5 text-center text-xs text-red-400">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy || pin.length !== 6}
            className="mt-7 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-violet-600 text-sm font-bold transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? "Verifying..." : "Verify PIN"}
            {!busy && <ArrowRight size={16} />}
          </button>

          <p className="mt-5 text-center text-[11px] leading-5 text-slate-500">
            Keep your PIN private. Never share it with anyone.
          </p>
        </form>

        <button
          type="button"
          onClick={signOut}
          className="mx-auto mt-7 flex items-center gap-2 text-xs font-semibold text-slate-500 transition hover:text-white"
        >
          <LogOut size={14} />
          Sign out
        </button>
      </div>
    </main>
  );
}
