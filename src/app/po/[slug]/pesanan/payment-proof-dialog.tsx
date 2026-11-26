"use client";

import Image from "next/image";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { paymentProofPath } from "@/lib/payment-proof";

export function PaymentProofDialog({ orderId }: { orderId: string }) {
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button variant="link" className="min-h-11 justify-self-start" />
        }
      >
        Lihat bukti yang dikirim
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-12">Bukti pembayaran</DialogTitle>
        <div className="relative h-[min(65dvh,30rem)] w-full">
          <Image
            src={paymentProofPath(orderId)}
            alt="Bukti transfer yang dikirim"
            fill
            unoptimized
            className="object-contain"
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
