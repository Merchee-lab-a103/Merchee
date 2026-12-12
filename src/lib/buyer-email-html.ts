/**
 * HTML email pembeli, mengikuti desain Figma 28e–28h. Pakai tabel dan style inline
 * karena banyak aplikasi email tidak membaca CSS dari <style>.
 */

const color = {
  page: "#f4f7ff",
  card: "#ffffff",
  text: "#0b1b3f",
  secondary: "#3d4b6b",
  muted: "#4a5878",
  border: "#dde5f6",
  primary: "#2f5ce8",
  accent: "#eaf0ff",
  danger: "#b42318",
  dangerTint: "#fdecea",
};
const font = "Manrope, 'Segoe UI', Arial, sans-serif";

export type EmailLine = { name: string; amount?: number; items: string[] };

export type BuyerEmailContent = {
  /** Teks pratinjau di daftar inbox. */
  preheader: string;
  title: string;
  line: string;
  /** Kotak di atas ringkasan: alasan ditolak (merah) atau info pengambilan (biru). */
  box?:
    | { tone: "danger"; label: string; text: string }
    | { tone: "info"; rows: [string, string][] };
  summary: { lines: EmailLine[]; total: number };
  button: { label: string; url: string };
  footer: string;
  logoUrl: string;
};

export function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const rupiah = (value: number) => `Rp${value.toLocaleString("id-ID")}`;

function row(left: string, right: string, style: string) {
  return `<tr><td style="${style}">${left}</td><td align="right" style="${style};white-space:nowrap">${right}</td></tr>`;
}

function infoBox(box: NonNullable<BuyerEmailContent["box"]>) {
  if (box.tone === "danger")
    return `<tr><td style="padding:0 0 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${color.dangerTint};border-radius:12px"><tr><td style="padding:14px 18px;font:400 14px/20px ${font};color:${color.text}"><div style="font-weight:700;color:${color.danger};margin-bottom:4px">${escapeHtml(box.label)}</div>${escapeHtml(box.text)}</td></tr></table></td></tr>`;
  const rows = box.rows
    .map(([label, value]) =>
      row(
        escapeHtml(label),
        escapeHtml(value),
        `padding:3px 0;font:600 14px/20px ${font};color:${color.text}`,
      ),
    )
    .join("");
  return `<tr><td style="padding:0 0 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${color.accent};border-radius:12px"><tr><td style="padding:12px 18px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table></td></tr></table></td></tr>`;
}

function summary({ lines, total }: BuyerEmailContent["summary"]) {
  const body = lines
    .map((line) => {
      const head = row(
        escapeHtml(line.name),
        line.amount === undefined ? "" : rupiah(line.amount),
        `padding:4px 0 2px;font:700 14px/20px ${font};color:${color.text}`,
      );
      const items = line.items
        .map(
          (item) =>
            `<tr><td colspan="2" style="padding:2px 0 2px 2px;font:400 14px/20px ${font};color:${color.secondary}">&bull;&nbsp; ${escapeHtml(item)}</td></tr>`,
        )
        .join("");
      return head + items;
    })
    .join("");
  const totalRow = row(
    "Total",
    rupiah(total),
    `padding:8px 0 0;border-top:1px solid ${color.border};font:700 14px/20px ${font};color:${color.text}`,
  );
  return `<tr><td style="padding:0 0 20px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${color.page};border-radius:12px"><tr><td style="padding:14px 18px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${body}<tr><td colspan="2" style="height:8px"></td></tr>${totalRow}</table></td></tr></table></td></tr>`;
}

export function renderBuyerEmail(content: BuyerEmailContent) {
  const button = `<tr><td style="padding:0 0 18px"><a href="${escapeHtml(content.button.url)}" style="display:block;background:${color.primary};color:#ffffff;text-align:center;text-decoration:none;border-radius:999px;padding:15px 20px;font:700 16px/22px ${font}">${escapeHtml(content.button.label)}</a></td></tr>`;
  return `<!doctype html>
<html lang="id">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(content.title)}</title></head>
<body style="margin:0;padding:0;background:${color.page}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(content.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${color.page}">
<tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:536px;background:${color.card};border:1px solid ${color.border};border-radius:20px">
<tr><td style="padding:28px 28px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td style="padding:0 0 18px"><img src="${escapeHtml(content.logoUrl)}" width="28" height="28" alt="" style="vertical-align:middle;border-radius:6px;border:0">&nbsp;<span style="vertical-align:middle;font:800 20px/28px ${font};color:${color.text}">Merchee</span></td></tr>
<tr><td style="padding:0 0 12px;font:800 26px/32px ${font};color:${color.text};letter-spacing:-0.5px">${escapeHtml(content.title)}</td></tr>
<tr><td style="padding:0 0 18px;font:400 16px/24px ${font};color:${color.text}">${escapeHtml(content.line)}</td></tr>
${content.box ? infoBox(content.box) : ""}
${summary(content.summary)}
${button}
<tr><td style="padding:0 0 20px;font:400 13px/20px ${font};color:${color.muted}">${escapeHtml(content.footer)}</td></tr>
</table>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
