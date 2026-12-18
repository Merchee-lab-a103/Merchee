import { readFile } from "node:fs/promises";
import { parseString } from "@fast-csv/parse";
import type { OrderStatus, Prisma } from "@prisma/client";
import { demoPoSlug } from "@/lib/demo";

const publishedAt = new Date("2026-12-18T09:00:00+07:00");
const rekapCutoff = new Date("2026-12-18T23:59:00+07:00");
const checkoutCutoff = new Date("2026-12-19T23:59:00+07:00");
const fixtures = [
  {
    id: "merchee-demo-compfest-18",
    publicSlug: "compfest-18-pembagian-merch",
    title: "COMPFEST 18 · Rekap",
    status: "CLOSED",
    currentStep: 3,
    orderDeadline: rekapCutoff,
    closedAt: rekapCutoff,
  },
  {
    id: "merchee-demo-po",
    publicSlug: demoPoSlug,
    title: "COMPFEST 18 · Checkout",
    status: "OPEN",
    currentStep: 2,
    orderDeadline: checkoutCutoff,
    closedAt: null,
  },
] as const;

const vendorCosts: Record<string, number> = {
  kaos: 45_000,
  lanyard: 12_000,
  cardholder: 8_000,
  "sticker-set": 5_000,
};

type CsvRow = Record<string, string>;
type SeedProduct = Prisma.ProductCreateManyInput & { id: string };

async function readCsv(file: string, columns: string[]) {
  const path = `scripts/${file}.csv`;
  const input = await readFile(path, "utf8");
  return new Promise<CsvRow[]>((resolve, reject) => {
    const rows: CsvRow[] = [];
    parseString<CsvRow, CsvRow>(input, {
      headers: true,
      strictColumnHandling: true,
      trim: true,
    })
      .on("headers", (headers: string[]) => {
        if (
          headers.length !== columns.length ||
          columns.some((column) => !headers.includes(column))
        ) {
          reject(new Error(`${path}:1: invalid headers`));
        }
      })
      .on("data", (row: CsvRow) => rows.push(row))
      .on("data-invalid", (_, rowNumber: number) =>
        reject(new Error(`${path}:${rowNumber + 1}: invalid column count`)),
      )
      .on("error", (error: Error) =>
        reject(new Error(`${path}: ${error.message}`, { cause: error })),
      )
      .on("end", () => {
        if (rows.length === 0) reject(new Error(`${path}: no data rows`));
        else resolve(rows);
      });
  });
}

function requireValue(value: string, field: string, at: string) {
  if (!value) throw new Error(`${at}: missing ${field}`);
  return value;
}

function integer(value: string, field: string, at: string) {
  const number = Number(value);
  if (
    !/^\d+$/.test(value) ||
    !Number.isSafeInteger(number) ||
    number > 2_147_483_647
  )
    throw new Error(`${at}: invalid ${field}`);
  return number;
}

function readCompfest() {
  return Promise.all([
    readCsv("products", [
      "product_id",
      "name",
      "base_price",
      "variant_type",
      "variant_options",
      "price_note",
    ]),
    readCsv("divisions", [
      "division_id",
      "bidang",
      "division_name",
      "coordinator_name",
      "coordinator_whatsapp",
      "member_count",
    ]),
    readCsv("orders", [
      "order_id",
      "buyer_name",
      "bidang",
      "division_id",
      "division_name",
      "role",
      "kaos_qty",
      "kaos_size",
      "kaos_sleeve",
      "lanyard_design",
      "cardholder_design",
      "sticker_set_qty",
      "total_price",
      "payment_status",
      "pickup_status",
    ]),
  ]);
}

