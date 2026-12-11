-- AlterTable
ALTER TABLE "PortalVendorQuote" ADD COLUMN "poId" TEXT,
ADD COLUMN "productId" TEXT;

-- CreateIndex
CREATE INDEX "PortalVendorQuote_poId_productId_idx" ON "PortalVendorQuote"("poId", "productId");
