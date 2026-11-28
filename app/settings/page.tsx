
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft, User, Shield, Lock, Bell, MessageCircle, Palette,
  HardDrive, Smartphone, CircleHelp, LogOut, ChevronRight,
  Check, Moon, Sun, Volume2, Globe, Monitor, Plus, Save,
  Camera, Trash2, AlertTriangle, RefreshCw
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const supabase = createClient();

const groups = [
  { title: "Account", icon: User, description: "Profile information and account management" },
  { title: "Privacy", icon: Shield, description: "Control your privacy preferences" },
  { title: "Security", icon: Lock, description: "Protect your STUMZY account" },
  { title: "Notifications & Sounds", icon: Bell, description: "Messages, calls and notification preferences" },
  { title: "Chats", icon: MessageCircle, description: "Chat display and media preferences" },
  { title: "Appearance", icon: Palette, description: "Dark mode and light mode" },
  { title: "Storage & Data", icon: HardDrive, description: "View and manage local STUMZY storage" },
  { title: "Linked Devices", icon: Smartphone, description: "Device session information" },
  { title: "Language", icon: Globe, description: "Choose your app language" },
  { title: "Help & About", icon: CircleHelp, description: "Support and information about STUMZY" },
];

const defaults: Record<string, boolean> = {
  darkMode: true,
  readReceipts: true,
  onlineStatus: true,
  lastSeen: true,
  profilePhoto: true,
  messagePreview: true,
  incomingSound: true,
  outgoingSound: false,
  groupSound: true,
  callSound: true,
  muteAll: false,
  showMedia: true,
  autoDownload: false,
  ghostMode: false,
};

type Profile = {
  full_name: string;
  username: string;
  bio: string;
  avatar_url: string;
};

