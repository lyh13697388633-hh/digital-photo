-- 「联系充值」改造：
--   1) ai_setting 增加 recharge_contact 一列（App 弹窗原文显示，NULL/空白 = 隐藏入口）。
--   2) 下线「客服工单」：菜单与按钮权限是 bootstrap 写进库的数据，不是表结构，所以这里删行。
--      ai_ticket / ai_ticket_message 两张表和历史数据保留不动，功能已经从代码里删除。
-- 中文必须先声明连接字符集，否则某些客户端按 latin1 解释会存成乱码。
SET NAMES utf8mb4;

-- 可重入：这条迁移曾经跑到一半失败过（列已加、菜单没删），重跑不能再撞一次 Duplicate column。
SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ai_setting' AND COLUMN_NAME = 'recharge_contact'
);
SET @ddl := IF(@col_exists = 0, 'ALTER TABLE `ai_setting` ADD COLUMN `recharge_contact` TEXT NULL', 'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- sys_menu 的 parent_id 外键是 RESTRICT，所以必须先删「回复工单」按钮行，再删它爹「客服工单」菜单行。
DELETE rm FROM sys_role_menu rm
JOIN sys_menu m ON rm.menuId = m.id
WHERE m.perms IN ('ai:ticket:reply', 'ai:ticket:list') OR m.path = '/admin/ai/tickets';

DELETE FROM sys_menu WHERE perms = 'ai:ticket:reply';

DELETE FROM sys_menu WHERE path = '/admin/ai/tickets' OR perms = 'ai:ticket:list';
