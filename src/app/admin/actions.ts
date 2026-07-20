"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const shopSchema = z.object({
  name: z.string().trim().min(1).max(80),
  intro: z.string().trim().max(500).default(""),
  avatarUrl: z.string().trim().max(500).nullable().optional(),
  bannerUrl: z.string().trim().max(500).nullable().optional(),
  themeColor: colorSchema.default("#22c55e"),
  minOrderFen: z.number().int().min(0).max(10_000_000),
  manualClosed: z.boolean().default(false),
  closedMessage: z.string().trim().min(1).max(120).default("店铺休息中"),
});
const hourSchema = z.object({
  weekday: z.number().int().min(0).max(6),
  enabled: z.boolean(),
  startMinute: z.number().int().min(0).max(1439),
  endMinute: z.number().int().min(0).max(1439),
});
const promotionSchema = z.object({
  id: z.string().optional(),
  thresholdFen: z.number().int().positive(),
  discountFen: z.number().int().positive(),
  enabled: z.boolean(),
  sortOrder: z.number().int(),
}).refine((value) => value.discountFen <= value.thresholdFen, "减免金额不能大于门槛");
const categorySchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(50),
  enabled: z.boolean(),
});
const optionItemSchema = z.object({
  name: z.string().trim().min(1).max(50),
  priceDeltaFen: z.number().int().min(0).max(10_000_000),
  isDefault: z.boolean(),
  enabled: z.boolean(),
  sortOrder: z.number().int(),
});
const optionGroupSchema = z.object({
  name: z.string().trim().min(1).max(50),
  required: z.boolean(),
  selectionType: z.enum(["SINGLE", "MULTIPLE"]),
  minSelect: z.number().int().min(0),
  maxSelect: z.number().int().min(1),
  sortOrder: z.number().int(),
  items: z.array(optionItemSchema).min(1),
}).superRefine((group, context) => {
  if (group.minSelect > group.maxSelect || group.maxSelect > group.items.length) {
    context.addIssue({ code: "custom", message: "规格选择数量设置无效" });
  }
  if (group.selectionType === "SINGLE" && group.maxSelect !== 1) {
    context.addIssue({ code: "custom", message: "单选规格最多只能选择 1 项" });
  }
});
const productSchema = z.object({
  id: z.string().optional(),
  categoryIds: z.array(z.string().min(1)).min(1).transform((ids) => [...new Set(ids)]),
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(1000).default(""),
  basePriceFen: z.number().int().min(0).max(10_000_000),
  imageUrl: z.string().trim().max(500).nullable().optional(),
  enabled: z.boolean(),
  optionGroups: z.array(optionGroupSchema),
});

function refreshAll() {
  revalidatePath("/");
  revalidatePath("/admin");
}

export type ActionResult = { ok: true } | { ok: false; message: string };
function failure(error: unknown): ActionResult {
  if (error instanceof z.ZodError) return { ok: false, message: error.issues[0]?.message ?? "输入有误" };
  return { ok: false, message: error instanceof Error ? error.message : "操作失败" };
}

export async function initializeShop(input: unknown): Promise<ActionResult> {
  try {
    const data = z.object({ shop: shopSchema, hours: z.array(hourSchema).length(7) }).parse(input);
    if (await prisma.shop.findUnique({ where: { id: 1 } })) return { ok: false, message: "店铺已经初始化" };
    await prisma.shop.create({
      data: {
        id: 1,
        ...data.shop,
        avatarUrl: data.shop.avatarUrl || null,
        bannerUrl: data.shop.bannerUrl || null,
        hours: { create: data.hours },
      },
    });
    refreshAll();
    return { ok: true };
  } catch (error) { return failure(error); }
}

export async function saveShop(input: unknown): Promise<ActionResult> {
  try {
    const data = shopSchema.parse(input);
    await prisma.shop.update({ where: { id: 1 }, data: { ...data, avatarUrl: data.avatarUrl || null, bannerUrl: data.bannerUrl || null } });
    refreshAll();
    return { ok: true };
  } catch (error) { return failure(error); }
}

export async function saveHours(input: unknown): Promise<ActionResult> {
  try {
    const hours = z.array(hourSchema).length(7).parse(input);
    await prisma.$transaction(hours.map((hour) => prisma.businessHour.upsert({
      where: { shopId_weekday: { shopId: 1, weekday: hour.weekday } },
      create: { shopId: 1, ...hour },
      update: hour,
    })));
    refreshAll();
    return { ok: true };
  } catch (error) { return failure(error); }
}

export async function savePromotions(input: unknown): Promise<ActionResult> {
  try {
    const promotions = z.array(promotionSchema).parse(input);
    await prisma.$transaction(async (tx) => {
      await tx.promotion.deleteMany({ where: { shopId: 1 } });
      if (promotions.length) await tx.promotion.createMany({ data: promotions.map((item) => ({ thresholdFen: item.thresholdFen, discountFen: item.discountFen, enabled: item.enabled, sortOrder: item.sortOrder, shopId: 1 })) });
    });
    refreshAll();
    return { ok: true };
  } catch (error) { return failure(error); }
}

