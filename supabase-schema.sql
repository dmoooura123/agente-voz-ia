-- Execute este SQL no SQL Editor do Supabase (https://supabase.com/dashboard)

-- Tabela de sessões de voz
CREATE TABLE IF NOT EXISTS voice_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_name TEXT NOT NULL,
  lead_phone TEXT NOT NULL,
  lead_company TEXT,
  lead_pain TEXT,
  ip_address TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  duration_seconds INTEGER,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended', 'timeout', 'error')),
  summary TEXT,
  transcript TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Índices para consultas comuns
CREATE INDEX IF NOT EXISTS idx_voice_sessions_phone ON voice_sessions(lead_phone);
CREATE INDEX IF NOT EXISTS idx_voice_sessions_status ON voice_sessions(status);
CREATE INDEX IF NOT EXISTS idx_voice_sessions_started_at ON voice_sessions(started_at DESC);

-- RLS: apenas o service_role pode ler/escrever (backend)
ALTER TABLE voice_sessions ENABLE ROW LEVEL SECURITY;

-- Nenhuma policy para anon = front-end NÃO acessa direto
-- O backend usa SUPABASE_SERVICE_ROLE_KEY que bypassa RLS

-- =============================================================
-- FASE 2 — WhatsApp API Oficial
-- =============================================================

-- Tabela de leads (omnichannel: site + WhatsApp + Instagram)
CREATE TABLE IF NOT EXISTS leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wa_id TEXT UNIQUE,
  name TEXT NOT NULL,
  phone TEXT,
  company TEXT,
  pain TEXT,
  source TEXT DEFAULT 'whatsapp' CHECK (source IN ('site', 'whatsapp', 'instagram')),
  qualified BOOLEAN DEFAULT false,
  notes TEXT,
  last_message_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_leads_wa_id ON leads(wa_id);
CREATE INDEX IF NOT EXISTS idx_leads_source ON leads(source);

ALTER TABLE leads ENABLE ROW LEVEL SECURITY;

-- Tabela de mensagens do WhatsApp
CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wa_id TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  content TEXT,
  message_type TEXT DEFAULT 'text',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messages_wa_id ON messages(wa_id);
CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at DESC);

ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

-- Tabela de chamadas WhatsApp
CREATE TABLE IF NOT EXISTS whatsapp_calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id TEXT UNIQUE NOT NULL,
  wa_id TEXT NOT NULL,
  lead_name TEXT,
  status TEXT NOT NULL DEFAULT 'initiating'
    CHECK (status IN ('initiating', 'ringing', 'in_progress', 'ended', 'missed', 'declined', 'error')),
  bridge_room TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  duration_seconds INTEGER,
  summary TEXT,
  transcript TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_calls_wa_id ON whatsapp_calls(wa_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_calls_status ON whatsapp_calls(status);

ALTER TABLE whatsapp_calls ENABLE ROW LEVEL SECURITY;
