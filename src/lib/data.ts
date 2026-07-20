import "server-only";

import { prisma } from "@/lib/prisma";
import type { ProductDTO, StorefrontDTO } from "@/lib/types";

export async function getStorefront(): Promise<StorefrontDTO | null> {
  const shop = await prisma.shop.findUnique({
    where: { id: 1 },
    include: {
      hours: { orderBy: { weekday: "asc" } },
      promotions: { orderBy: [{ sortOrder: "asc" }, { thresholdFen: "asc" }] },
      categories: {
        orderBy: { sortOrder: "asc" },
        include: {
          productLinks: {
            orderBy: [{ sortOrder: "asc" }, { product: { createdAt: "asc" } }],
            include: {
              product: {
                include: {
                  categories: { select: { categoryId: true } },
                  optionGroups: {
                    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
                    include: { items: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }] } },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!shop) return null;

  const mapProduct = (link: typeof shop.categories[number]["productLinks"][number]): ProductDTO => ({
    id: link.product.id,
    categoryId: link.categoryId,
    categoryIds: link.product.categories.map((category) => category.categoryId),
    name: link.product.name,
    description: link.product.description,
    basePriceFen: link.product.basePriceFen,
    imageUrl: link.product.imageUrl,
    sortOrder: link.sortOrder,
    enabled: link.product.enabled,
    optionGroups: link.product.optionGroups.map((group) => ({
      ...group,
      selectionType: group.selectionType as "SINGLE" | "MULTIPLE",
      items: group.items,
    })),
  });

  return {
    shop: { id: shop.id, name: shop.name, intro: shop.intro, avatarUrl: shop.avatarUrl, bannerUrl: shop.bannerUrl, themeColor: shop.themeColor, minOrderFen: shop.minOrderFen, manualClosed: shop.manualClosed, closedMessage: shop.closedMessage },
    hours: shop.hours,
    categories: shop.categories.map((category) => ({
      id: category.id,
      name: category.name,
      sortOrder: category.sortOrder,
      enabled: category.enabled,
      products: category.productLinks.map(mapProduct),
    })),
    promotions: shop.promotions,
  };
}
