ALTER TABLE "PreOrder"
  ADD COLUMN "productionStartedAt" TIMESTAMP(3),
  ADD COLUMN "estimatedArrivalDate" TIMESTAMP(3),
  ADD COLUMN "picWhatsapp" TEXT;
UPDATE "PreOrder"
SET "currentStep" = CASE "status" WHEN 'OPEN' THEN 2 WHEN 'CLOSED' THEN 3 ELSE 6 END
WHERE "status" <> 'DRAFT' AND "currentStep" < CASE "status" WHEN 'OPEN' THEN 2 WHEN 'CLOSED' THEN 3 ELSE 6 END;

ALTER TABLE "VendorOrder"
  ADD COLUMN "vendorKey" TEXT,
  ADD COLUMN "itemsSnapshot" JSONB,
  ADD COLUMN "bankAccountDetails" JSONB;
CREATE UNIQUE INDEX "VendorOrder_poId_vendorKey_key" ON "VendorOrder"("poId", "vendorKey");

ALTER TABLE "ArrivalRecord" ADD COLUMN "shortages" JSONB;
-- Current records have canonical keys. Historical free-form counts stay readable.
CREATE UNIQUE INDEX "ArrivalRecord_canonical_line_key"
  ON "ArrivalRecord"("poId", "productId", "variantKey")
  WHERE "variantKey" LIKE 'json:%';

CREATE TABLE "UploadedAsset" (
  "id" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "poId" TEXT,
  "kind" TEXT NOT NULL,
  "objectKey" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "fileSize" INTEGER NOT NULL,
  "mimeType" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UploadedAsset_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "UploadedAsset_objectKey_key" ON "UploadedAsset"("objectKey");
CREATE INDEX "UploadedAsset_poId_idx" ON "UploadedAsset"("poId");
