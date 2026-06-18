ALTER TABLE "MarketingMessageTemplate"
ADD COLUMN "code" TEXT,
ADD COLUMN "subjectTemplate" TEXT,
ADD COLUMN "bodyTemplate" TEXT,
ADD COLUMN "notes" TEXT;

UPDATE "MarketingMessageTemplate"
SET "code" = CASE "id"
  WHEN 'mkt_tpl_whatsapp_default' THEN 'OUTREACH_WHATSAPP_DEFAULT'
  WHEN 'mkt_tpl_phone_default' THEN 'OUTREACH_PHONE_DEFAULT'
  WHEN 'mkt_tpl_instagram_default' THEN 'OUTREACH_INSTAGRAM_DEFAULT'
  WHEN 'mkt_tpl_email_default' THEN 'OUTREACH_EMAIL_DEFAULT'
  ELSE UPPER(REGEXP_REPLACE("id", '[^a-zA-Z0-9]+', '_', 'g'))
END,
"bodyTemplate" = "body",
"subjectTemplate" = CASE "channel"
  WHEN 'EMAIL' THEN 'Barberos.Fashion para {{businessName}}'
  ELSE NULL
END
WHERE "code" IS NULL OR "bodyTemplate" IS NULL;

ALTER TABLE "MarketingMessageTemplate"
ALTER COLUMN "code" SET NOT NULL,
ALTER COLUMN "bodyTemplate" SET NOT NULL;

CREATE UNIQUE INDEX "MarketingMessageTemplate_code_key" ON "MarketingMessageTemplate"("code");

ALTER TABLE "MarketingMessageTemplate"
DROP COLUMN "body";