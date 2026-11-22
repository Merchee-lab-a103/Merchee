import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// Rute halaman & API yang boleh diakses tanpa login
const PUBLIC_PATHS = [
  "/",
  "/login",
  "/api/auth",
  "/api/payment-providers",
  "/api/vendors",
];

function isPublicPath(pathname: string): boolean {
  if (
    PUBLIC_PATHS.some(
      (path) => pathname === path || pathname.startsWith(`${path}/`),
    )
  ) {
    return true;
  }
  // Halaman katalog publik PO (/po/[slug]) & API detail PO publik (/api/public/pos/[slug])
  // Bisa dilihat pengunjung sebelum login; login diminta saat checkout / lihat "Pesanan saya"
  if (pathname.startsWith("/po/") || pathname.startsWith("/api/public/pos/")) {
    return true;
  }
  // Portal khusus HR Bidang berbasis token unik dari PIC
  if (pathname.startsWith("/hr/") || pathname.startsWith("/api/hr/")) {
    return true;
  }
  return false;
}

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const sessionCookie = getSessionCookie(req);

  // 1. Jika sudah login dan membuka / atau /login -> arahkan ke callbackUrl atau /pilih-peran
  if ((pathname === "/" || pathname === "/login") && sessionCookie) {
    const rawCallback = req.nextUrl.searchParams.get("callbackUrl");
    const safeCallback =
      rawCallback &&
      rawCallback.startsWith("/") &&
      !rawCallback.startsWith("//")
        ? rawCallback
        : "/pilih-peran";

    return NextResponse.redirect(new URL(safeCallback, req.url));
  }

  // 2. Izinkan rute publik
  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  // 3. Jika rute privat diakses tanpa sesi login
  if (!sessionCookie) {
    // Jika request ke API, kembalikan JSON 401 (bukan redirect HTML)
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "UNAUTHORIZED",
            message: "Silakan masuk terlebih dahulu.",
          },
        },
        { status: 401 },
      );
    }

    // Jika request halaman UI, redirect ke /login sambil menyimpan tujuan awal (mis. link PO)
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("callbackUrl", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // Jalankan di semua rute kecuali file statis Next.js & aset gambar
    "/((?!_next/static|_next/image|favicon.ico|logos/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
