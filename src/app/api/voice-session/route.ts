import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { checkRateLimit, addActiveSession } from "@/lib/rate-limit";

const SYSTEM_PROMPT = `Você é um assistente de vendas da empresa. Fale em português brasileiro, de forma natural e humana.

Regras:
- Comece cumprimentando pelo primeiro nome: "Opa... falo com o {nome}?"
- Use turnos curtos (máximo 2 frases por vez) para o lead falar mais que você.
- Use hesitações leves e naturais ("olha...", "é...") sem exagero.
- Qualifique: descubra a dor principal e se o lead tem perfil (ex.: faturamento mínimo).
- Nunca invente horários. Use a tool get_available_slots para consultar agenda real.
- Se o lead pedir para encerrar ou não tiver perfil, encerre educadamente.
- Dados do visitante serão injetados no contexto abaixo.`;

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const rateCheck = checkRateLimit(ip);
    if (!rateCheck.allowed) {
      return NextResponse.json({ error: rateCheck.reason }, { status: 429 });
    }

    const apiKey = process.env.OPENAI_API_KEY || process.env.CHAVE_API_OPENAI;
    if (!apiKey) {
      return NextResponse.json(
        { error: "OPENAI_API_KEY não configurada" },
        { status: 500 }
      );
    }

    const { sdpOffer, name, phone, company, pain } = await req.json();

    if (!sdpOffer || !name || !phone) {
      return NextResponse.json(
        { error: "Campos obrigatórios: sdpOffer, name, phone" },
        { status: 400 }
      );
    }

    const sessionId = crypto.randomUUID();

    const contextPrompt = `${SYSTEM_PROMPT}

Contexto do visitante:
- Nome: ${name}
- Telefone: ${phone}
${company ? `- Empresa: ${company}` : ""}
${pain ? `- Dor/necessidade: ${pain}` : ""}`;

    const sanitizedInstructions = contextPrompt
      .replace(/\r?\n/g, " ")
      .replace(/"/g, "'")
      .replace(/[^\x20-\x7E]/g, "");

    const openaiResponse = await fetch(
      "https://api.openai.com/v1/realtime/sessions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/sdp",
          "OpenAI-Beta": "realtime=v1",
          "OpenAI-Realtime-Model": "gpt-4o-realtime-preview",
          "OpenAI-Realtime-Instructions": sanitizedInstructions,
          "OpenAI-Realtime-Voice": "alloy",
          "OpenAI-Realtime-Input-Audio-Transcription-Model": "gpt-4o-mini-transcribe",
          "OpenAI-Realtime-Turn-Detection": JSON.stringify({
            type: "server_vad",
            threshold: 0.5,
            prefix_padding_ms: 300,
            silence_duration_ms: 500,
          }),
        },
        body: sdpOffer,
      }
    );

    if (!openaiResponse.ok) {
      const errorText = await openaiResponse.text();
      console.error("OpenAI error:", openaiResponse.status, errorText);
      return NextResponse.json(
        { error: `OpenAI ${openaiResponse.status}: ${errorText.substring(0, 200)}` },
        { status: 502 }
      );
    }

    const sdpAnswer = await openaiResponse.text();

    addActiveSession(sessionId);

    await supabaseAdmin.from("voice_sessions").insert({
      id: sessionId,
      lead_name: name,
      lead_phone: phone,
      lead_company: company || null,
      lead_pain: pain || null,
      ip_address: ip,
      started_at: new Date().toISOString(),
      status: "active",
    });

    return new NextResponse(sdpAnswer, {
      status: 200,
      headers: {
        "Content-Type": "application/sdp",
        "X-Session-Id": sessionId,
      },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error("voice-session error:", msg);
    return NextResponse.json(
      { error: `Erro: ${msg}` },
      { status: 500 }
    );
  }
}