function loadCompfest(
  poId: string,
  [productRows, divisionRows, orderRows]: Awaited<
    ReturnType<typeof readCompfest>
  >,
) {
  const fixtureId = (kind: string, sourceId: string) =>
    `${poId}-${kind}-${sourceId}`;
  const products = new Map<
    string,
    {
      data: SeedProduct;
      variants: Map<string, string[]>;
      sleeveSurcharge: number;
    }
  >();
  for (const [index, row] of productRows.entries()) {
    const at = `scripts/products.csv:${index + 2}`;
    const id = requireValue(row.product_id, "product_id", at);
    const name = requireValue(row.name, "name", at);
    const price = integer(row.base_price, "base_price", at);
    const product = products.get(id) ?? {
      data: {
        id: fixtureId("product", id),
        poId,
        name,
        price,
        vendorName: "Mitra Merchandise Demo",
        vendorSource: "Non-Merchee",
        sampleStatus: "ACCEPTED" as const,
        costPerPiece: vendorCosts[id],
      },
      variants: new Map<string, string[]>(),
      sleeveSurcharge: 0,
    };
    if (product.data.name !== name || product.data.price !== price)
      throw new Error(`${at}: inconsistent product ${id}`);

    const type = row.variant_type;
    if (type) {
      const options = row.variant_options
        .split("|")
        .map((option) => option.trim());
      if (
        product.variants.has(type) ||
        options.includes("") ||
        new Set(options).size !== options.length
      )
        throw new Error(`${at}: invalid options for ${type}`);
      product.variants.set(type, options);
      if (id === "kaos" && type === "Lengan" && row.price_note) {
        const surcharge = /^Panjang\s+\+(\d+)$/.exec(row.price_note);
        if (!surcharge || !options.includes("Panjang"))
          throw new Error(`${at}: invalid long-sleeve price note`);
        product.sleeveSurcharge = integer(surcharge[1], "price_note", at);
      }
    } else if (row.variant_options || products.has(id)) {
      throw new Error(`${at}: invalid variant row for ${id}`);
    }
    products.set(id, product);
  }

  for (const [id, product] of products) {
    if (!product.data.costPerPiece)
      throw new Error(
        `scripts/products.csv: missing demo vendor cost for ${id}`,
      );
  }

  const divisions = new Map<
    string,
    {
      at: string;
      data: Prisma.SubsectionCreateManyInput & { id: string };
      bidang: string;
      divisionName: string;
      memberCount: number;
      orderCount: number;
    }
  >();
  for (const [index, row] of divisionRows.entries()) {
    const at = `scripts/divisions.csv:${index + 2}`;
    const sourceId = requireValue(row.division_id, "division_id", at);
    if (divisions.has(sourceId))
      throw new Error(`${at}: duplicate division_id`);
    const bidang = requireValue(row.bidang, "bidang", at);
    const divisionName = requireValue(row.division_name, "division_name", at);
    divisions.set(sourceId, {
      at,
      data: {
        id: fixtureId("division", sourceId),
        poId,
        name: `${bidang} · ${divisionName}`,
        hrName: row.coordinator_name,
        hrWhatsapp: requireValue(
          row.coordinator_whatsapp,
          "coordinator_whatsapp",
          at,
        ),
      },
      bidang,
      divisionName,
      memberCount: integer(row.member_count, "member_count", at),
      orderCount: 0,
    });
  }

  const buyers: Prisma.UserCreateManyInput[] = [];
  const orders: Prisma.OrderCreateManyInput[] = [];
  const items: Prisma.OrderItemCreateManyInput[] = [];
  const history: Prisma.OrderStatusHistoryCreateManyInput[] = [];
  const orderIds = new Set<string>();
  const orderCreatedAt = new Date("2026-12-18T12:00:00+07:00");
  const paymentRecordedAt = new Date("2026-12-18T16:00:00+07:00");
  for (const [index, row] of orderRows.entries()) {
    const at = `scripts/orders.csv:${index + 2}`;
    const sourceId = requireValue(row.order_id, "order_id", at);
    if (orderIds.has(sourceId)) throw new Error(`${at}: duplicate order_id`);
    orderIds.add(sourceId);
    const division = divisions.get(row.division_id);
    if (
      !division ||
      division.divisionName !== row.division_name ||
      division.bidang !== row.bidang
    )
      throw new Error(`${at}: inconsistent division ${row.division_id}`);
    division.orderCount++;

    const orderId = fixtureId("order", sourceId);
    const buyerId = fixtureId("buyer", sourceId);
    const fullName = requireValue(row.buyer_name, "buyer_name", at);
    const quantities: {
      product: string;
      quantity: number;
      options: Record<string, string>;
    }[] = [
      {
        product: "kaos",
        quantity: integer(row.kaos_qty, "kaos_qty", at),
        options: { Ukuran: row.kaos_size, Lengan: row.kaos_sleeve },
      },
      {
        product: "lanyard",
        quantity: Number(Boolean(row.lanyard_design)),
        options: { Desain: row.lanyard_design },
      },
      {
        product: "cardholder",
        quantity: Number(Boolean(row.cardholder_design)),
        options: { Desain: row.cardholder_design },
      },
      {
        product: "sticker-set",
        quantity: integer(row.sticker_set_qty, "sticker_set_qty", at),
        options: {},
      },
    ];
    let itemTotal = 0;
    for (const line of quantities) {
      const options: Record<string, string> = line.options;
      if (!line.quantity) {
        if (Object.values(options).some(Boolean))
          throw new Error(
            `${at}: options supplied without quantity for ${line.product}`,
          );
        continue;
      }
      const product = products.get(line.product);
      if (
        !product ||
        product.variants.size !== Object.keys(options).length ||
        Object.entries(options).some(
          ([type, value]) => !product.variants.get(type)?.includes(value),
        )
      )
        throw new Error(
          `${at}: invalid product or options for ${line.product}`,
        );
      const unitPriceSnapshot =
        product.data.price +
        (options.Lengan === "Panjang" ? product.sleeveSurcharge : 0);
      itemTotal += unitPriceSnapshot * line.quantity;
      items.push({
        orderId,
        productId: product.data.id,
        quantity: line.quantity,
        unitPriceSnapshot,
        selectedOptions: options,
      });
    }
    const totalAmount = integer(row.total_price, "total_price", at);
    if (itemTotal !== totalAmount)
      throw new Error(`${at}: total_price does not match items`);

    const claimed = row.pickup_status === "PICKED_UP";
    if (!claimed && row.pickup_status !== "NOT_PICKED_UP")
      throw new Error(`${at}: invalid pickup_status`);
    let status: OrderStatus;
    if (row.payment_status === "PAID") {
      status = "PAID";
    } else if (row.payment_status === "PENDING_VERIFICATION" && !claimed) {
      status = "PENDING_VERIFICATION";
    } else {
      throw new Error(`${at}: invalid payment_status for ${row.pickup_status}`);
    }
    history.push({
      orderId,
      status,
      note: "Diimpor dari CSV",
      createdAt: paymentRecordedAt,
    });
    buyers.push({
      id: buyerId,
      name: fullName,
      email: `${buyerId}@merchee-demo.invalid`,
      roles: ["BUYER"],
    });
    orders.push({
      id: orderId,
      poId,
      buyerId,
      subsectionId: division.data.id,
      fullName,
      totalAmount,
      status,
      createdAt: orderCreatedAt,
    });
  }
  for (const { at, orderCount, memberCount } of divisions.values()) {
    if (orderCount !== memberCount)
      throw new Error(`${at}: member_count does not match orders`);
  }

  return {
    products: [...products.values()].map(({ data }) => data),
    variants: [...products.values()].flatMap(({ data, variants }) =>
      [...variants].map(([typeName, options]) => ({
        productId: data.id,
        typeName,
        options,
      })),
    ),
    divisions: [...divisions.values()].map(({ data }) => data),
    buyers,
    orders,
    items,
    history,
  };
}

