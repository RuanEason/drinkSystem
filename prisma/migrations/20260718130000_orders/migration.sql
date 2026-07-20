-- CreateTable
CREATE TABLE `Order` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `shopId` INTEGER NOT NULL,
    `status` ENUM('PENDING_CONFIRMATION', 'PREPARING', 'READY_PENDING_PAYMENT', 'READY', 'COMPLETED') NOT NULL DEFAULT 'PENDING_CONFIRMATION',
    `idempotencyToken` VARCHAR(64) NOT NULL,
    `subtotalFen` INTEGER NOT NULL,
    `discountFen` INTEGER NOT NULL,
    `totalFen` INTEGER NOT NULL,
    `promotionThresholdFen` INTEGER NULL,
    `promotionDiscountFen` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `confirmedAt` DATETIME(3) NULL,
    `readyAt` DATETIME(3) NULL,
    `paidAt` DATETIME(3) NULL,
    `completedAt` DATETIME(3) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Order_idempotencyToken_key`(`idempotencyToken`),
    INDEX `Order_shopId_status_createdAt_idx`(`shopId`, `status`, `createdAt`),
    INDEX `Order_shopId_completedAt_idx`(`shopId`, `completedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `OrderItem` (
    `id` VARCHAR(191) NOT NULL,
    `orderId` INTEGER NOT NULL,
    `productId` VARCHAR(191) NOT NULL,
    `productName` VARCHAR(100) NOT NULL,
    `imageUrl` VARCHAR(500) NULL,
    `optionsText` VARCHAR(500) NOT NULL DEFAULT '',
    `basePriceFen` INTEGER NOT NULL,
    `unitPriceFen` INTEGER NOT NULL,
    `quantity` INTEGER NOT NULL,
    `lineTotalFen` INTEGER NOT NULL,

    INDEX `OrderItem_orderId_idx`(`orderId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Order` ADD CONSTRAINT `Order_shopId_fkey` FOREIGN KEY (`shopId`) REFERENCES `Shop`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderItem` ADD CONSTRAINT `OrderItem_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
