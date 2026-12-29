import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import {
  verifyWebhookSignature,
  isTestNumber,
  checkCallPermission,
  requestCallPermission,
  sendWhatsAppMessage,
  initiateCall,
} from "@/lib/meta-api";
import {
  sendInstagramDM,
  replyToComment,
  buildWhatsAppLink,
  generateRefCode,
} from "@/lib/instagram-api";

// GET — verificação do webhook pela Meta
export async function GET(req: NextRequest) {
  const mode = req.nextUrl.searchParams.get("hub.mode");
  const token = req.nextUrl.searchParams.get("hub.verify_token");
  const challenge = req.nextUrl.searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === process.env.WEBHOOK_VERIFY_TOKEN) {
    return new NextResponse(challenge, { status: 200 });
  }

  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

// POST — recebe eventos da Meta (mensagens, chamadas, permissões)
export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-hub-signature-256");

  if (!verifyWebhookSignature(signature, rawBody)) {
    console.error("Webhook: assinatura inválida");
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  const body = JSON.parse(rawBody);

  try {
    const entries = body.entry || [];
    for (const entry of entries) {
      const changes = entry.changes || [];
      for (const change of changes) {
        const field = change.field;
        const value = change.value;

        if (field === "messages") {
          await handleMessages(value);
        } else if (field === "calls") {
          await handleCalls(value);
        }
      }

      // Instagram: mensagens e comentários vêm no nível do entry
      const messaging = entry.messaging || [];
      for (const event of messaging) {
        await handleInstagramMessaging(event);
      }

      if (entry.changes) {
        for (const change of entry.changes) {
          if (change.field === "comments") {
            await handleInstagramComment(change.value);
          }
        }
      }
    }
  } catch (error) {
    console.error("Webhook processing error:", error);
  }

  return NextResponse.json({ status: "ok" });
}

async function handleMessages(value: Record<string, unknown>) {
  const messages = (value.messages as Array<Record<string, unknown>>) || [];
  const contacts = (value.contacts as Array<Record<string, unknown>>) || [];

  for (const msg of messages) {
    const from = msg.from as string;
    const type = msg.type as string;
    const contactName =
      (contacts.find((c) => (c as Record<string, unknown>).wa_id === from) as Record<string, unknown>)
        ?.profile as Record<string, unknown>;
    const name = (contactName?.name as string) || "Lead";

    if (!isTestNumber(from)) {
      console.log(`Número ${from} não está na allowlist de teste — ignorando`);
      continue;
    }

    // Upsert do lead no Supabase
    await supabaseAdmin.from("leads").upsert(
      {
        wa_id: from,
        name,
        last_message_at: new Date().toISOString(),
        source: "whatsapp",
      },
      { onConflict: "wa_id" }
    );

    if (type === "text") {
      const text = ((msg.text as Record<string, unknown>)?.body as string) || "";

      // Salvar mensagem
      await supabaseAdmin.from("messages").insert({
        wa_id: from,
        direction: "inbound",
        content: text,
      });

      // Resposta automática + oferta de ligação
      await sendWhatsAppMessage(
        from,
        `Opa, ${name.split(" ")[0]}! Recebi sua mensagem. Posso te ligar agora para conversarmos por voz? Vai ser rápido e direto ao ponto!`
      );

      // Verificar permissão de chamada
      const hasPermission = await checkCallPermission(from);
      if (hasPermission) {
        await sendWhatsAppMessage(from, "Beleza, tô te ligando agora!");
        await startVoiceCall(from, name);
      } else {
        await requestCallPermission(from);
      }
    } else if (type === "interactive") {
      const interactive = msg.interactive as Record<string, unknown>;
      const interactiveType = interactive?.type as string;

      // Lead aceitou a permissão de chamada
      if (interactiveType === "call_permission_response") {
        const permission = (interactive?.call_permission as Record<string, unknown>)?.status as string;
        if (permission === "granted") {
          await sendWhatsAppMessage(from, "Beleza, tô te ligando agora!");
          await startVoiceCall(from, name);
        }
      }
    }
  }
}

