CREATE TABLE "MarketingMessageTemplate" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "channel" "MarketingOutreachChannel" NOT NULL,
  "body" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "MarketingMessageTemplate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MarketingMessageTemplate_channel_active_isDefault_idx" ON "MarketingMessageTemplate"("channel", "active", "isDefault");

ALTER TABLE "MarketingOutreachQueueItem"
ADD CONSTRAINT "MarketingOutreachQueueItem_messageTemplateId_fkey"
FOREIGN KEY ("messageTemplateId") REFERENCES "MarketingMessageTemplate"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "MarketingMessageTemplate" ("id", "name", "channel", "body", "active", "isDefault", "createdAt", "updatedAt")
VALUES
  ('mkt_tpl_whatsapp_default', 'Default WhatsApp Outreach', 'WHATSAPP', 'Hola {{businessName}}, te comparto una invitacion a Barberos.Fashion para que veas como te puede ayudar. Link: {{shareLink}}', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('mkt_tpl_phone_default', 'Default Phone Outreach', 'PHONE', 'Hola {{businessName}}, te comparto el link de Barberos.Fashion para revisar la propuesta: {{shareLink}}', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('mkt_tpl_instagram_default', 'Default Instagram Outreach', 'INSTAGRAM', 'Hola {{businessName}}. Te dejo el link de Barberos.Fashion para que lo revises: {{shareLink}}', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('mkt_tpl_email_default', 'Default Email Outreach', 'EMAIL', 'Hola {{businessName}},\n\nTe comparto una invitacion a Barberos.Fashion para que conozcas la propuesta:\n{{shareLink}}\n\nSi te interesa, lo vemos juntos.', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;