
export const instant = false;

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

async function submitAppeal(formData: FormData) {
  "use server";

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();

  if (!auth.user) redirect("/login");

  const flagId = String(formData.get("flag_id") || "").trim();
  const appeal = String(formData.get("appeal") || "").trim();

  if (appeal.length < 10 || appeal.length > 5000) {
    redirect("/appeal?error=missing");
  }

  if (flagId) {
    const { data: flag } = await supabase
      .from("account_flags")
      .select("id")
      .eq("id", flagId)
      .eq("user_id", auth.user.id)
      .eq("is_active", true)
      .maybeSingle();

    if (!flag) redirect("/appeal?error=invalid");
  } else {
    const { data: profile } = await supabase
      .from("profiles")
      .select("is_suspended")
      .eq("id", auth.user.id)
      .maybeSingle();

    if (profile?.is_suspended !== true) {
      redirect("/appeal?error=invalid");
    }
  }

  let existingQuery = supabase
    .from("account_review_requests")
    .select("id")
    .eq("user_id", auth.user.id)
    .eq("status", "pending");

  existingQuery = flagId
    ? existingQuery.eq("flag_id", flagId)
    : existingQuery.is("flag_id", null);

  const { data: existing } = await existingQuery.maybeSingle();

  if (existing) redirect("/appeal?error=pending");

  const { error } = await supabase
    .from("account_review_requests")
    .insert({
      user_id: auth.user.id,
      flag_id: flagId || null,
      appeal,
    });

  if (error) redirect("/appeal?error=failed");

  revalidatePath("/appeal");
  redirect("/appeal?sent=1");
}

export default async function AppealPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createClient();

  const { data: auth } = await supabase.auth.getUser();

  if (!auth.user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_suspended, suspension_reason, suspended_at")
    .eq("id", auth.user.id)
    .maybeSingle();

  const isSuspended = profile?.is_suspended === true;

  const { data: flags } = await supabase
    .from("account_flags")
    .select("id, reason, created_at")
    .eq("user_id", auth.user.id)
    .eq("is_active", true)
    .order("created_at", { ascending: false });

  const { data: appeals } = await supabase
    .from("account_review_requests")
    .select("id, flag_id, appeal, status, created_at")
    .eq("user_id", auth.user.id)
    .order("created_at", { ascending: false });

  const hasPendingSuspensionAppeal = appeals?.some(
    (item) => item.flag_id === null && item.status === "pending"
  ) ?? false;

  return (
    <main className="min-h-screen bg-[#080b18] px-5 py-10 text-white">
      <div className="mx-auto max-w-xl">
        <a href="/" className="text-sm text-violet-400">
          ← Back to Stumzy
        </a>

        <h1 className="mt-8 text-3xl font-bold">Account review</h1>

        <p className="mt-2 text-sm text-gray-400">
          Request a review from the Stumzy Trust & Safety team.
        </p>

        {params.sent && (
          <div className="mt-6 rounded-xl border border-green-500/30 bg-green-500/10 p-4 text-green-300">
            Your appeal has been submitted successfully.
          </div>
        )}

        {params.error && (
          <div className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-red-300">
            {params.error === "missing" && "Please enter between 10 and 5,000 characters."}
            {params.error === "invalid" && "This appeal could not be verified. Please refresh and try again."}
            {params.error === "pending" && "You already have a pending appeal for this request."}
            {params.error === "failed" && "Your appeal could not be submitted. Please try again."}
          </div>
        )}

        {isSuspended && (
          <section className="mt-8 rounded-2xl border border-red-500/30 bg-red-500/10 p-5">
            <p className="text-xs font-bold tracking-widest text-red-300">
              ACCOUNT SUSPENDED
            </p>

            <h2 className="mt-2 text-xl font-bold">
              Request a suspension review
            </h2>

            <p className="mt-2 text-sm text-gray-300">
              Explain why you believe your suspension should be reviewed.
            </p>

            {profile.suspension_reason && (
              <div className="mt-4 rounded-xl bg-black/20 p-3">
                <p className="text-xs text-gray-400">Suspension reason</p>
                <p className="mt-1 text-sm">{profile.suspension_reason}</p>
              </div>
            )}

            {profile.suspended_at && (
              <p className="mt-3 text-xs text-gray-400">
                Suspended: {new Date(profile.suspended_at).toLocaleString()}
              </p>
            )}

            <form action={submitAppeal} className="mt-5 space-y-4">
              <textarea
                name="appeal"
                required
                minLength={10}
                maxLength={5000}
                rows={5}
                placeholder="Explain why you believe your suspension should be reviewed..."
                className="w-full rounded-xl border border-white/10 bg-[#090e20] p-3 outline-none focus:border-violet-500"
              />

              <button
                disabled={hasPendingSuspensionAppeal}
                className="w-full rounded-xl bg-violet-600 p-3 font-semibold hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {hasPendingSuspensionAppeal
                  ? "Suspension appeal pending"
                  : "Submit suspension appeal"}
              </button>
            </form>
          </section>
        )}

        <section className="mt-8 space-y-4">
          <h2 className="text-lg font-semibold">Active account flags</h2>

          {!flags?.length && (
            <div className="rounded-xl border border-white/10 bg-[#111629] p-5 text-sm text-gray-400">
              Your account has no active flags.
            </div>
          )}

          {flags?.map((flag) => {
            const pending = appeals?.some(
              (item) =>
                item.flag_id === flag.id &&
                item.status === "pending"
            ) ?? false;

            return (
              <form
                action={submitAppeal}
                key={flag.id}
                className="space-y-4 rounded-2xl border border-white/10 bg-[#111629] p-5"
              >
                <input type="hidden" name="flag_id" value={flag.id} />

                <div>
                  <p className="text-xs text-gray-500">Reason for flag</p>
                  <p className="mt-1 font-medium">{flag.reason}</p>
                </div>

                <textarea
                  name="appeal"
                  required
                  minLength={10}
                  maxLength={5000}
                  rows={4}
                  placeholder="Explain why you believe this flag should be reviewed..."
                  className="w-full rounded-xl border border-white/10 bg-[#090e20] p-3 outline-none focus:border-violet-500"
                />

                <button
                  disabled={pending}
                  className="w-full rounded-xl bg-violet-600 p-3 font-semibold hover:bg-violet-500 disabled:opacity-50"
                >
                  {pending ? "Appeal pending" : "Request account review"}
                </button>
              </form>
            );
          })}
        </section>

        <section className="mt-10">
          <h2 className="mb-4 text-lg font-semibold">Your appeal history</h2>

          <div className="space-y-3">
            {appeals?.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-white/10 bg-[#111629] p-4"
              >
                <p className="text-sm text-gray-300">{item.appeal}</p>
                <p className="mt-3 text-xs capitalize text-violet-300">
                  Status: {item.status}
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  {new Date(item.created_at).toLocaleString()}
                </p>
              </div>
            ))}

            {!appeals?.length && (
              <p className="text-sm text-gray-500">
                No appeals submitted yet.
              </p>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
