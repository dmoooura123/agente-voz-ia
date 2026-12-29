import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { removeActiveSession } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  try {
    const { sessionId, duration, summary, transcript } = await req.json();

    if (!sessionId) {
      return NextResponse.json(
        { error: "sessionId obrigatório" },
        { status: 400 }
      );
    }

    removeActiveSession(sessionId);

    await supabaseAdmin
      .from("voice_sessions")
      .update({
        status: "ended",
        ended_at: new Date().toISOString(),
        duration_seconds: duration || null,
        summary: summary || null,
        transcript: transcript || null,
      })
      .eq("id", sessionId);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("voice-end error:", error);
    return NextResponse.json(
      { error: "Erro interno do servidor" },
      { status: 500 }
    );
  }
}
