const GRAPH_API = "https://graph.facebook.com/v21.0";

function getHeaders() {
  return {
    Authorization: `Bearer ${process.env.META_ACCESS_TOKEN}`,
    "Content-Type": "application/json",
  };
}

export async function sendInstagramDM(recipientId: string, text: string): Promise<boolean> {
  const res = await fetch(`${GRAPH_API}/${process.env.INSTAGRAM_PAGE_ID}/messages`, {
    method: "POST",
    headers: getHeaders(),
    body: JSON.stringify({
      recipient: { id: recipientId },
      message: { text },
    }),
  });
  return res.ok;
}

export async function replyToComment(commentId: string, text: string): Promise<boolean> {
  const res = await fetch(`${GRAPH_API}/${commentId}/replies`, {
    method: "POST",
    headers: getHeaders(),
    body: JSON.stringify({ message: text }),
  });
  return res.ok;
}

export function buildWhatsAppLink(utmSource: string, refCode: string): string {
  const phone = process.env.WHATSAPP_LINK_NUMBER || "";
  const message = encodeURIComponent(
    `Oi! Vim do Instagram (ref: ${refCode}). Quero saber mais!`
  );
  return `https://wa.me/${phone}?text=${message}`;
}

export function generateRefCode(igUserId: string): string {
  const timestamp = Date.now().toString(36);
  const short = igUserId.slice(-4);
  return `IG-${short}-${timestamp}`;
}
