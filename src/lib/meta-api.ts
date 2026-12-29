const GRAPH_API = "https://graph.facebook.com/v21.0";

function getHeaders() {
  return {
    Authorization: `Bearer ${process.env.META_ACCESS_TOKEN}`,
    "Content-Type": "application/json",
  };
}

function phoneNumberId() {
  return process.env.META_PHONE_NUMBER_ID!;
}

export function isTestNumber(waId: string): boolean {
  const allowed = (process.env.WHATSAPP_TEST_NUMBERS || "").split(",").map((n) => n.trim());
  return allowed.includes(waId);
}

export async function checkCallPermission(userWaId: string): Promise<boolean> {
  const res = await fetch(
    `${GRAPH_API}/${phoneNumberId()}/call_permissions?user_wa_id=${userWaId}`,
    { headers: getHeaders() }
  );
  if (!res.ok) return false;
  const data = await res.json();
  return data?.data?.[0]?.permission === "granted";
}

export async function requestCallPermission(userWaId: string): Promise<boolean> {
  const res = await fetch(`${GRAPH_API}/${phoneNumberId()}/messages`, {
    method: "POST",
    headers: getHeaders(),
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: userWaId,
      type: "interactive",
      interactive: {
        type: "call_permission_request",
        body: {
          text: "Posso te ligar agora para conversarmos por voz? Será rápido!",
        },
        action: {
          name: "call_permission",
        },
      },
    }),
  });
  return res.ok;
}

export async function sendWhatsAppMessage(to: string, text: string): Promise<boolean> {
  const res = await fetch(`${GRAPH_API}/${phoneNumberId()}/messages`, {
    method: "POST",
    headers: getHeaders(),
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body: text },
    }),
  });
  return res.ok;
}

export async function initiateCall(userWaId: string): Promise<{ success: boolean; callId?: string }> {
  const res = await fetch(`${GRAPH_API}/${phoneNumberId()}/calls`, {
    method: "POST",
    headers: getHeaders(),
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: userWaId,
      type: "audio",
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    console.error("Erro ao iniciar chamada Meta:", err);
    return { success: false };
  }

  const data = await res.json();
  return { success: true, callId: data?.calls?.[0]?.id };
}

export function verifyWebhookSignature(
  signature: string | null,
  body: string
): boolean {
  if (!signature || !process.env.META_APP_SECRET) return false;

  const crypto = require("crypto");
  const expectedSig =
    "sha256=" +
    crypto
      .createHmac("sha256", process.env.META_APP_SECRET)
      .update(body)
      .digest("hex");

  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expectedSig)
  );
}