export default function SettingsPage() {
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<Profile>({
    full_name: "",
    username: "",
    bio: "",
    avatar_url: "",
  });
  const [active, setActive] = useState("Account");
  const [preferences, setPreferences] = useState(defaults);
  const [accounts, setAccounts] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [suspended, setSuspended] = useState(false);
  const [suspensionReason, setSuspensionReason] = useState("");
  const [appealText, setAppealText] = useState("");
  const [appealStatus, setAppealStatus] = useState("");
  const [submittingAppeal, setSubmittingAppeal] = useState(false);
  const [storageUsed, setStorageUsed] = useState("Checking...");
  const [storageQuota, setStorageQuota] = useState("");

  // Two-step verification
  const [twoStepEnabled, setTwoStepEnabled] = useState(false);
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [currentPin, setCurrentPin] = useState("");
  const [pinBusy, setPinBusy] = useState(false);
  const [pinMessage, setPinMessage] = useState("");

  const darkMode = preferences.darkMode;

  useEffect(() => {
    const saved = localStorage.getItem("stumzy-settings");
    if (saved) {
      try {
        setPreferences({ ...defaults, ...JSON.parse(saved) });
      } catch {}
    }

    const storedAccounts = localStorage.getItem("stumzy-accounts");
    if (storedAccounts) {
      try {
        setAccounts(JSON.parse(storedAccounts));
      } catch {}
    }

    async function load() {
      const { data, error } = await supabase.auth.getUser();

      if (error || !data.user) {
        window.location.href = "/login";
        return;
      }

      setUser(data.user);

      // Load actual two-step verification status from Supabase.
      const { data: twoStepStatus, error: twoStepError } =
        await supabase.rpc("get_two_step_status");

      if (!twoStepError) {
        setTwoStepEnabled(!!twoStepStatus);
      }

      const { data: row } = await supabase
        .from("profiles")
        .select("full_name,username,bio,avatar_url,is_suspended,suspension_reason")
        .eq("id", data.user.id)
        .maybeSingle();

      setProfile({
        full_name: row?.full_name || data.user.user_metadata?.full_name || "",
        username: row?.username || "",
        bio: row?.bio || "",
        avatar_url: row?.avatar_url || "",
      });

      if (row?.is_suspended) {
        setSuspended(true);
        setSuspensionReason(row.suspension_reason || "Your account has been suspended.");
        setActive("Account");

        const { data: existing } = await supabase
          .from("account_review_requests")
          .select("status,created_at")
          .eq("user_id", data.user.id)
          .eq("status", "pending")
          .limit(1);

        if (existing?.length) {
          setAppealStatus("Your account review request is already pending.");
        }
      }

      if (data.user.email) {
        setAccounts(current => {
          const next = [...new Set([...current, data.user.email!])];
          localStorage.setItem("stumzy-accounts", JSON.stringify(next));
          return next;
        });
      }
    }

    void load();
    void refreshStorage();
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
    document.documentElement.style.colorScheme = darkMode ? "dark" : "light";
  }, [darkMode]);

  async function refreshStorage() {
    try {
      if (!navigator.storage?.estimate) {
        setStorageUsed("Storage estimate unavailable in this browser");
        return;
      }

      const estimate = await navigator.storage.estimate();
      const used = estimate.usage || 0;
      const quota = estimate.quota || 0;

      setStorageUsed(formatBytes(used));
      setStorageQuota(quota ? formatBytes(quota) : "");
    } catch {
      setStorageUsed("Unable to read storage usage");
    }
  }

  function formatBytes(bytes: number) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  function toggle(key: string) {
    setPreferences(current => {
      const next = { ...current, [key]: !current[key] };
      localStorage.setItem("stumzy-settings", JSON.stringify(next));
      return next;
    });
  }

  // Create a PIN for the first time or change an existing PIN.
  async function saveTwoStepPin() {
    setPinMessage("");

    if (!/^\d{6}$/.test(pin)) {
      setPinMessage("Your PIN must contain exactly six digits.");
      return;
    }

    if (pin !== confirmPin) {
      setPinMessage("Your PINs do not match.");
      return;
    }

    if (twoStepEnabled && !/^\d{6}$/.test(currentPin)) {
      setPinMessage("Enter your current six-digit PIN first.");
      return;
    }

    setPinBusy(true);

    const { data, error } = await supabase.rpc("set_two_step_pin", {
      p_pin: pin,
      p_current_pin: twoStepEnabled ? currentPin : null,
    });

    setPinBusy(false);

    if (error) {
      setPinMessage(error.message);
      return;
    }

    if (!data) {
      setPinMessage("Incorrect current PIN or too many attempts. Try again later.");
      return;
    }

    setTwoStepEnabled(true);
    setPin("");
    setConfirmPin("");
    setCurrentPin("");
    setPinMessage("Two-step verification is now enabled.");
  }

  // Disable two-step verification after checking the current PIN.
  async function disableTwoStep() {
    setPinMessage("");

    if (!/^\d{6}$/.test(currentPin)) {
      setPinMessage("Enter your current six-digit PIN.");
      return;
    }

    const confirmed = window.confirm(
      "Are you sure you want to disable two-step verification?"
    );

    if (!confirmed) return;

    setPinBusy(true);

    const { data, error } = await supabase.rpc("disable_two_step", {
      p_pin: currentPin,
    });

    setPinBusy(false);

    if (error) {
      setPinMessage(error.message);
      return;
    }

    if (!data) {
      setPinMessage("Incorrect PIN or too many attempts. Try again later.");
      return;
    }

    setTwoStepEnabled(false);
    setCurrentPin("");
    setPin("");
    setConfirmPin("");
    setPinMessage("Two-step verification has been disabled.");
  }

  async function saveProfile() {
    if (!user) return;

    setSaving(true);
    setNotice("");

    const { error } = await supabase.from("profiles").update({
      full_name: profile.full_name.trim(),
      username: profile.username.trim().replace(/^@/, ""),
      bio: profile.bio.trim(),
      updated_at: new Date().toISOString(),
    }).eq("id", user.id);

    setSaving(false);
    setNotice(error ? error.message : "Profile updated successfully.");
  }

  async function uploadAvatar(file?: File) {
    if (!file || !user) return;

    if (!file.type.startsWith("image/")) {
      setNotice("Please select an image file.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setNotice("Your profile picture must be smaller than 5 MB.");
      return;
    }

    setUploading(true);
    setNotice("");

    const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${user.id}/avatar-${Date.now()}.${extension}`;

    const { error: uploadError } = await supabase.storage
      .from("avatars")
      .upload(path, file, { upsert: true, contentType: file.type });

    if (uploadError) {
      setNotice(`Photo upload failed: ${uploadError.message}`);
      setUploading(false);
      return;
    }

    const { data } = supabase.storage.from("avatars").getPublicUrl(path);
    const avatarUrl = data.publicUrl;

    const { error: updateError } = await supabase
      .from("profiles")
      .update({ avatar_url: avatarUrl, updated_at: new Date().toISOString() })
      .eq("id", user.id);

    if (updateError) {
      setNotice(`Photo uploaded, but profile update failed: ${updateError.message}`);
    } else {
      setProfile(current => ({ ...current, avatar_url: avatarUrl }));
      setNotice("Profile picture updated successfully.");
    }

    setUploading(false);
  }

  async function removeAvatar() {
    if (!user) return;

    setSaving(true);
    const { error } = await supabase.from("profiles")
      .update({ avatar_url: null, updated_at: new Date().toISOString() })
      .eq("id", user.id);

    setSaving(false);

    if (error) {
      setNotice(error.message);
    } else {
      setProfile(current => ({ ...current, avatar_url: "" }));
      setNotice("Profile picture removed.");
    }
  }

  async function submitAppeal() {
    if (!user || !appealText.trim()) {
      setAppealStatus("Please explain why you are requesting an account review.");
      return;
    }

    setSubmittingAppeal(true);
    setAppealStatus("");

    const { data: existing } = await supabase
      .from("account_review_requests")
      .select("id")
      .eq("user_id", user.id)
      .eq("status", "pending")
      .limit(1);

    if (existing?.length) {
      setAppealStatus("You already have a pending review request.");
      setSubmittingAppeal(false);
      return;
    }

    const { error } = await supabase
      .from("account_review_requests")
      .insert({
        user_id: user.id,
        flag_id: null,
        appeal: appealText.trim(),
        status: "pending",
      });

    setSubmittingAppeal(false);

    if (error) {
      setAppealStatus(`Could not submit your request: ${error.message}`);
    } else {
      setAppealText("");
      setAppealStatus("Your review request has been submitted. You can use STUMZY again if HQ approves it.");
    }
  }

  async function switchAccount() {
    await supabase.auth.signOut();
    window.location.href = "/login";
  }

  async function signOut() {
    await supabase.auth.signOut();
    window.location.href = "/login";
  }

  async function clearLocalStorage() {
    const confirmed = window.confirm(
      "Clear locally stored STUMZY preferences and browser cache? This will sign you out of this browser. It will not delete your account or messages."
    );

    if (!confirmed) return;

    localStorage.removeItem("stumzy-settings");
    localStorage.removeItem("stumzy-accounts");

    try {
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(key => caches.delete(key)));
      }
    } catch {}

    await signOut();
  }

  const panel = darkMode ? "bg-[#101729] border-white/[.07] text-white" : "bg-white border-slate-200 text-slate-900";
  const page = darkMode ? "bg-[#090d19] text-white" : "bg-slate-100 text-slate-900";
  const muted = darkMode ? "text-slate-400" : "text-slate-500";
  const inputClass = darkMode
    ? "border-white/[.09] bg-[#0b1221] text-white"
    : "border-slate-200 bg-slate-50 text-slate-900";

  function settingToggle(label: string, key: string, description?: string) {
    return (
      <div key={key} className={`flex items-center justify-between gap-4 border-b py-4 last:border-0 ${darkMode ? "border-white/[.06]" : "border-slate-100"}`}>
        <div>
          <p className="text-sm font-semibold">{label}</p>
          {description && <p className={`mt-1 text-xs ${muted}`}>{description}</p>}
        </div>
        <button
          type="button"
          onClick={() => toggle(key)}
          aria-label={`Toggle ${label}`}
          aria-pressed={!!preferences[key]}
          className={`relative h-6 w-11 shrink-0 rounded-full transition ${preferences[key] ? "bg-violet-600" : "bg-slate-500"}`}
        >
          <span className={`absolute top-1 h-4 w-4 rounded-full bg-white transition ${preferences[key] ? "left-6" : "left-1"}`} />
        </button>
      </div>
    );
  }

  function field(label: string, value: string, update: (v: string) => void, placeholder: string, multiline = false) {
    return (
      <label className="block">
        <span className={`mb-2 block text-xs font-semibold ${muted}`}>{label}</span>
        {multiline ? (
          <textarea value={value} onChange={e => update(e.target.value)} placeholder={placeholder} rows={3}
            className={`w-full rounded-xl border p-3 text-sm outline-none focus:border-violet-500 ${inputClass}`} />
        ) : (
          <input value={value} onChange={e => update(e.target.value)} placeholder={placeholder}
            className={`h-12 w-full rounded-xl border px-3 text-sm outline-none focus:border-violet-500 ${inputClass}`} />
        )}
      </label>
    );
  }

  function pinInput(
    label: string,
    value: string,
    update: (value: string) => void,
    placeholder: string
  ) {
    return (
      <label className={`mt-4 block text-xs font-semibold ${muted}`}>
        {label}
        <input
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          autoComplete="off"
          value={value}
          onChange={e => update(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder={placeholder}
          className={`mt-2 h-12 w-full rounded-xl border px-3 text-sm tracking-[.5em] outline-none focus:border-violet-500 ${inputClass}`}
        />
      </label>
    );
  }

  if (suspended) {
    return (
      <main className={`flex min-h-screen items-center justify-center p-5 ${page}`}>
        <div className={`w-full max-w-xl rounded-2xl border p-6 md:p-9 ${panel}`}>
          <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-500/10 text-red-400">
            <AlertTriangle size={28} />
          </div>
          <p className="text-xs font-bold tracking-[.2em] text-red-400">STUMZY ACCOUNT REVIEW</p>
          <h1 className="mt-3 text-2xl font-extrabold">Your account is suspended</h1>
          <p className={`mt-3 text-sm leading-6 ${muted}`}>
            Your account's access to STUMZY features is currently restricted. You can submit a review request below.
          </p>

          <div className="mt-6 rounded-xl border border-red-500/20 bg-red-500/[.06] p-4">
            <p className="text-xs font-bold text-red-400">SUSPENSION REASON</p>
            <p className="mt-2 text-sm">{suspensionReason}</p>
          </div>

          <div className="mt-7">
            <label className="mb-2 block text-sm font-semibold">Request an account review</label>
            <textarea
              value={appealText}
              onChange={e => setAppealText(e.target.value)}
              rows={5}
              placeholder="Explain why you believe your account should be reviewed..."
              className={`w-full rounded-xl border p-3 text-sm outline-none focus:border-violet-500 ${inputClass}`}
            />
            <button
              onClick={() => void submitAppeal()}
              disabled={submittingAppeal || !appealText.trim()}
              className="mt-3 w-full rounded-xl bg-violet-600 px-5 py-3 text-sm font-bold text-white disabled:opacity-50"
            >
              {submittingAppeal ? "Submitting..." : "Submit review request"}
            </button>
            {appealStatus && (
              <p className={`mt-4 rounded-xl border p-3 text-xs ${darkMode ? "border-white/10 bg-white/[.04]" : "border-slate-200 bg-slate-50"}`}>
                {appealStatus}
              </p>
            )}
          </div>

          <button onClick={() => void signOut()} className="mt-7 flex items-center gap-2 text-sm font-semibold text-red-400">
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className={`min-h-screen ${page}`}>
      <header className={`sticky top-0 z-20 flex h-16 items-center gap-4 border-b px-5 backdrop-blur ${darkMode ? "border-white/[.07] bg-[#090d19]/95" : "border-slate-200 bg-white/95"}`}>
        <Link href="/" className={`rounded-xl p-2 ${muted} hover:bg-black/5`}>
          <ArrowLeft size={20} />
        </Link>
        <div>
          <p className="text-[9px] font-bold tracking-[.25em] text-violet-500">STUMZY MESSENGER</p>
          <h1 className="text-lg font-bold">Settings</h1>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-6 p-4 md:grid-cols-[270px_1fr] md:p-8">
        <aside className={`h-fit rounded-2xl border p-3 ${panel}`}>
          <div className={`mb-3 rounded-xl p-4 ${darkMode ? "bg-violet-500/[.09]" : "bg-violet-50"}`}>
            <div className="mb-3 flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 text-lg font-bold text-white">
              {profile.avatar_url ? (
                <img src={profile.avatar_url} alt="Profile" className="h-full w-full object-cover" />
              ) : (
                (profile.full_name || user?.email || "S").charAt(0).toUpperCase()
              )}
            </div>
            <p className="truncate text-sm font-bold">{profile.full_name || "Your STUMZY account"}</p>
            <p className={`mt-1 truncate text-xs ${muted}`}>{user?.email || "Loading account..."}</p>
          </div>

          {groups.map(item => {
            const Icon = item.icon;
            return (
              <button key={item.title} onClick={() => { setActive(item.title); setNotice(""); setPinMessage(""); }}
                className={`mb-1 flex w-full items-center gap-3 rounded-xl p-3 text-left text-xs font-semibold transition ${active === item.title ? "bg-violet-600 text-white" : `${muted} hover:bg-black/5`}`}>
                <Icon size={17} />
                {item.title}
                <ChevronRight size={14} className="ml-auto" />
              </button>
            );
          })}
        </aside>

        <section className={`min-w-0 rounded-2xl border p-5 md:p-8 ${panel}`}>
          <div className="mb-7">
            <p className="text-[10px] font-bold tracking-[.2em] text-violet-500">PERSONALISE YOUR EXPERIENCE</p>
            <h2 className="mt-2 text-2xl font-extrabold">{active}</h2>
            <p className={`mt-2 text-xs ${muted}`}>{groups.find(g => g.title === active)?.description}</p>
          </div>

          {notice && <div className="mb-5 rounded-xl border border-violet-400/20 bg-violet-500/10 p-3 text-xs text-violet-500">{notice}</div>}

          {active === "Account" && (
            <div className="space-y-5">
              <div className={`rounded-xl border p-4 ${darkMode ? "border-white/[.07]" : "border-slate-200"}`}>
                <h3 className="mb-3 text-sm font-bold">Profile picture</h3>
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-violet-600 text-2xl font-bold text-white">
                    {profile.avatar_url ? (
                      <img src={profile.avatar_url} alt="Your profile picture" className="h-full w-full object-cover" />
                    ) : (
                      (profile.full_name || user?.email || "S").charAt(0).toUpperCase()
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-violet-600 px-4 py-3 text-xs font-bold text-white">
                      <Camera size={16} />
                      {uploading ? "Uploading..." : "Upload photo"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploading}
                        onChange={e => {
                          const file = e.target.files?.[0];
                          void uploadAvatar(file);
                          e.currentTarget.value = "";
                        }}
                      />
                    </label>
                    {profile.avatar_url && (
                      <button onClick={() => void removeAvatar()} className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${darkMode ? "border-white/10" : "border-slate-200"}`}>
                        <Trash2 size={15} /> Remove
                      </button>
                    )}
                  </div>
                </div>
                <p className={`mt-3 text-xs ${muted}`}>JPG, PNG, GIF or WebP. Maximum file size: 5 MB.</p>
              </div>

              {field("Full name", profile.full_name, v => setProfile(p => ({ ...p, full_name: v })), "Your name")}
              {field("Username", profile.username, v => setProfile(p => ({ ...p, username: v })), "Your username")}
              {field("About", profile.bio, v => setProfile(p => ({ ...p, bio: v })), "Tell people about yourself", true)}
              <button onClick={() => void saveProfile()} disabled={saving}
                className="flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-xs font-bold text-white disabled:opacity-50">
                <Save size={15} /> {saving ? "Saving..." : "Save profile"}
              </button>

              <div className={`my-7 border-t ${darkMode ? "border-white/[.07]" : "border-slate-200"}`} />
              <h3 className="font-bold">Switch accounts</h3>
              <p className={`text-xs ${muted}`}>Sign into another STUMZY account on this device.</p>
              {accounts.map(email => (
                <div key={email} className={`flex items-center gap-3 rounded-xl border p-3 ${darkMode ? "border-white/[.07]" : "border-slate-200"}`}>
                  <User size={18} className="text-violet-500" />
                  <span className="min-w-0 flex-1 truncate text-xs">{email}</span>
                  {email === user?.email && <span className="text-[10px] text-emerald-500">Current</span>}
                  {email !== user?.email && <button onClick={() => void switchAccount()} className="text-xs text-violet-500">Sign in</button>}
                </div>
              ))}
              <button onClick={() => void switchAccount()} className="flex items-center gap-2 rounded-xl border border-violet-400/20 px-4 py-3 text-xs font-semibold text-violet-500">
                <Plus size={16} /> Add account
              </button>
            </div>
          )}

          {active === "Privacy" && <div>
            {settingToggle("Read receipts", "readReceipts", "Saved on this device; message-level enforcement still needs connecting.")}
            {settingToggle("Show online status", "onlineStatus")}
            {settingToggle("Show last seen", "lastSeen")}
            {settingToggle("Show profile photo", "profilePhoto")}
            {settingToggle("Ghost Mode", "ghostMode", "Preference saved on this device; visibility enforcement is not yet connected.")}
          </div>}

          {active === "Security" && (
            <div className="space-y-5">
              <div className={`rounded-xl border p-5 ${darkMode ? "border-white/[.07]" : "border-slate-200"}`}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold">Two-step verification</p>
                    <p className={`mt-1 text-xs ${muted}`}>
                      Protect your account with a six-digit PIN.
                    </p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-[10px] font-bold ${twoStepEnabled ? "bg-emerald-500/10 text-emerald-500" : "bg-slate-500/10 text-slate-500"}`}>
                    {twoStepEnabled ? "ENABLED" : "DISABLED"}
                  </span>
                </div>

                {twoStepEnabled ? (
                  <>
                    <p className="mt-5 text-xs text-emerald-500">
                      Your account is protected by a six-digit PIN.
                    </p>

                    {pinInput(
                      "Current six-digit PIN",
                      currentPin,
                      setCurrentPin,
                      "Enter current PIN"
                    )}

                    {pinInput(
                      "New six-digit PIN",
                      pin,
                      setPin,
                      "Create new PIN"
                    )}

                    {pinInput(
                      "Confirm new PIN",
                      confirmPin,
                      setConfirmPin,
                      "Confirm new PIN"
                    )}

                    <div className="mt-5 flex flex-wrap gap-3">
                      <button
                        onClick={() => void saveTwoStepPin()}
                        disabled={pinBusy || !currentPin || !pin || !confirmPin}
                        className="rounded-xl bg-violet-600 px-5 py-3 text-xs font-bold text-white disabled:opacity-50"
                      >
                        {pinBusy ? "Please wait..." : "Change PIN"}
                      </button>

                      <button
                        onClick={() => void disableTwoStep()}
                        disabled={pinBusy || !currentPin}
                        className="rounded-xl border border-red-500/30 px-5 py-3 text-xs font-bold text-red-500 disabled:opacity-50"
                      >
                        Disable verification
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    {pinInput(
                      "Create six-digit PIN",
                      pin,
                      setPin,
                      "Create your PIN"
                    )}

                    {pinInput(
                      "Confirm six-digit PIN",
                      confirmPin,
                      setConfirmPin,
                      "Confirm your PIN"
                    )}

                    <button
                      onClick={() => void saveTwoStepPin()}
                      disabled={pinBusy || !pin || !confirmPin}
                      className="mt-5 rounded-xl bg-violet-600 px-5 py-3 text-xs font-bold text-white disabled:opacity-50"
                    >
                      {pinBusy ? "Setting up..." : "Enable two-step verification"}
                    </button>
                  </>
                )}

                {pinMessage && (
                  <p className="mt-4 rounded-xl border border-violet-500/20 bg-violet-500/10 p-3 text-xs text-violet-500">
                    {pinMessage}
                  </p>
                )}
              </div>

              <div className={`rounded-xl border p-4 ${darkMode ? "border-white/[.07]" : "border-slate-200"}`}>
                <p className="text-sm font-semibold">Account security</p>
                <p className={`mt-2 text-xs leading-5 ${muted}`}>
                  Your PIN is stored as a secure hash. Never share your PIN with anyone.
                </p>
              </div>
            </div>
          )}

          {active === "Notifications & Sounds" && <div>
            {settingToggle("Mute all notifications", "muteAll")}
            {settingToggle("Incoming message sounds", "incomingSound")}
            {settingToggle("Outgoing sent-message sounds", "outgoingSound")}
            {settingToggle("Group notification sounds", "groupSound")}
            {settingToggle("Call sounds", "callSound")}
            {settingToggle("Message previews", "messagePreview")}
            <div className={`mt-5 rounded-xl border p-4 ${darkMode ? "border-white/[.07]" : "border-slate-200"}`}>
              <Volume2 className="mb-2 text-violet-500" />
              <p className="text-sm font-semibold">Notification sound controls</p>
              <p className={`mt-2 text-xs ${muted}`}>Your sound preferences are saved. Actual playback, tone selection, preview and volume controls require the notification system integration.</p>
            </div>
          </div>}

          {active === "Chats" && <div>
            {settingToggle("Show media in gallery", "showMedia")}
            <div className={`mt-5 rounded-xl border p-4 ${darkMode ? "border-white/[.07]" : "border-slate-200"}`}>
              <p className="text-sm font-semibold">Chat preferences</p>
              <p className={`mt-2 text-xs ${muted}`}>Your media display preference is saved. Wallpaper, custom themes and Message Vault need their chat features connected.</p>
            </div>
          </div>}

          {active === "Appearance" && <div>
            {settingToggle("Dark mode", "darkMode", "Changes this Settings page immediately and remembers your choice.")}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button onClick={() => {
                const next = { ...preferences, darkMode: true };
                setPreferences(next);
                localStorage.setItem("stumzy-settings", JSON.stringify(next));
              }} className={`rounded-xl border p-5 text-left ${darkMode ? "border-violet-500 bg-[#090d19] text-white" : "border-slate-200 bg-slate-100 text-slate-900"}`}>
                <Moon className="mb-3 text-violet-500" /><p className="text-sm font-bold">Dark</p>
                {darkMode && <Check size={16} className="mt-2 text-violet-500" />}
              </button>
              <button onClick={() => {
                const next = { ...preferences, darkMode: false };
                setPreferences(next);
                localStorage.setItem("stumzy-settings", JSON.stringify(next));
              }} className={`rounded-xl border p-5 text-left ${!darkMode ? "border-violet-500 bg-white text-slate-900" : "border-white/10 bg-slate-200 text-slate-900"}`}>
                <Sun className="mb-3" /><p className="text-sm font-bold">Light</p>
                {!darkMode && <Check size={16} className="mt-2 text-violet-500" />}
              </button>
            </div>
          </div>}

          {active === "Storage & Data" && <div className="space-y-5">
            <div className={`rounded-xl border p-5 ${darkMode ? "border-white/[.07]" : "border-slate-200"}`}>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold">Browser storage used</p>
                  <p className={`mt-1 text-xs ${muted}`}>Storage used by this browser for website data.</p>
                </div>
                <HardDrive className="text-violet-500" />
              </div>
              <p className="mt-5 text-3xl font-extrabold">{storageUsed}</p>
              {storageQuota && <p className={`mt-1 text-xs ${muted}`}>Estimated browser storage limit: {storageQuota}</p>}
              <button onClick={() => void refreshStorage()} className="mt-4 flex items-center gap-2 rounded-xl border border-violet-500/30 px-4 py-2 text-xs font-semibold text-violet-500">
                <RefreshCw size={14} /> Refresh usage
              </button>
            </div>

            <div className={`rounded-xl border p-5 ${darkMode ? "border-white/[.07]" : "border-slate-200"}`}>
              <p className="text-sm font-bold">Clear local STUMZY data</p>
              <p className={`mt-2 text-xs leading-5 ${muted}`}>
                Clears locally saved STUMZY preferences and browser caches, then signs you out on this browser. Your account, contacts and server-stored messages are not deleted.
              </p>
              <button onClick={() => void clearLocalStorage()} className="mt-4 flex items-center gap-2 rounded-xl bg-red-500/10 px-4 py-3 text-xs font-bold text-red-500">
                <Trash2 size={15} /> Clear local data
              </button>
            </div>

            <p className={`text-xs leading-5 ${muted}`}>
              This is browser storage, not a complete count of media stored on STUMZY's servers. Server media storage management will be connected when the media library is implemented.
            </p>
          </div>}

          {active === "Linked Devices" && <div className={`rounded-xl border p-5 ${darkMode ? "border-white/[.07]" : "border-slate-200"}`}>
            <Monitor className="mb-3 text-violet-500" />
            <p className="text-sm font-semibold">This device</p>
            <p className={`mt-2 text-xs ${muted}`}>You are currently signed in on this browser. A full list of active sessions and remote device sign-out requires a linked-device session system.</p>
          </div>}

          {active === "Language" && <div>
            <p className="mb-3 text-sm font-semibold">App language</p>
            <div className={`rounded-xl border border-violet-500/30 p-4 text-sm ${darkMode ? "" : "bg-slate-50"}`}>English <Check size={16} className="float-right text-violet-500" /></div>
          </div>}

          {active === "Help & About" && <div className="space-y-4">
            <div className={`rounded-xl border p-4 ${darkMode ? "border-white/[.07]" : "border-slate-200"}`}>
              <p className="text-sm font-semibold">STUMZY MESSENGER</p>
              <p className={`mt-2 text-xs ${muted}`}>Your world, connected.</p>
              <p className={`mt-3 text-xs ${muted}`}>Version 1.0</p>
            </div>
            <Link href="/report" className={`flex items-center justify-between rounded-xl border p-4 text-xs font-semibold ${darkMode ? "border-white/[.07]" : "border-slate-200"}`}>Report an account <ChevronRight size={16} /></Link>
            <Link href="/appeal" className={`flex items-center justify-between rounded-xl border p-4 text-xs font-semibold ${darkMode ? "border-white/[.07]" : "border-slate-200"}`}>Account review <ChevronRight size={16} /></Link>
          </div>}

          <div className={`mt-10 border-t pt-5 ${darkMode ? "border-white/[.07]" : "border-slate-200"}`}>
            <button onClick={() => void signOut()} className="flex items-center gap-2 text-xs font-semibold text-red-500 hover:text-red-400">
              <LogOut size={16} /> Sign out of STUMZY
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
