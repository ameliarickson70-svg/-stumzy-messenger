
import { NextRequest, NextResponse } from "next/server";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export async function POST(request: NextRequest) {
  try {
    // Verify signed-in Supabase user.
    const authorization = request.headers.get("authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "Please sign in to use STUMZY AI." },
        { status: 401 }
      );
    }

    const token = authorization.slice(7);

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
      return NextResponse.json(
        { error: "Supabase environment variables are missing. Check your .env.local file." },
        { status: 500 }
      );
    }

    const authResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });

    if (!authResponse.ok) {
      return NextResponse.json(
        { error: "Your session is invalid or expired. Please sign in again." },
        { status: 401 }
      );
    }

    const body = await request.json();

    // -----------------------------------------
    // STUMZY AI IMAGE GENERATION - CLOUDFLARE
    // -----------------------------------------
    if (body.action === "image") {
      const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
      const cloudflareToken = process.env.CLOUDFLARE_API_TOKEN;

      if (!accountId || !cloudflareToken) {
        return NextResponse.json(
          { error: "Cloudflare credentials are missing. Check CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in .env.local." },
          { status: 500 }
        );
      }

      const prompt =
        typeof body.prompt === "string"
          ? body.prompt.trim()
          : typeof body.imagePrompt === "string"
            ? body.imagePrompt.trim()
            : "";

      if (!prompt) {
        return NextResponse.json(
          { error: "Please describe the image you want to create." },
          { status: 400 }
        );
      }

      if (prompt.length > 1800) {
        return NextResponse.json(
          { error: "Your image prompt is too long. Please keep it under 1,800 characters." },
          { status: 400 }
        );
      }

      const style =
        typeof body.style === "string" ? body.style : "";

      const styleDescriptions: Record<string, string> = {
        realistic: "Photorealistic, highly detailed, professional photography.",
        photography: "Professional photography, realistic lighting and detail.",
        anime: "Beautiful anime illustration, expressive details, polished anime art.",
        cartoon: "Colorful cartoon illustration, clean shapes and playful design.",
        "3d": "High-quality 3D render, realistic materials, cinematic lighting.",
        painting: "Detailed traditional painting, artistic brushwork and rich colors.",
        digital: "Professional digital artwork, refined details and composition.",
        cinematic: "Cinematic composition, dramatic lighting, rich visual atmosphere.",
        watercolor: "Elegant watercolor painting, soft colors and natural brush textures.",
      };

      const enhancedPrompt = styleDescriptions[style]
        ? `${prompt}. ${styleDescriptions[style]}`
        : prompt;

      const cloudflareResponse = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${cloudflareToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            prompt: enhancedPrompt,
            steps: 4,
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(120000),
        }
      );

      const cloudflareResult = await cloudflareResponse.json();

      if (!cloudflareResponse.ok || !cloudflareResult.success) {
        console.error("Cloudflare AI error:", cloudflareResult);

        const cloudflareMessage =
          cloudflareResult.errors?.[0]?.message ||
          cloudflareResult.error ||
          "Cloudflare could not generate your image. Please try again.";

        return NextResponse.json(
          { error: cloudflareMessage },
          { status: cloudflareResponse.status || 502 }
        );
      }

      const base64Image = cloudflareResult.result?.image;

      if (typeof base64Image !== "string" || !base64Image) {
        console.error("Unexpected Cloudflare AI response:", cloudflareResult);

        return NextResponse.json(
          { error: "Cloudflare finished but did not return an image. Please try again." },
          { status: 502 }
        );
      }

      const imageUrl = `data:image/jpeg;base64,${base64Image}`;

      return NextResponse.json({
        imageUrl,
        image: imageUrl,
        text: "Your image has been generated successfully!",
      });
    }

    // -----------------------------------------
    // STUMZY AI CHAT - GROQ
    // -----------------------------------------
    if (body.action !== "chat") {
      return NextResponse.json(
        { error: "Invalid STUMZY AI action." },
        { status: 400 }
      );
    }

    const messages = body.messages as ChatMessage[];

    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json(
        { error: "Please provide a message." },
        { status: 400 }
      );
    }

    const validMessages = messages.every(
      message =>
        message &&
        ["user", "assistant"].includes(message.role) &&
        typeof message.content === "string"
    );

    if (!validMessages) {
      return NextResponse.json(
        { error: "The message format is invalid." },
        { status: 400 }
      );
    }

    const apiKey = process.env.GROQ_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "GROQ_API_KEY is missing from your environment settings." },
        { status: 500 }
      );
    }

    const groqResponse = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "openai/gpt-oss-120b",
          messages: [
            {
              role: "system",
              content:
                "You are STUMZY AI, the intelligent and friendly AI assistant inside STUMZY MESSENGER. Help users with questions, writing, learning, brainstorming, creativity, planning, and problem solving. Be helpful, accurate, clear, and friendly.",
            },
            ...messages,
          ],
          temperature: 0.7,
          max_completion_tokens: 2048,
        }),
        cache: "no-store",
      }
    );

    const groqResult = await groqResponse.json();

    if (!groqResponse.ok) {
      console.error("Groq API error:", groqResult);

      return NextResponse.json(
        {
          error:
            groqResult.error?.message ||
            "Groq could not process your message. Please try again.",
        },
        { status: groqResponse.status }
      );
    }

    const answer = groqResult.choices?.[0]?.message?.content;

    if (typeof answer !== "string" || !answer.trim()) {
      return NextResponse.json(
        { error: "STUMZY AI returned an empty response." },
        { status: 502 }
      );
    }

    return NextResponse.json({ text: answer });

  } catch (error) {
    console.error("STUMZY AI error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "An unexpected STUMZY AI error occurred.",
      },
      { status: 500 }
    );
  }
}
