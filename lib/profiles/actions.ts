
"use server";

import { createClient } from "@/lib/supabase/server";

export type StumzyProfile = {
  id: string;
  full_name: string;
  username: string | null;
  avatar_url: string | null;
  bio: string | null;
  created_at: string;
  updated_at: string;
};

export type ProfileResult = {
  success: boolean;
  profile?: StumzyProfile;
  error?: string;
};

export async function getMyProfile(): Promise<ProfileResult> {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      success: false,
      error: "You must be signed in to view your profile.",
    };
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (error) {
  console.error("Profile loading error:", error);

  return {
    success: false,
    error: error.message,
  };
}

  return {
    success: true,
    profile: data as StumzyProfile,
  };
}

export async function updateMyProfile(input: {
  full_name: string;
  username: string;
  bio: string;
}): Promise<ProfileResult> {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      success: false,
      error: "You must be signed in to update your profile.",
    };
  }

  const fullName = input.full_name.trim();
  const username = input.username.trim().toLowerCase();
  const bio = input.bio.trim();

  if (fullName.length < 2 || fullName.length > 80) {
    return {
      success: false,
      error: "Your name must contain between 2 and 80 characters.",
    };
  }

  if (!/^[a-z0-9_]{3,24}$/.test(username)) {
    return {
      success: false,
      error: "Your username must be 3–24 characters using letters, numbers or underscores.",
    };
  }

  if (bio.length > 500) {
    return {
      success: false,
      error: "Your bio cannot exceed 500 characters.",
    };
  }

  const { data, error } = await supabase
    .from("profiles")
    .update({
      full_name: fullName,
      username,
      bio,
      updated_at: new Date().toISOString(),
    })
    .eq("id", user.id)
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      return {
        success: false,
        error: "That username is already taken. Please choose another.",
      };
    }

    return {
      success: false,
      error: "Your profile could not be updated. Please try again.",
    };
  }

  return {
    success: true,
    profile: data as StumzyProfile,
  };
}
