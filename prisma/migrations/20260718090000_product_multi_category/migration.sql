-- Preserve every existing product/category binding while moving to a many-to-many model.
CREATE TABLE `ProductCategory` (
    `productId` VARCHAR(191) NOT NULL,
    `categoryId` VARCHAR(191) NOT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,

    INDEX `ProductCategory_categoryId_sortOrder_idx`(`categoryId`, `sortOrder`),
    PRIMARY KEY (`productId`, `categoryId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Category` ADD COLUMN `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3);

INSERT INTO `ProductCategory` (`productId`, `categoryId`, `sortOrder`)
SELECT `id`, `categoryId`, `sortOrder` FROM `Product`;

ALTER TABLE `Product` DROP FOREIGN KEY `Product_categoryId_fkey`;
DROP INDEX `Product_categoryId_sortOrder_idx` ON `Product`;
ALTER TABLE `Product` DROP COLUMN `categoryId`, DROP COLUMN `sortOrder`;

ALTER TABLE `ProductCategory`
  ADD CONSTRAINT `ProductCategory_productId_fkey`
  FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `ProductCategory`
  ADD CONSTRAINT `ProductCategory_categoryId_fkey`
  FOREIGN KEY (`categoryId`) REFERENCES `Category`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
