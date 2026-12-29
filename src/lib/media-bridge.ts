/**
 * Ponte de mídia para WhatsApp Calling.
 *
 * A Meta e a OpenAI não fecham conexão WebRTC direta entre si.
 * Esta ponte conecta os dois lados:
 *   Meta (WhatsApp Cloud API) <-> Ponte <-> OpenAI Realtime (gpt-4o-realtime-preview)
 *
 * Opções de ponte (conforme o guia):
 *   A) LiveKit Cloud (recomendada — menos fricção)
 *   B) VPS própria com Python aiortc
 *   C) Plataforma pronta (Vapi, Retell, UChat)
 *
 * Este módulo implementa a integração com LiveKit Cloud.
 * Para usar, você precisa:
 *   1. Criar conta em https://cloud.livekit.io
 *   2. Criar um projeto
 *   3. Pegar as chaves (API Key + Secret)
 *   4. Configurar um Agent (Worker) que conecta o áudio ao OpenAI Realtime
 *
 * O fluxo real é:
 *   1. Meta envia webhook com SDP offer da chamada
 *   2. Nosso backend cria uma sala no LiveKit
 *   3. O LiveKit Agent (rodando no LiveKit Cloud) entra na sala
 *   4. O Agent conecta ao OpenAI Realtime e faz o bridge de áudio
 *   5. Nosso backend devolve o SDP answer para a Meta
 */

export interface BridgeSession {
  roomName: string;
  participantToken: string;
  callId: string;
}

export async function createBridgeSession(
  callId: string,
  leadName: string,
  leadContext: Record<string, string>
): Promise<BridgeSession | null> {
  // TODO: Integrar com LiveKit Cloud SDK
  //
  // Exemplo com LiveKit Server SDK:
  //
  // import { RoomServiceClient, AccessToken } from "livekit-server-sdk";
  //
  // const roomService = new RoomServiceClient(
  //   process.env.LIVEKIT_URL!,
  //   process.env.LIVEKIT_API_KEY!,
  //   process.env.LIVEKIT_API_SECRET!
  // );
  //
  // const roomName = `whatsapp-call-${callId}`;
  // await roomService.createRoom({ name: roomName, emptyTimeout: 300 });
  //
  // const token = new AccessToken(
  //   process.env.LIVEKIT_API_KEY!,
  //   process.env.LIVEKIT_API_SECRET!,
  //   { identity: `lead-${callId}` }
  // );
  // token.addGrant({ roomJoin: true, room: roomName });
  //
  // // Metadata para o Agent saber o contexto do lead
  // token.metadata = JSON.stringify({
  //   leadName,
  //   ...leadContext,
  //   systemPrompt: buildVoicePrompt(leadName, leadContext),
  // });

  console.log(`[Bridge] Sessão criada para chamada ${callId} — lead: ${leadName}`);
  console.log("[Bridge] TODO: Integrar com LiveKit Cloud ou ponte alternativa");

  return {
    roomName: `whatsapp-call-${callId}`,
    participantToken: "placeholder",
    callId,
  };
}

export async function endBridgeSession(roomName: string): Promise<void> {
  // TODO: Fechar a sala no LiveKit
  console.log(`[Bridge] Encerrando sala ${roomName}`);
}

function buildVoicePrompt(
  leadName: string,
  context: Record<string, string>
): string {
  return `Você é um assistente de vendas. Fale em português brasileiro, de forma natural e humana.

Regras:
- Comece com: "Opa... falo com o ${leadName.split(" ")[0]}?"
- Use turnos curtos (máximo 2 frases por vez).
- Use hesitações leves ("olha...", "é...") sem exagero.
- Qualifique: descubra a dor principal e se o lead tem perfil.
- Nunca invente horários. Use a tool get_available_slots para consultar agenda real.

Contexto do lead:
- Nome: ${leadName}
${context.company ? `- Empresa: ${context.company}` : ""}
${context.pain ? `- Dor: ${context.pain}` : ""}
${context.history ? `- Histórico recente: ${context.history}` : ""}`;
}
