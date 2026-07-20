import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
const filenamePattern = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;
const contentTypes: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

export async function GET(_request: Request, context: { params: Promise<{ filename: string }> }) {
  const { filename } = await context.params;
  if (!filenamePattern.test(filename)) return new NextResponse("Not found", { status: 404 });
  try {
    const bytes = await readFile(path.join(process.cwd(), "uploads", filename));
    const extension = filename.split(".").pop() ?? "jpg";
    return new NextResponse(new Uint8Array(bytes), {
      headers: { "Content-Type": contentTypes[extension], "Cache-Control": "public, max-age=31536000, immutable" },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
