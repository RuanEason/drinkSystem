export type PaymentQr = { kind: "image" | "payload"; value: string };

export type PaymentInfoDisplay = {
  qr: PaymentQr | null;
  messages: string[];
  fields: Array<{ label: string; value: string }>;
};

const expiryTimestampKeyPattern = /(?:expire|expires|expiry)[_-]?(?:at[_-]?)?timestamp/i;
const expiryDateKeyPattern = /^(?:expire|expires|expiry)[_-]?(?:at|time|date)?$/i;
const expiryDurationKeyPattern = /(?:valid|expire|expires|expiry|ttl).*(?:second|seconds|minute|minutes|millisecond|milliseconds|ms)|expires?[_-]?in/i;

function parseEpoch(value: unknown): Date | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value < 10_000_000_000 ? value * 1000 : value);
  }
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return null;
  if (/^\d+(?:\.\d+)?$/.test(text)) return parseEpoch(Number(text));
  const parsed = Date.parse(text.replace(" ", "T"));
  return Number.isNaN(parsed) ? null : new Date(parsed);
}

function parseDurationSeconds(value: unknown, key: string): number | null {
  const numeric = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const normalized = key.toLowerCase();
  if (normalized.includes("millisecond") || normalized.endsWith("ms")) return numeric / 1000;
  if (normalized.includes("minute")) return numeric * 60;
  return numeric;
}

export function getPaymentExpiry(value: unknown, createdAt: Date | string | number | null = null): Date | null {
  let absolute: Date | null = null;
  let durationSeconds: number | null = null;
  const seen = new Set<unknown>();

  const visit = (current: unknown, key = "") => {
    if (current === null || current === undefined) return;
    if (typeof current === "object") {
      if (seen.has(current)) return;
      seen.add(current);
    }
    if (expiryTimestampKeyPattern.test(key)) {
      absolute ??= parseEpoch(current);
      return;
    }
    if (expiryDateKeyPattern.test(key)) {
      absolute ??= parseEpoch(current);
      return;
    }
    if (expiryDurationKeyPattern.test(key)) {
      durationSeconds ??= parseDurationSeconds(current, key);
    }
    if (Array.isArray(current)) {
      current.forEach((item) => visit(item, key));
    } else if (isRecord(current)) {
      Object.entries(current).forEach(([entryKey, entryValue]) => visit(entryValue, entryKey));
    }
  };

  visit(value);
  if (absolute) return absolute;
  if (durationSeconds === null || createdAt === null) return null;
  const created = createdAt instanceof Date ? createdAt : new Date(createdAt);
  if (Number.isNaN(created.getTime())) return null;
  return new Date(created.getTime() + durationSeconds * 1000);
}

const qrKeyPattern = /(?:qr|qrcode|code[_-]?url|pay[_-]?url|payment[_-]?url)/i;
const qrValueKeyPattern = /^(?:data|value|url|code|payload|content)$/i;
const imageKeyPattern = /(?:image|img|qr[_-]?image|qrcode[_-]?image)/i;
const messageKeyPattern = /(?:message|msg|text|content|description|desc|notice|tip|instruction|sms|phone|account|amount|title|data)/i;
const hiddenKeyPattern = /^(type|kind|format|success|status)$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isImageSource(value: string) {
  return /^data:image\//i.test(value) || /^https?:\/\/\S+\.(?:png|jpe?g|gif|webp|svg)(?:[?#].*)?$/i.test(value);
}

function readableLabel(key: string) {
  const labels: Record<string, string> = {
    account: "收款账号",
    amount: "收款金额",
    code: "支付码",
    content: "支付说明",
    description: "说明",
    message: "支付提示",
    msg: "支付提示",
    phone: "手机号",
    sms: "短信转发",
    text: "支付说明",
    title: "提示",
  };
  const normalized = key.replace(/[-\s]/g, "_").toLowerCase();
  if (labels[normalized]) return labels[normalized];
  return key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ");
}

function addUnique(items: string[], value: string) {
  const normalized = value.trim();
  if (normalized && !items.includes(normalized)) items.push(normalized);
}

export function parsePaymentInfo(value: unknown): PaymentInfoDisplay {
  const result: PaymentInfoDisplay = { qr: null, messages: [], fields: [] };
  const seen = new Set<unknown>();

  const addQr = (candidate: string, imageHint = false) => {
    if (!result.qr && candidate.trim()) {
      const value = candidate.trim();
      result.qr = { kind: imageHint || isImageSource(value) ? "image" : "payload", value };
    }
  };

  const visit = (current: unknown, key = "", qrContext = false): void => {
    if (current === null || current === undefined) return;
    if (typeof current === "object") {
      if (seen.has(current)) return;
      seen.add(current);
    }

    if (typeof current === "string") {
      const text = current.trim();
      if (!text) return;

      if (/^[\[{]/.test(text)) {
        try {
          visit(JSON.parse(text) as unknown, key, qrContext);
          return;
        } catch {
          // The provider may use a string beginning with a brace as regular text.
        }
      }
      if (qrContext || qrKeyPattern.test(key)) {
        addQr(text, imageKeyPattern.test(key));
      } else if (!key || messageKeyPattern.test(key)) {
        addUnique(result.messages, text);
      } else if (!hiddenKeyPattern.test(key)) {
        const existing = result.fields.find((field) => field.label === readableLabel(key));
        if (!existing) result.fields.push({ label: readableLabel(key), value: text });
      }
      return;
    }

    if (typeof current === "number" || typeof current === "boolean") {
      if (!hiddenKeyPattern.test(key)) {
        result.fields.push({ label: readableLabel(key), value: String(current) });
      }
      return;
    }

    if (Array.isArray(current)) {
      current.forEach((item) => visit(item, key, qrContext || qrKeyPattern.test(key)));
      return;
    }

    if (isRecord(current)) {
      const type = typeof current.type === "string" ? current.type : typeof current.kind === "string" ? current.kind : "";
      const objectQrContext = qrContext || qrKeyPattern.test(key) || /qr|code/i.test(type);
      Object.entries(current).forEach(([entryKey, entryValue]) => {
        if (!hiddenKeyPattern.test(entryKey)) visit(entryValue, entryKey, qrKeyPattern.test(entryKey) || (objectQrContext && qrValueKeyPattern.test(entryKey)));
      });
    }
  };

  visit(value);
  return result;
}
