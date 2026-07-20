-- AlterTable
ALTER TABLE `Order`
    ADD COLUMN `paymentPayType` VARCHAR(50) NULL,
    ADD COLUMN `paymentPayInfo` JSON NULL,
    ADD COLUMN `paymentTradeNo` VARCHAR(191) NULL,
    ADD COLUMN `paymentCreatedAt` DATETIME(3) NULL;
