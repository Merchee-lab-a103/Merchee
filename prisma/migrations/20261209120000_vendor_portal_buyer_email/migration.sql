CREATE TABLE "PortalVendorProfile" (
    "userId" TEXT PRIMARY KEY,
    "name" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "whatsapp" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "accountNumber" TEXT NOT NULL,
    "accountName" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL DEFAULT 0,
    "closedDates" JSONB NOT NULL DEFAULT '[]',
    "products" JSONB NOT NULL DEFAULT '[]'
);

CREATE TABLE "PortalVendorInvitation" (
    "tokenHash" TEXT PRIMARY KEY,
    "email" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "redeemedBy" TEXT,
    "orderId" TEXT NOT NULL UNIQUE
);

CREATE TABLE "PortalVendorOrder" (
    "id" TEXT PRIMARY KEY,
    "ownerId" TEXT,
    "poRef" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "requester" TEXT NOT NULL,
    "dueDate" TEXT NOT NULL,
    "startDate" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'NEW',
    "dpAmount" INTEGER NOT NULL,
    "finalAmount" INTEGER NOT NULL,
    "dpProofKey" TEXT,
    "finalProofKey" TEXT,
    "shortages" JSONB NOT NULL DEFAULT '[]',
    "history" JSONB NOT NULL DEFAULT '[]',
    "replacementSentAt" TIMESTAMP(3),
    "shippedAt" TIMESTAMP(3)
);
CREATE INDEX "PortalVendorOrder_ownerId_state_idx" ON "PortalVendorOrder" ("ownerId", "state");

CREATE TABLE "PortalVendorAsset" (
    "id" TEXT PRIMARY KEY,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL
);

CREATE TABLE "PortalVendorQuote" (
    "id" TEXT PRIMARY KEY,
    "ownerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "dueDate" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'OPEN',
    "offer" JSONB
);
CREATE INDEX "PortalVendorQuote_ownerId_state_idx" ON "PortalVendorQuote" ("ownerId", "state");

CREATE TABLE "BuyerEmail" (
    "key" TEXT PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "BuyerEmail_state_nextAttemptAt_idx" ON "BuyerEmail" ("state", "nextAttemptAt");
CREATE INDEX "BuyerEmail_orderId_kind_idx" ON "BuyerEmail" ("orderId", "kind");
