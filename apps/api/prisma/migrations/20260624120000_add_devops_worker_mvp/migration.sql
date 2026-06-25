CREATE TYPE "DevOpsAuthorizedSenderRole" AS ENUM (
  'OWNER',
  'APPROVER',
  'VIEWER'
);

CREATE TYPE "DevOpsJobSource" AS ENUM (
  'WHATSAPP'
);

CREATE TYPE "DevOpsJobStatus" AS ENUM (
  'PENDING',
  'CLAIMED',
  'RUNNING_COPILOT',
  'CHANGES_READY',
  'BLOCKED_SENSITIVE_CHANGE',
  'VALIDATING',
  'VALIDATION_FAILED',
  'READY_FOR_REVIEW',
  'DEPLOY_APPROVAL_PENDING',
  'DEPLOYING',
  'DEPLOYED',
  'FAILED',
  'FAILED_DIRTY_REPO',
  'FAILED_DEPLOY_NOT_CONFIGURED',
  'CANCELLED'
);

CREATE TYPE "DevOpsJobRiskLevel" AS ENUM (
  'LOW',
  'MEDIUM',
  'HIGH',
  'CRITICAL'
);

CREATE TYPE "DevOpsJobEventType" AS ENUM (
  'CREATED',
  'CLAIMED',
  'STATUS_NOTE',
  'COPILOT_STARTED',
  'COPILOT_FINISHED',
  'GUARDRAIL_BLOCKED',
  'VALIDATION_RECORDED',
  'REPORT_RECEIVED',
  'CANCELLED',
  'DEPLOY_APPROVAL_REQUESTED',
  'DEPLOY_STARTED',
  'DEPLOY_FINISHED',
  'SYSTEM'
);

CREATE TYPE "DevOpsApprovalType" AS ENUM (
  'FUNCTIONAL',
  'DEPLOY'
);

CREATE TYPE "DevOpsApprovalStatus" AS ENUM (
  'PENDING',
  'APPROVED',
  'REJECTED',
  'EXPIRED'
);

CREATE TABLE "DevOpsAuthorizedSender" (
  "id" TEXT NOT NULL,
  "phoneE164" TEXT NOT NULL,
  "displayName" TEXT NOT NULL,
  "role" "DevOpsAuthorizedSenderRole" NOT NULL DEFAULT 'VIEWER',
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "DevOpsAuthorizedSender_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DevOpsWorker" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "displayName" TEXT NOT NULL,
  "machineName" TEXT NOT NULL,
  "repoPath" TEXT NOT NULL,
  "capabilitiesJson" JSONB,
  "canDeploy" BOOLEAN NOT NULL DEFAULT false,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "lastSeenAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "DevOpsWorker_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DevOpsJob" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "source" "DevOpsJobSource" NOT NULL DEFAULT 'WHATSAPP',
  "requestedByPhone" TEXT NOT NULL,
  "requestedByPhoneNormalized" TEXT,
  "sourceThreadId" TEXT,
  "sourceMessageId" TEXT,
  "targetWorkerSlug" TEXT,
  "claimedByWorkerId" TEXT,
  "prompt" TEXT NOT NULL,
  "normalizedPrompt" TEXT NOT NULL,
  "status" "DevOpsJobStatus" NOT NULL DEFAULT 'PENDING',
  "riskLevel" "DevOpsJobRiskLevel" NOT NULL DEFAULT 'LOW',
  "branchName" TEXT,
  "stdoutSnippet" TEXT,
  "stderrSnippet" TEXT,
  "exitCode" INTEGER,
  "changedFilesJson" JSONB,
  "diffStat" TEXT,
  "validationJson" JSONB,
  "deployRequestedAt" TIMESTAMP(3),
  "deployApprovedAt" TIMESTAMP(3),
  "deployStartedAt" TIMESTAMP(3),
  "deployFinishedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "startedAt" TIMESTAMP(3),
  "finishedAt" TIMESTAMP(3),

  CONSTRAINT "DevOpsJob_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DevOpsJobEvent" (
  "id" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "type" "DevOpsJobEventType" NOT NULL,
  "message" TEXT NOT NULL,
  "metadataJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DevOpsJobEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DevOpsApproval" (
  "id" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "type" "DevOpsApprovalType" NOT NULL,
  "status" "DevOpsApprovalStatus" NOT NULL DEFAULT 'PENDING',
  "requiredPhrase" TEXT NOT NULL,
  "approvedByPhone" TEXT,
  "approvedByPhoneNormalized" TEXT,
  "approvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DevOpsApproval_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DevOpsAuthorizedSender_phoneE164_key" ON "DevOpsAuthorizedSender"("phoneE164");
CREATE INDEX "DevOpsAuthorizedSender_active_role_createdAt_idx" ON "DevOpsAuthorizedSender"("active", "role", "createdAt");

CREATE UNIQUE INDEX "DevOpsWorker_slug_key" ON "DevOpsWorker"("slug");
CREATE INDEX "DevOpsWorker_active_slug_idx" ON "DevOpsWorker"("active", "slug");
CREATE INDEX "DevOpsWorker_active_lastSeenAt_idx" ON "DevOpsWorker"("active", "lastSeenAt");

CREATE UNIQUE INDEX "DevOpsJob_code_key" ON "DevOpsJob"("code");
CREATE INDEX "DevOpsJob_status_createdAt_idx" ON "DevOpsJob"("status", "createdAt");
CREATE INDEX "DevOpsJob_targetWorkerSlug_status_createdAt_idx" ON "DevOpsJob"("targetWorkerSlug", "status", "createdAt");
CREATE INDEX "DevOpsJob_claimedByWorkerId_status_createdAt_idx" ON "DevOpsJob"("claimedByWorkerId", "status", "createdAt");
CREATE INDEX "DevOpsJob_requestedByPhoneNormalized_createdAt_idx" ON "DevOpsJob"("requestedByPhoneNormalized", "createdAt");

CREATE INDEX "DevOpsJobEvent_jobId_createdAt_idx" ON "DevOpsJobEvent"("jobId", "createdAt");
CREATE INDEX "DevOpsJobEvent_type_createdAt_idx" ON "DevOpsJobEvent"("type", "createdAt");

CREATE INDEX "DevOpsApproval_jobId_type_createdAt_idx" ON "DevOpsApproval"("jobId", "type", "createdAt");
CREATE INDEX "DevOpsApproval_status_createdAt_idx" ON "DevOpsApproval"("status", "createdAt");

ALTER TABLE "DevOpsJob"
ADD CONSTRAINT "DevOpsJob_claimedByWorkerId_fkey"
FOREIGN KEY ("claimedByWorkerId") REFERENCES "DevOpsWorker"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "DevOpsJobEvent"
ADD CONSTRAINT "DevOpsJobEvent_jobId_fkey"
FOREIGN KEY ("jobId") REFERENCES "DevOpsJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "DevOpsApproval"
ADD CONSTRAINT "DevOpsApproval_jobId_fkey"
FOREIGN KEY ("jobId") REFERENCES "DevOpsJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
