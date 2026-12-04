-- AI 全局参数表 + 侧栏入口。
-- 菜单是数据不是表结构，老库要靠这段补页面，全新库由 bootstrapSystem 自己建，
-- 所以父级查不到 /admin/ai 时整段自然跳过，不会两边各建一份。
-- 中文菜单名必须先声明连接字符集，否则在某些客户端下按 latin1 解释会存成乱码。
SET NAMES utf8mb4;

-- CreateTable
CREATE TABLE `ai_setting` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `free_quota` INTEGER NULL,
    `require_provisioned` BOOLEAN NULL,
    `ip_daily_limit` INTEGER NULL,
    `global_daily_limit` INTEGER NULL,
    `model_t2i` VARCHAR(80) NULL,
    `model_i2i` VARCHAR(80) NULL,
    `updated_by` VARCHAR(64) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO sys_menu (parent_id, name, type, path, component, perms, icon, order_num, visible, status, created_at, updated_at)
SELECT p.id, 'AI 参数', 'MENU', '/admin/ai/settings', 'admin/ai/settings/page', 'ai:setting:list', NULL, 3, 1, 'ACTIVE', NOW(3), NOW(3)
FROM (SELECT id FROM sys_menu WHERE path = '/admin/ai' AND type = 'DIRECTORY' LIMIT 1) AS p
WHERE NOT EXISTS (SELECT 1 FROM (SELECT id FROM sys_menu WHERE path = '/admin/ai/settings') AS existing);

INSERT INTO sys_menu (parent_id, name, type, path, component, perms, icon, order_num, visible, status, created_at, updated_at)
SELECT p.id, '修改全局参数', 'BUTTON', NULL, NULL, 'ai:setting:update', NULL, 99, 0, 'ACTIVE', NOW(3), NOW(3)
FROM (SELECT id FROM sys_menu WHERE path = '/admin/ai/settings' LIMIT 1) AS p
WHERE NOT EXISTS (SELECT 1 FROM (SELECT perms FROM sys_menu WHERE perms = 'ai:setting:update') AS existing);

-- 挂到超级管理员角色，否则侧栏不会出现（侧栏读角色菜单，isAdmin 只豁免权限判断）。
INSERT INTO sys_role_menu (roleId, menuId)
SELECT r.id, m.id
FROM sys_role r
JOIN sys_menu m
    ON m.path = '/admin/ai/settings'
    OR m.perms = 'ai:setting:update'
WHERE r.code = 'admin'
  AND NOT EXISTS (
      SELECT 1 FROM (SELECT roleId, menuId FROM sys_role_menu) AS rm WHERE rm.roleId = r.id AND rm.menuId = m.id
  );