async function handleCalls(value: Record<string, unknown>) {
  const calls = (value.calls as Array<Record<string, unknown>>) || [];

  for (const call of calls) {
    const callId = call.id as string;
    const status = call.status as string;
    const from = call.from as string;

    console.log(`Call event: ${callId} status=${status} from=${from}`);

    if (status === "ringing") {
      // Chamada conectando — a ponte de mídia cuida do áudio
      await supabaseAdmin.from("whatsapp_calls").insert({
        call_id: callId,
        wa_id: from,
        status: "ringing",
        started_at: new Date().toISOString(),
      });
    } else if (status === "ended" || status === "missed" || status === "declined") {
      await supabaseAdmin
        .from("whatsapp_calls")
        .update({
          status,
          ended_at: new Date().toISOString(),
        })
        .eq("call_id", callId);

      if (status === "missed" || status === "declined") {
        if (from && isTestNumber(from)) {
          await sendWhatsAppMessage(
            from,
            "Vi que não conseguiu atender! Sem problema — pode me chamar aqui no chat quando quiser. 😊"
          );
        }
      }
    }
  }
}

async function startVoiceCall(waId: string, leadName: string) {
  // Iniciar chamada via Meta Cloud API
  const result = await initiateCall(waId);

  if (result.success && result.callId) {
    // Registrar no banco
    await supabaseAdmin.from("whatsapp_calls").insert({
      call_id: result.callId,
      wa_id: waId,
      lead_name: leadName,
      status: "initiating",
      started_at: new Date().toISOString(),
    });

    console.log(`Chamada iniciada: ${result.callId} para ${waId}`);
  } else {
    await sendWhatsAppMessage(
      waId,
      "Ops, não consegui te ligar agora. Pode me chamar aqui no chat!"
    );
  }
}

// =============================================================
// INSTAGRAM — Captura + Handoff para WhatsApp
// =============================================================

const TRIGGER_KEYWORDS = ["quero", "info", "saber", "interesse", "como", "preço", "valor"];

async function handleInstagramMessaging(event: Record<string, unknown>) {
  const sender = (event.sender as Record<string, unknown>)?.id as string;
  const message = event.message as Record<string, unknown>;

  if (!sender || !message) return;

  // Ignorar echo das nossas próprias mensagens
  if (message.is_echo) return;

  const text = (message.text as string) || "";
  const igUserId = sender;

  console.log(`Instagram DM de ${igUserId}: ${text}`);

  // Upsert lead com origem Instagram
  const refCode = generateRefCode(igUserId);

  await supabaseAdmin.from("leads").upsert(
    {
      wa_id: `ig_${igUserId}`,
      name: `Instagram ${igUserId.slice(-4)}`,
      source: "instagram",
      notes: `Ref: ${refCode} | Primeira msg: ${text.slice(0, 200)}`,
      last_message_at: new Date().toISOString(),
    },
    { onConflict: "wa_id" }
  );

  // Qualificação rápida na DM
  const waLink = buildWhatsAppLink("instagram_dm", refCode);

  await sendInstagramDM(
    igUserId,
    `Oi! Que bom que você chegou aqui! 🙌\n\n` +
    `Para eu te atender melhor (inclusive por voz!), ` +
    `vamos continuar no WhatsApp?\n\n` +
    `👉 ${waLink}\n\n` +
    `É rapidinho e lá consigo te ajudar de verdade!`
  );
}

async function handleInstagramComment(value: Record<string, unknown>) {
  const commentId = value.id as string;
  const text = (value.text as string) || "";
  const from = (value.from as Record<string, unknown>)?.id as string;
  const mediaId = value.media_id as string;

  if (!commentId || !from) return;

  console.log(`Instagram comentário de ${from}: ${text}`);

  // Verificar se o comentário contém palavra-chave de interesse
  const lowerText = text.toLowerCase();
  const isTriggered = TRIGGER_KEYWORDS.some((kw) => lowerText.includes(kw));

  if (!isTriggered) return;

  const refCode = generateRefCode(from);

  // Registrar lead
  await supabaseAdmin.from("leads").upsert(
    {
      wa_id: `ig_${from}`,
      name: `Instagram ${from.slice(-4)}`,
      source: "instagram",
      notes: `Ref: ${refCode} | Comentário: ${text.slice(0, 200)} | Media: ${mediaId || "?"}`,
      last_message_at: new Date().toISOString(),
    },
    { onConflict: "wa_id" }
  );

  // Responder no comentário (público)
  await replyToComment(
    commentId,
    `Opa! Te mandei uma mensagem no direct com tudo que você precisa! 🚀`
  );

  // Enviar DM com link do WhatsApp
  const waLink = buildWhatsAppLink("instagram_comment", refCode);

  await sendInstagramDM(
    from,
    `Oi! Vi seu comentário e quero te ajudar! 🙌\n\n` +
    `Para conversarmos melhor (posso até te ligar por voz!), ` +
    `vamos pro WhatsApp:\n\n` +
    `👉 ${waLink}\n\n` +
    `Lá consigo te atender de forma personalizada!`
  );
}
