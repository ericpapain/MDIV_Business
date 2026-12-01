-- ==============================================================================
-- ROLLBACK MIGRATION 002 : RETOUR ARRIÈRE PROPRE ET NON DESTRUCTIF
-- Supprime uniquement les structures ajoutées par la migration 002.
-- NE TOUCHE PAS aux données historiques (admins, events, event_attendees, companies...).
-- ==============================================================================

SET @dbname = DATABASE();

-- 1. Suppression sécurisée de la FK et de l'index ajoutés sur events
SET @fk_exists = (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'events' AND CONSTRAINT_NAME = 'fk_events_organization');
SET @query = IF(@fk_exists > 0, 'ALTER TABLE `events` DROP FOREIGN KEY `fk_events_organization`', 'SELECT 1');
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @idx_exists = (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'events' AND INDEX_NAME = 'idx_events_org_pub');
SET @query = IF(@idx_exists > 0, 'ALTER TABLE `events` DROP INDEX `idx_events_org_pub`', 'SELECT 1');
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. Suppression des colonnes ajoutées sur events et event_attendees
SET @col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'events' AND COLUMN_NAME = 'organization_id');
SET @query = IF(@col_exists > 0, 'ALTER TABLE `events` DROP COLUMN `organization_id`', 'SELECT 1');
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'events' AND COLUMN_NAME = 'created_by_user_id');
SET @query = IF(@col_exists > 0, 'ALTER TABLE `events` DROP COLUMN `created_by_user_id`', 'SELECT 1');
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'events' AND COLUMN_NAME = 'publication_status');
SET @query = IF(@col_exists > 0, 'ALTER TABLE `events` DROP COLUMN `publication_status`', 'SELECT 1');
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'event_attendees' AND COLUMN_NAME = 'organization_id');
SET @query = IF(@col_exists > 0, 'ALTER TABLE `event_attendees` DROP COLUMN `organization_id`', 'SELECT 1');
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. Suppression dans l'ordre des dépendances des nouvelles tables 002 uniquement
DROP TABLE IF EXISTS `security_audit_logs`;
DROP TABLE IF EXISTS `hero_media_slides`;
DROP TABLE IF EXISTS `organization_event_permissions`;
DROP TABLE IF EXISTS `organization_permissions`;
DROP TABLE IF EXISTS `permissions`;
DROP TABLE IF EXISTS `organization_users`;
DROP TABLE IF EXISTS `organizations`;
