"use client";
import * as React from "react";
import {
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Menu,
  Plus,
  X,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";

const buttonVariants = [
  "default",
  "secondary",
  "outline",
  "ghost",
  "destructive",
  "link",
] as const;
const buttonSizes = ["xs", "sm", "default", "lg"] as const;
const badgeVariants = [
  "default",
  "secondary",
  "outline",
  "ghost",
  "destructive",
  "link",
] as const;

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-card shadow-card flex flex-col gap-4 rounded-xl border p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-h5">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Row({
  label,
  children,
}: {
  label?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      {label && (
        <span className="text-caption text-muted-foreground font-bold tracking-wide uppercase">
          {label}
        </span>
      )}
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

export default function ComponentShowcase() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-10 sm:px-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-h1-mobile sm:text-h1">Cek komponen</h1>
      </header>

      <Section
        title="Button">
        {buttonVariants.map((variant) => (
          <Row key={variant} label={`variant="${variant}"`}>
            {buttonSizes.map((size) => (
              <Button key={size} variant={variant} size={size}>
                Kirim penawaran ({size})
              </Button>
            ))}
            <Button variant={variant} disabled>
              Disabled
            </Button>
          </Row>
        ))}
      </Section>

      <Section
        title="Icon button">
        <Row>
          {[
            { icon: X, label: "Tutup" },
            { icon: Menu, label: "Buka menu" },
            { icon: Ellipsis, label: "Aksi lain" },
            { icon: ChevronLeft, label: "Sebelumnya" },
            { icon: ChevronRight, label: "Berikutnya" },
          ].map(({ icon: Icon, label }) => (
            <Button
              key={label}
              variant="outline"
              size="icon"
              aria-label={label}
            >
              <Icon />
            </Button>
          ))}
          <Button variant="secondary" size="icon" aria-label="Tambah">
            <Plus />
          </Button>
        </Row>
      </Section>

      <Section
        title="Badge">
        <Row label="Variant bawaan shadcn">
          {badgeVariants.map((variant) => (
            <Badge key={variant} variant={variant}>
              {variant}
            </Badge>
          ))}
        </Row>
        <Row label="Tone Merchee (contoh lewat className, nanti jadikan variant)">
          <Badge className="bg-accent text-accent-foreground">✓ Lengkap</Badge>
          <Badge className="bg-warning-tint text-warning">
            Perlu konfirmasi
          </Badge>
          <Badge className="bg-destructive-tint text-destructive">
            Kurang 1
          </Badge>
          <Badge>Jahit &amp; sablon</Badge>
          <Badge variant="outline">Belum</Badge>
          <Badge variant="secondary">Vendor</Badge>
          <Badge className="bg-accent text-accent-foreground min-w-11 justify-center font-extrabold">
            XL
          </Badge>
        </Row>
      </Section>

      <Section
        title="Input & Field">
        <FieldGroup className="grid gap-6 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="norek">Nomor rekening</FieldLabel>
            <Input id="norek" defaultValue="7710 445 566" />
            <FieldDescription>Sesuai buku tabungan.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="atas-nama">Atas nama</FieldLabel>
            <Input id="atas-nama" placeholder="Sesuai buku tabungan" />
          </Field>
          <Field data-invalid>
            <FieldLabel htmlFor="diterima">Diterima</FieldLabel>
            <Input id="diterima" defaultValue="17" aria-invalid />
            <FieldError>Kurang 1 dari 18.</FieldError>
          </Field>
          <Field data-disabled>
            <FieldLabel htmlFor="tgl">Tanggal datang</FieldLabel>
            <Input id="tgl" defaultValue="27 Nov 2026" disabled />
          </Field>
        </FieldGroup>
      </Section>

      <Section
        title="Tabs (segmented)">
        <Tabs defaultValue="sinar-jaya">
          <TabsList>
            <TabsTrigger value="sinar-jaya">Sinar Jaya</TabsTrigger>
            <TabsTrigger value="lanyard">Lanyard Print ID ✓</TabsTrigger>
            <TabsTrigger value="toko">Toko online ✓</TabsTrigger>
          </TabsList>
          <TabsContent value="sinar-jaya" className="text-body-sm pt-3">
            Kaos 164 · Crewneck 23
          </TabsContent>
          <TabsContent value="lanyard" className="text-body-sm pt-3">
            Lanyard 164
          </TabsContent>
          <TabsContent value="toko" className="text-body-sm pt-3">
            Stickerin · Tumblr.co
          </TabsContent>
        </Tabs>
        <Tabs defaultValue="barang">
          <TabsList variant="line">
            <TabsTrigger value="barang">Per barang</TabsTrigger>
            <TabsTrigger value="bidang">Per bidang</TabsTrigger>
            <TabsTrigger value="orang">Per orang</TabsTrigger>
          </TabsList>
        </Tabs>
      </Section>

      <Section
        title="Switch">
        <Row>
          <div className="flex items-center gap-3">
            <Switch id="kaos" defaultChecked />
            <Label htmlFor="kaos">Terima pesanan Kaos</Label>
          </div>
          <div className="flex items-center gap-3">
            <Switch id="pdh" />
            <Label htmlFor="pdh">Terima pesanan Kemeja PDH</Label>
          </div>
          <div className="flex items-center gap-3">
            <Switch id="off" disabled />
            <Label htmlFor="off">Disabled</Label>
          </div>
        </Row>
      </Section>

      <Section
        title="Card">
        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle>Pembayaran</CardTitle>
              <CardDescription>DP 50% · ✓ Masuk 21 Nov</CardDescription>
              <CardAction>
                <Badge variant="outline">Belum</Badge>
              </CardAction>
            </CardHeader>
            <CardContent className="text-body-sm">
              Pelunasan Rp7.120.000 setelah barang diterima.
            </CardContent>
            <CardFooter>
              <Button variant="outline" size="sm">
                Lihat bukti
              </Button>
            </CardFooter>
          </Card>
          <Card className="border-primary shadow-card-raised border-2">
            <CardHeader>
              <CardTitle>Penawaran kamu</CardTitle>
              <CardDescription>Contoh variant selected.</CardDescription>
            </CardHeader>
            <CardContent className="text-body-sm">
              Mulai 100 pcs · Rp75.000
            </CardContent>
          </Card>
          <Card className="bg-secondary text-secondary-foreground border-0">
            <CardHeader>
              <CardDescription className="text-ring">
                Sisa untuk kas panitia
              </CardDescription>
              <CardTitle className="text-h2">Rp5.034.000</CardTitle>
            </CardHeader>
          </Card>
        </div>
      </Section>

      <Section
        title="Dialog (desktop)">
        <Dialog>
          <DialogTrigger render={<Button variant="outline" />}>
            Buka dialog &quot;Catat barang datang&quot;
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Catat barang datang</DialogTitle>
              <DialogDescription>
                Sinar Jaya · Kaos 163 dari 164 diterima.
              </DialogDescription>
            </DialogHeader>
            <Field>
              <FieldLabel htmlFor="dlg-tgl">Tanggal datang</FieldLabel>
              <Input id="dlg-tgl" defaultValue="27 Nov 2026" />
            </Field>
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>
                Batal
              </DialogClose>
              <Button>Simpan · 186 dari 187 diterima</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </Section>

      <Section
        title="Drawer / bottom sheet (HP)">
        <Drawer showSwipeHandle>
          <DrawerTrigger render={<Button variant="outline" />}>
            Buka bottom sheet &quot;Ulasan vendor&quot;
          </DrawerTrigger>
          <DrawerContent>
            <DrawerHeader>
              <DrawerTitle>Gimana vendornya?</DrawerTitle>
              <DrawerDescription>
                Bantu PIC lain memilih vendor.
              </DrawerDescription>
            </DrawerHeader>
            <div className="text-body-sm text-muted-foreground px-4">
              Konten sheet (bintang & catatan).
            </div>
            <DrawerFooter>
              <Button size="lg">Kirim ulasan &amp; selesaikan PO</Button>
              <DrawerClose render={<Button variant="ghost" />}>
                Lewati
              </DrawerClose>
            </DrawerFooter>
          </DrawerContent>
        </Drawer>
      </Section>

      <Section
        title="Toast">
        <Row>
          <Button
            variant="outline"
            onClick={() =>
              toast.add({ title: "Pembayaran diterima", type: "success" })
            }
          >
            Sukses
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              toast.add({
                title: "Gagal menyimpan",
                description: "Periksa koneksi lalu coba lagi.",
                type: "error",
              })
            }
          >
            Error
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              toast.add({ title: "Link PO disalin", type: "info" })
            }
          >
            Info
          </Button>
        </Row>
      </Section>

      <Section
        title="Skeleton">
        <div className="flex flex-col gap-3">
          <Skeleton className="h-7 w-80 max-w-full" />
          <Skeleton className="h-3.5 w-60 max-w-full" />
          <div className="flex gap-3">
            <Skeleton className="size-12 rounded-full" />
            <Skeleton className="h-9 w-40 rounded-full" />
          </div>
          <Skeleton className="h-32 w-full rounded-xl" />
        </div>
      </Section>
    </main>
  );
}
