"use client";

import { createContext, use, useState, type ReactNode } from "react";

import type { ProductVendorBody } from "@/lib/api/types";

type Vendors = Record<string, ProductVendorBody>;
type VendorContextValue = {
  vendors: Vendors;
  setVendor: (productId: string, vendor: ProductVendorBody) => void;
};

const VendorContext = createContext<VendorContextValue | null>(null);

/**
 * Data vendor per barang, dipakai langkah Vendor dan tombol "Buka PO".
 * API vendor belum menyimpan, jadi datanya hanya ada selama halaman tidak di-refresh.
 */
export function VendorProvider({ children }: { children: ReactNode }) {
  const [vendors, setVendors] = useState<Vendors>({});
  const setVendor = (productId: string, vendor: ProductVendorBody) =>
    setVendors((all) => ({ ...all, [productId]: vendor }));
  return (
    <VendorContext value={{ vendors, setVendor }}>{children}</VendorContext>
  );
}

export function useVendors() {
  const value = use(VendorContext);
  if (!value)
    throw new Error("useVendors harus dipakai di dalam <VendorProvider>.");
  return value;
}