export async function saveCategory(input: unknown): Promise<ActionResult> {
  try {
    const data = categorySchema.parse(input);
    if (data.id) {
      await prisma.category.update({ where: { id: data.id }, data: { name: data.name, enabled: data.enabled } });
    } else {
      const maximum = await prisma.category.aggregate({ where: { shopId: 1 }, _max: { sortOrder: true } });
      await prisma.category.create({ data: { shopId: 1, name: data.name, sortOrder: (maximum._max.sortOrder ?? -1) + 1, enabled: data.enabled } });
    }
    refreshAll();
    return { ok: true };
  } catch (error) { return failure(error); }
}

export async function deleteCategory(id: string): Promise<ActionResult> {
  try {
    const categoryId = z.string().min(1).parse(id);
    await prisma.$transaction(async (tx) => {
      const links = await tx.productCategory.findMany({ where: { categoryId }, select: { productId: true } });
      await tx.category.delete({ where: { id: categoryId } });
      for (const link of links) {
        const remaining = await tx.productCategory.count({ where: { productId: link.productId } });
        if (remaining === 0) await tx.product.delete({ where: { id: link.productId } });
      }
    });
    refreshAll();
    return { ok: true };
  } catch (error) { return failure(error); }
}

export async function saveProduct(input: unknown): Promise<ActionResult> {
  try {
    const data = productSchema.parse(input);
    await prisma.$transaction(async (tx) => {
      const base = { name: data.name, description: data.description, basePriceFen: data.basePriceFen, imageUrl: data.imageUrl || null, enabled: data.enabled };
      const product = data.id
        ? await tx.product.update({ where: { id: data.id }, data: base })
        : await tx.product.create({ data: base });
      const existingLinks = data.id
        ? await tx.productCategory.findMany({ where: { productId: product.id }, select: { categoryId: true } })
        : [];
      const existingCategoryIds = new Set(existingLinks.map((link) => link.categoryId));
      if (data.id) {
        await tx.productCategory.deleteMany({ where: { productId: product.id, categoryId: { notIn: data.categoryIds } } });
        await tx.optionGroup.deleteMany({ where: { productId: product.id } });
      }
      for (const categoryId of data.categoryIds.filter((id) => !existingCategoryIds.has(id))) {
        const maximum = await tx.productCategory.aggregate({ where: { categoryId }, _max: { sortOrder: true } });
        await tx.productCategory.create({ data: { productId: product.id, categoryId, sortOrder: (maximum._max.sortOrder ?? -1) + 1 } });
      }
      for (const group of data.optionGroups) {
        await tx.optionGroup.create({
          data: {
            productId: product.id, name: group.name, required: group.required, selectionType: group.selectionType,
            minSelect: group.minSelect, maxSelect: group.maxSelect, sortOrder: group.sortOrder,
            items: { create: group.items },
          },
        });
      }
    });
    refreshAll();
    return { ok: true };
  } catch (error) { return failure(error); }
}

export async function deleteProduct(id: string): Promise<ActionResult> {
  try {
    await prisma.product.delete({ where: { id: z.string().min(1).parse(id) } });
    refreshAll();
    return { ok: true };
  } catch (error) { return failure(error); }
}

export async function reorderCategories(ids: string[]): Promise<ActionResult> {
  try {
    const orderedIds = z.array(z.string().min(1)).parse(ids);
    const existing = await prisma.category.findMany({ where: { shopId: 1 }, select: { id: true } });
    if (existing.length !== orderedIds.length || existing.some((item) => !orderedIds.includes(item.id))) {
      return { ok: false, message: "分类列表已经变化，请刷新后重试" };
    }
    await prisma.$transaction(orderedIds.map((id, sortOrder) => prisma.category.update({ where: { id }, data: { sortOrder } })));
    refreshAll();
    return { ok: true };
  } catch (error) { return failure(error); }
}

export async function reorderProducts(categoryIdInput: string, productIdsInput: string[]): Promise<ActionResult> {
  try {
    const categoryId = z.string().min(1).parse(categoryIdInput);
    const productIds = z.array(z.string().min(1)).parse(productIdsInput);
    const existing = await prisma.productCategory.findMany({ where: { categoryId }, select: { productId: true } });
    if (existing.length !== productIds.length || existing.some((item) => !productIds.includes(item.productId))) {
      return { ok: false, message: "商品列表已经变化，请刷新后重试" };
    }
    await prisma.$transaction(productIds.map((productId, sortOrder) => prisma.productCategory.update({
      where: { productId_categoryId: { productId, categoryId } },
      data: { sortOrder },
    })));
    refreshAll();
    return { ok: true };
  } catch (error) { return failure(error); }
}
