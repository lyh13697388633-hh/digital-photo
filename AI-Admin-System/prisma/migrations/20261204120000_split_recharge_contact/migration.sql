-- 「充值联系方式」改成两段式：先选联系方式（下拉固定值），再填具体号码/账号。
-- 上一版的 recharge_contact 单列是今天才加的，任何环境都还没填过值，直接删掉不留历史。
SET NAMES utf8mb4;

ALTER TABLE `ai_setting` DROP COLUMN `recharge_contact`;

ALTER TABLE `ai_setting` ADD COLUMN `recharge_contact_kind` VARCHAR(20) NULL;

ALTER TABLE `ai_setting` ADD COLUMN `recharge_contact_value` VARCHAR(100) NULL;
