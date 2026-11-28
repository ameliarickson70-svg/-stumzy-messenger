
import Link from "next/link";

export default function SuspendedPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#080b14] px-6 text-white">
      <div className="w-full max-w-md rounded-3xl border border-red-500/20 bg-[#111827] p-8 text-center shadow-2xl">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-red-500/10 text-3xl">
          !
        </div>

        <p className="mb-3 text-xs font-bold tracking-[0.3em] text-red-400">
          STUMZY MESSENGER
        </p>

        <h1 className="mb-4 text-3xl font-bold">
          Account Suspended
        </h1>

        <p className="mb-8 leading-7 text-gray-400">
          Your account has been suspended by the Stumzy Trust & Safety team.
          You currently cannot access messaging and other account features.
          If you believe this decision was made in error, you can submit an appeal.
        </p>

        <Link
          href="/appeal"
          className="block w-full rounded-xl bg-red-500 px-6 py-4 font-semibold text-white transition hover:bg-red-600"
        >
          Request an Appeal
        </Link>

        <p className="mt-6 text-sm text-gray-500">
          STUMZY · Trust & Safety
        </p>
      </div>
    </main>
  );
}
