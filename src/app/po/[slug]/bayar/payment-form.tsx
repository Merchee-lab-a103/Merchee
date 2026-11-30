"use client";

import { ArrowLeftIcon, UploadIcon } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";

import { BottomBar } from "@/components/bottom-bar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FieldError } from "@/components/ui/field";
import { ImageViewer } from "@/components/image-viewer";
import { ApiError, apiFetch } from "@/lib/api/client";
import { fileSize, imageLinkSrc, rupiah, shortDateTime } from "@/lib/format";
import {
  paymentProofAccept,
  paymentProofMaxBytes,
  paymentProofPath,
} from "@/lib/payment-proof";
import { cn } from "@/lib/utils";

import { BuyerColumns, BuyerSteps } from "../buyer-ui";

type Method = {
  id: string;
  providerCode: string;
  accountName: string;
  accountNumber: string;
  qrUrl: string | null;
};

function providerName(code: string) {
  if (code === "GOPAY") return "GoPay";
  if (code === "MANDIRI") return "Mandiri";
  return code;
}

export function PaymentForm({
  orderId,
  orderPath,
  total,
  deadline,
  deadlinePassed,
  status,
  revision,
  rejectionReason,
  previousMethodId,
  methods,
}: {
  orderId: string;
  orderPath: string;
  total: number;
  deadline: string | null;
  deadlinePassed: boolean;
  status: string;
  revision: string;
  rejectionReason: string | null;
  previousMethodId: string | null;
  methods: Method[];
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const [methodId, setMethodId] = useState(
    () =>
      methods.find(({ id }) => id === previousMethodId)?.id ?? methods[0]?.id,
  );
  const [proof, setProof] = useState<{ file: File; preview: string } | null>(
    null,
  );
  const [error, setError] = useState("");
  const [copyMessage, setCopyMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const method = methods.find(({ id }) => id === methodId);

  useEffect(() => {
    if (proof) return () => URL.revokeObjectURL(proof.preview);
  }, [proof]);

  function chooseProof(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (
      !file.size ||
      file.size > paymentProofMaxBytes ||
      (file.type && !paymentProofAccept.split(",").includes(file.type))
    ) {
      setProof(null);
      setError("Unggah gambar JPG atau PNG, maksimal 5 MB.");
      return;
    }
    setError("");
    setProof({ file, preview: URL.createObjectURL(file) });
  }

  async function copyAccount() {
    if (!method) return;
    try {
      await navigator.clipboard.writeText(method.accountNumber);
      setCopyMessage("Nomor berhasil disalin.");
    } catch {
      setCopyMessage("Nomor belum tersalin. Salin nomor tujuan secara manual.");
    }
  }

  function goBack() {
    if (
      proof &&
      !window.confirm("Bukti transfer belum dikirim. Kembali ke pesanan?")
    )
      return;
    router.push(orderPath);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!proof || !method || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    const body = new FormData();
    body.set("proof", proof.file);
    body.set("paymentMethodId", method.id);
    body.set("status", status);
    body.set("revision", revision);
    try {
      await apiFetch(paymentProofPath(orderId), { method: "POST", body });
      router.replace(orderPath);
      router.refresh();
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "PAYMENT_CHANGED") {
        router.replace(orderPath);
        router.refresh();
        return;
      }
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Bukti belum bisa dikirim. Coba lagi.",
      );
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4 pb-36 lg:space-y-6 lg:pb-0">
      <header>
        <Button
          variant="ghost"
          size="md"
          type="button"
          className="-ml-2 px-2"
          onClick={goBack}
          disabled={saving}
        >
          <ArrowLeftIcon aria-hidden="true" /> Kembali ke pesanan
        </Button>
        <div className="lg:hidden">
          <BuyerSteps current={3} />
        </div>
        <h1 className="text-h1-mobile lg:text-h1">Bayar</h1>
        <div className="hidden lg:block">
          <BuyerSteps current={3} />
        </div>
      </header>

      {status === "REJECTED" && rejectionReason && (
        <Card className="border-destructive/60 gap-1 p-4">
          <p className="text-destructive font-bold">Alasan dari panitia</p>
          <p>{rejectionReason}</p>
        </Card>
      )}

      <BuyerColumns>
        <Card className="bg-foreground text-card gap-4 p-5">
          <div>
            <p className="text-body-sm">Transfer tepat</p>
            <p className="text-h2 mt-1">{rupiah(total)}</p>
          </div>
          {methods.length > 0 ? (
            <fieldset>
              <legend className="sr-only">Metode pembayaran</legend>
              <div className="flex flex-wrap gap-2">
                {methods.map((option) => (
                  <label key={option.id}>
                    <input
                      type="radio"
                      name="payment-method"
                      checked={option.id === methodId}
                      disabled={saving}
                      onChange={() => {
                        setMethodId(option.id);
                        setCopyMessage("");
                      }}
                      className="peer sr-only"
                    />
                    <span
                      className={cn(
                        "text-body-sm peer-focus-visible:ring-ring flex min-h-12 min-w-16 cursor-pointer items-center justify-center rounded-md border border-white/35 px-3 font-extrabold peer-focus-visible:ring-4",
                        option.id === methodId &&
                          "bg-card text-primary border-transparent",
                      )}
                    >
                      {providerName(option.providerCode)}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : (
            <p>Metode pembayaran belum disiapkan oleh panitia.</p>
          )}

          {method && (
            <div className="space-y-2 rounded-lg bg-white/10 p-3.5">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1 wrap-break-word">
                  <p className="text-label">
                    {providerName(method.providerCode)} · a.n.{" "}
                    {method.accountName}
                  </p>
                  <p className="text-h6 mt-1 select-all">
                    {method.accountNumber}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={copyAccount}
                >
                  Salin
                </Button>
              </div>
              {copyMessage && (
                <p role="status" className="text-caption">
                  {copyMessage}
                </p>
              )}
              {method.providerCode === "QRIS" &&
                method.qrUrl &&
                /^https?:\/\/\S+$/.test(method.qrUrl) && (
                  <div className="relative w-fit">
                    <Image
                      src={imageLinkSrc(method.qrUrl)}
                      alt="Kode QR pembayaran"
                      width={160}
                      height={160}
                      unoptimized
                      className="bg-card rounded-md p-2"
                    />
                    <ImageViewer
                      src={imageLinkSrc(method.qrUrl)}
                      alt="Kode QR pembayaran"
                    />
                  </div>
                )}
            </div>
          )}
          {deadline && (
            <p className="text-label">
              Batas bayar {shortDateTime(deadline)}
              {deadlinePassed &&
                " sudah lewat. Kamu masih bisa kirim bukti transfer."}
            </p>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="gap-3 p-4 lg:p-5">
            <h2 className="text-title">Bukti transfer</h2>
            <input
              ref={input}
              aria-label="Bukti transfer"
              type="file"
              accept={paymentProofAccept}
              onChange={chooseProof}
              className="sr-only"
              tabIndex={-1}
              disabled={saving}
            />
            {proof ? (
              <div className="bg-muted flex gap-3 rounded-lg border p-3">
                <Image
                  src={proof.preview}
                  alt="Pratinjau bukti transfer"
                  width={76}
                  height={88}
                  unoptimized
                  className="bg-card h-22 w-19 shrink-0 rounded-md border object-contain"
                />
                <div className="min-w-0 self-center">
                  <p className="text-body-sm font-bold wrap-break-word">
                    {proof.file.name}
                  </p>
                  <p className="text-caption text-muted-foreground">
                    {proof.file.size < 1024 * 1024
                      ? `${Math.ceil(proof.file.size / 1024).toLocaleString("id-ID")} KB`
                      : fileSize(proof.file.size)}
                  </p>
                  <Button
                    type="button"
                    size="md"
                    variant="ghost"
                    className="text-primary px-0"
                    disabled={saving}
                    onClick={() => input.current?.click()}
                  >
                    Ganti gambar
                  </Button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => input.current?.click()}
                className="border-primary/50 bg-background text-primary focus-visible:ring-ring grid min-h-48 w-full cursor-pointer place-content-center justify-items-center gap-2 rounded-lg border border-dashed px-3 text-center outline-none focus-visible:ring-4"
              >
                <span className="bg-card grid size-13 place-items-center rounded-full border">
                  <UploadIcon aria-hidden="true" />
                </span>
                <strong>Unggah gambar bukti</strong>
                <span className="text-body-sm text-foreground-secondary">
                  Screenshot atau foto struk · JPG/PNG, maks 5 MB
                </span>
              </button>
            )}
            {error && <FieldError>{error}</FieldError>}
          </Card>

          {/* Desktop: tombol langsung di bawah kartu bukti, tanpa kartu sendiri. */}
          <BottomBar className="flex flex-col gap-2 px-[clamp(1.25rem,4vw,2.5rem)] pb-[max(1rem,env(safe-area-inset-bottom))] md:flex lg:static lg:z-auto lg:gap-3 lg:border-0 lg:bg-transparent lg:p-0">
            <Button
              type="submit"
              size="lg"
              disabled={!proof || !method || saving}
            >
              {saving ? "Mengirim…" : "Kirim bukti"}
            </Button>
            <p className="text-caption text-foreground-secondary text-center lg:text-left">
              Pesanan tidak bisa dibatalkan setelah bukti diterima.
            </p>
          </BottomBar>
        </div>
      </BuyerColumns>
    </form>
  );
}
