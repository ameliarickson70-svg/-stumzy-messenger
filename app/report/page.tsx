
export const instant = false;

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

async function submitReport(formData: FormData) {
  "use server";

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();

  if (!auth.user) redirect("/login");

  const username = String(formData.get("username") || "")
    .trim()
    .replace(/^@/, "");

  const reason = String(formData.get("reason") || "").trim();
  const details = String(formData.get("details") || "").trim();

  if (!username || !reason) {
    redirect("/report?error=missing");
  }

  const { data: reportedUser } = await supabase
    .from("profiles")
    .select("id")
    .ilike("username", username)
    .maybeSingle();

  if (!reportedUser || reportedUser.id === auth.user.id) {
    redirect("/report?error=invalid");
  }

  const { error } = await supabase.from("user_reports").insert({
    reporter_id: auth.user.id,
    reported_user_id: reportedUser.id,
    reason,
    details: details || null,
  });

  if (error) redirect("/report?error=failed");

  revalidatePath("/report");
  redirect("/report?sent=1");
}

export default async function ReportPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();

  if (!auth.user) redirect("/login");

  return (
    <main className="min-h-screen bg-[#080b18] px-5 py-10 text-white">
      <div className="mx-auto max-w-xl">
        <a href="/" className="text-sm text-violet-400">← Back to Stumzy</a>

        <h1 className="mt-8 text-3xl font-bold">Report an account</h1>
        <p className="mt-2 text-sm text-gray-400">
          Help keep Stumzy safe. Reports are sent to the moderation team.
        </p>

        {params.sent && (
          <div className="mt-6 rounded-xl border border-green-500/30 bg-green-500/10 p-4 text-green-300">
            Your report has been submitted successfully.
          </div>
        )}

        {params.error && (
          <div className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-red-300">
            {params.error === "missing" && "Enter a username and select a reason."}
            {params.error === "invalid" && "That username was not found, or you cannot report yourself."}
            {params.error === "failed" && "Report submission failed. Please try again."}
          </div>
        )}

        <form action={submitReport} className="mt-8 space-y-5 rounded-2xl border border-white/10 bg-[#111629] p-6">
          <div>
            <label className="mb-2 block text-sm text-gray-300">Username</label>
            <input
              name="username"
              required
              placeholder="@username"
              className="w-full rounded-xl border border-white/10 bg-[#090e20] p-3 outline-none focus:border-violet-500"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm text-gray-300">Reason</label>
            <select
              name="reason"
              required
              defaultValue=""
              className="w-full rounded-xl border border-white/10 bg-[#090e20] p-3 outline-none"
            >
              <option value="" disabled>Select a reason</option>
              <option value="Harassment or bullying">Harassment or bullying</option>
              <option value="Impersonation">Impersonation</option>
              <option value="Spam or scams">Spam or scams</option>
              <option value="Threats or violence">Threats or violence</option>
              <option value="Inappropriate content">Inappropriate content</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div>
            <label className="mb-2 block text-sm text-gray-300">Additional details</label>
            <textarea
              name="details"
              rows={4}
              placeholder="Tell us what happened..."
              className="w-full rounded-xl border border-white/10 bg-[#090e20] p-3 outline-none focus:border-violet-500"
            />
          </div>

          <button className="w-full rounded-xl bg-violet-600 p-3 font-semibold hover:bg-violet-500">
            Submit report
          </button>
        </form>
      </div>
    </main>
  );
}
