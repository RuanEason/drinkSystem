import { handleV2PayNotify } from "@/lib/payment-service";

export const dynamic = "force-dynamic";

async function readParams(request: Request) {
  if (request.method === "GET") return Object.fromEntries(new URL(request.url).searchParams.entries());

  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    return Object.fromEntries([...form.entries()].filter(([, value]) => typeof value === "string")) as Record<string, string>;
  }
  if (contentType.includes("application/json")) {
    const body = await request.json() as Record<string, unknown>;
    return Object.fromEntries(Object.entries(body).filter(([, value]) => typeof value === "string").map(([name, value]) => [name, String(value)]));
  }
  return Object.fromEntries(new URLSearchParams(await request.text()).entries());
}

async function notify(request: Request) {
  try {
    const ok = await handleV2PayNotify(await readParams(request));
    return new Response(ok ? "success" : "fail", { headers: { "content-type": "text/plain; charset=utf-8" }, status: ok ? 200 : 400 });
  } catch (error) {
    console.error("V2Pay 异步通知处理失败", error);
    return new Response("fail", { headers: { "content-type": "text/plain; charset=utf-8" }, status: 500 });
  }
}

export async function GET(request: Request) { return notify(request); }
export async function POST(request: Request) { return notify(request); }