export async function seedCompfest(
  tx: Prisma.TransactionClient,
  organizationId: string,
  picId: string,
) {
  let csv: Awaited<ReturnType<typeof readCompfest>> | undefined;
  let created = false;
  for (const fixture of fixtures) {
    const existing = await tx.preOrder.findUnique({
      where: { publicSlug: fixture.publicSlug },
    });
    if (existing) {
      if (
        existing.id !== fixture.id ||
        existing.organizationId !== organizationId ||
        existing.picId !== picId
      )
        throw new Error(
          `The demo PO slug ${fixture.publicSlug} is already in use.`,
        );
      continue;
    }
    csv ??= await readCompfest();
    await createCompfestPo(tx, fixture, csv, organizationId, picId);
    created = true;
  }
  return created;
}

async function createCompfestPo(
  tx: Prisma.TransactionClient,
  fixture: (typeof fixtures)[number],
  csv: Awaited<ReturnType<typeof readCompfest>>,
  organizationId: string,
  picId: string,
) {
  const poId = fixture.id;
  const data = loadCompfest(poId, csv);
  await tx.preOrder.create({
    data: {
      ...fixture,
      organizationId,
      picId,
      targetType: "STAFF",
      publishedAt,
      sizeChangeDeadline: fixture.orderDeadline,
      estimatedArrivalDate: new Date("2026-12-20T09:00:00+07:00"),
      distributionDate: new Date("2026-12-20T15:00:00+07:00"),
      distributionLocation: "Lokasi Pembagian Demo",
    },
  });
  await tx.product.createMany({ data: data.products });
  await tx.productVariant.createMany({ data: data.variants });
  await tx.subsection.createMany({
    data: [
      ...data.divisions,
      {
        id: `${poId}-division-pembeli-demo`,
        poId,
        name: "Bidang Demo",
        hrName: "HR Demo",
        hrWhatsapp: "0000000000",
      },
    ],
  });
  await tx.paymentMethod.create({
    data: {
      poId,
      providerCode: "BCA",
      accountNumber: "0000000000",
      accountName: "SIMULASI DEMO",
    },
  });
  await tx.user.createMany({ data: data.buyers });
  await tx.order.createMany({ data: data.orders });
  await tx.orderItem.createMany({ data: data.items });
  await tx.orderStatusHistory.createMany({ data: data.history });
}
