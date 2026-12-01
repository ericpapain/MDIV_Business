-- ==============================================================================
-- MIGRATION 002 : ARCHITECTURE MULTI-ORGANISATIONS, RBAC GRANULAIRE,
--                 ISOLATION ÉVÉNEMENTS, JOURNAL D'AUDIT & HERO CMS DYNAMIQUE
-- CIBLE : MySQL 5.7+ / 8.0 / MariaDB 10.x (OVH / phpMyAdmin)
-- PRINCIPE : 100% Idempotente, NON DESTRUCTIVE (zéro perte de données)
-- PRÉREQUIS : Effectuer une sauvegarde mysqldump complète avant exécution.
-- ==============================================================================

SET @dbname = DATABASE();

-- ------------------------------------------------------------------------------
-- 1. TABLE DES ORGANISATIONS (MDIV Network id=1 + Organisations Business)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `organizations` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `slug` VARCHAR(120) NOT NULL UNIQUE,
  `name` VARCHAR(255) NOT NULL,
  `org_type` VARCHAR(100) NOT NULL DEFAULT 'Entreprise',
  `logo_url` VARCHAR(500) NULL DEFAULT NULL,
  `description` TEXT NULL,
  `address` TEXT NULL,
  `country` VARCHAR(100) NOT NULL DEFAULT 'France',
  `phone` VARCHAR(50) NULL DEFAULT NULL,
  `email` VARCHAR(255) NOT NULL,
  `contact_name` VARCHAR(255) NOT NULL DEFAULT '',
  `extra_info` TEXT NULL,
  `is_platform_owner` TINYINT(1) NOT NULL DEFAULT 0,
  `status` ENUM('active', 'suspended') NOT NULL DEFAULT 'active',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NULL DEFAULT NULL,
  INDEX `idx_org_status` (`status`),
  INDEX `idx_org_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Insertion idempotente de l'organisation propriétaire MDIV Network (id = 1)
INSERT INTO `organizations` (
  `id`, `slug`, `name`, `org_type`, `description`, `country`, `email`, `contact_name`, `is_platform_owner`, `status`
) VALUES (
  1, 'mdiv-network', 'MDIV Network', 'Administration Centrale',
  'Organisation propriétaire de la plateforme MDIV Network & BNE.',
  'France', 'direction@mdiv-network.com', 'Direction MDIV', 1, 'active'
) ON DUPLICATE KEY UPDATE
  `is_platform_owner` = 1;

-- ------------------------------------------------------------------------------
-- 2. TABLE DES UTILISATEURS BUSINESS PAR ORGANISATION (1 Organisation -> N Users)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `organization_users` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `organization_id` INT NOT NULL,
  `first_name` VARCHAR(100) NOT NULL,
  `last_name` VARCHAR(100) NOT NULL,
  `email` VARCHAR(255) NOT NULL UNIQUE,
  `phone` VARCHAR(50) NULL DEFAULT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('ORG_ADMIN', 'ORG_MANAGER', 'ORG_VIEWER') NOT NULL DEFAULT 'ORG_ADMIN',
  `must_change_password` TINYINT(1) NOT NULL DEFAULT 1,
  `status` ENUM('active', 'suspended') NOT NULL DEFAULT 'active',
  `reset_token` VARCHAR(255) NULL DEFAULT NULL,
  `reset_expires` DATETIME NULL DEFAULT NULL,
  `last_login_at` DATETIME NULL DEFAULT NULL,
  `created_by_admin_id` INT NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NULL DEFAULT NULL,
  INDEX `idx_org_user_org` (`organization_id`),
  INDEX `idx_org_user_status` (`status`),
  CONSTRAINT `fk_org_users_org`
    FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------------------------
-- 3. CATALOGUE DES PERMISSIONS (17 GÉNÉRALES + 8 MODULES ÉVÉNEMENTIELS)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `permissions` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `perm_key` VARCHAR(80) NOT NULL UNIQUE,
  `category` ENUM('general', 'event_module') NOT NULL DEFAULT 'general',
  `label` VARCHAR(150) NOT NULL,
  `description` VARCHAR(255) NULL DEFAULT NULL,
  `sort_order` INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `permissions` (`perm_key`, `category`, `label`, `sort_order`) VALUES
  ('overview', 'general', 'Vue d''ensemble', 1),
  ('blog', 'general', 'Blog & Actualités', 2),
  ('hero_news', 'general', 'Actualités Hero', 3),
  ('ai_settings', 'general', 'Modèles & Fournisseurs IA', 4),
  ('performance', 'general', 'Pilotage & Performance', 5),
  ('applications', 'general', 'Candidatures', 6),
  ('members', 'general', 'Membres', 7),
  ('partners', 'general', 'Partenaires', 8),
  ('ambassadors', 'general', 'Ambassadeurs', 9),
  ('videos', 'general', 'Vidéos', 10),
  ('events', 'general', 'Événements', 11),
  ('cafe_rencontre', 'general', 'Café Rencontre', 12),
  ('cafe_rencontre_requests', 'general', 'Demandes RDV Café', 13),
  ('sejours', 'general', 'Séjours', 14),
  ('reviews', 'general', 'Avis & Témoignages', 15),
  ('replays', 'general', 'Replays', 16),
  ('pricing', 'general', 'Tarification', 17),
  ('catalog', 'event_module', 'Catalogue', 101),
  ('custom_fields', 'event_module', 'Champs & Questions', 102),
  ('attendees_crm', 'event_module', 'Inscrits & CRM', 103),
  ('pitches', 'event_module', 'Pitchs Entreprises', 104),
  ('b2b_meetings', 'event_module', 'Rendez-vous B2B', 105),
  ('tombola', 'event_module', 'Tombolas', 106),
  ('live_regie', 'event_module', 'Régie LIVE (1080p)', 107),
  ('distribution_links', 'event_module', 'Diffusion & Liens', 108)
ON DUPLICATE KEY UPDATE `label` = VALUES(`label`), `sort_order` = VALUES(`sort_order`);

-- ------------------------------------------------------------------------------
-- 4. MATRICE DES PERMISSIONS GÉNÉRALES PAR ORGANISATION
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `organization_permissions` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `organization_id` INT NOT NULL,
  `permission_key` VARCHAR(80) NOT NULL,
  `can_view` TINYINT(1) NOT NULL DEFAULT 0,
  `can_create` TINYINT(1) NOT NULL DEFAULT 0,
  `can_edit` TINYINT(1) NOT NULL DEFAULT 0,
  `can_delete` TINYINT(1) NOT NULL DEFAULT 0,
  `can_export` TINYINT(1) NOT NULL DEFAULT 0,
  `updated_at` DATETIME NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uk_org_perm` (`organization_id`, `permission_key`),
  CONSTRAINT `fk_org_perms_org`
    FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_org_perms_key`
    FOREIGN KEY (`permission_key`) REFERENCES `permissions`(`perm_key`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------------------------
-- 5. MATRICE DES 8 PERMISSIONS MODULES ÉVÉNEMENTIELS PAR ORGANISATION
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `organization_event_permissions` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `organization_id` INT NOT NULL,
  `module_key` VARCHAR(80) NOT NULL,
  `can_view` TINYINT(1) NOT NULL DEFAULT 0,
  `can_create` TINYINT(1) NOT NULL DEFAULT 0,
  `can_edit` TINYINT(1) NOT NULL DEFAULT 0,
  `can_delete` TINYINT(1) NOT NULL DEFAULT 0,
  `can_export` TINYINT(1) NOT NULL DEFAULT 0,
  `updated_at` DATETIME NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uk_org_evt_perm` (`organization_id`, `module_key`),
  CONSTRAINT `fk_org_evt_perms_org`
    FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_org_evt_perms_key`
    FOREIGN KEY (`module_key`) REFERENCES `permissions`(`perm_key`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------------------------
-- 6. ENRICHISSEMENT NON DESTRUCTIF DE LA TABLE `events`
-- ------------------------------------------------------------------------------
SET @col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'events' AND COLUMN_NAME = 'organization_id');
SET @query = IF(@col_exists = 0, 'ALTER TABLE `events` ADD COLUMN `organization_id` INT NOT NULL DEFAULT 1', 'SELECT 1');
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'events' AND COLUMN_NAME = 'created_by_user_id');
SET @query = IF(@col_exists = 0, 'ALTER TABLE `events` ADD COLUMN `created_by_user_id` INT NULL DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'events' AND COLUMN_NAME = 'publication_status');
SET @query = IF(@col_exists = 0, 'ALTER TABLE `events` ADD COLUMN `publication_status` VARCHAR(30) NOT NULL DEFAULT ''published''', 'SELECT 1');
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'events' AND COLUMN_NAME = 'updated_at');
SET @query = IF(@col_exists = 0, 'ALTER TABLE `events` ADD COLUMN `updated_at` DATETIME NULL DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Backfill explicite : tous les anciens événements MDIV restent rattachés à MDIV Network (id=1)
UPDATE `events` SET `organization_id` = 1 WHERE `organization_id` IS NULL OR `organization_id` = 0;
UPDATE `events` SET `publication_status` = 'archived' WHERE `status` = 'archived' AND `publication_status` = 'published';

-- Index d'isolation multi-organisations sur events
SET @idx_exists = (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'events' AND INDEX_NAME = 'idx_events_org_pub');
SET @query = IF(@idx_exists = 0, 'ALTER TABLE `events` ADD INDEX `idx_events_org_pub` (`organization_id`, `publication_status`)', 'SELECT 1');
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Clé étrangère events.organization_id -> organizations.id
SET @fk_exists = (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'events' AND CONSTRAINT_NAME = 'fk_events_organization');
SET @query = IF(@fk_exists = 0, 'ALTER TABLE `events` ADD CONSTRAINT `fk_events_organization` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE', 'SELECT 1');
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Ajout conditionnel de organization_id sur event_attendees pour cloisonnement CRM rapide
SET @col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'event_attendees' AND COLUMN_NAME = 'organization_id');
SET @query = IF(@col_exists = 0, 'ALTER TABLE `event_attendees` ADD COLUMN `organization_id` INT NOT NULL DEFAULT 1', 'SELECT 1');
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE `event_attendees` ea
INNER JOIN `events` e ON e.id = ea.event_id
SET ea.organization_id = e.organization_id
WHERE ea.organization_id != e.organization_id;

-- ------------------------------------------------------------------------------
-- 7. TABLE CMS DU DIAPORAMA HERO DYNAMIQUE (IMAGES & VIDÉOS DES GALERIES)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `hero_media_slides` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `event_id` INT NULL DEFAULT NULL,
  `source_type` ENUM('event', 'sejour', 'replay_gallery', 'custom') NOT NULL DEFAULT 'replay_gallery',
  `source_label` VARCHAR(255) NULL DEFAULT NULL,
  `media_type` ENUM('image', 'video') NOT NULL DEFAULT 'image',
  `media_url` VARCHAR(500) NOT NULL,
  `poster_url` VARCHAR(500) NULL DEFAULT NULL,
  `alt_text` VARCHAR(255) NULL DEFAULT NULL,
  `caption` VARCHAR(500) NULL DEFAULT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `duration_ms` INT NOT NULL DEFAULT 6000,
  `transition_type` ENUM('crossfade', 'zoom_in', 'zoom_out', 'slide_horizontal', 'perspective') NOT NULL DEFAULT 'crossfade',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `status` ENUM('published', 'draft') NOT NULL DEFAULT 'published',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NULL DEFAULT NULL,
  INDEX `idx_hero_media_active_order` (`is_active`, `status`, `sort_order`),
  INDEX `idx_hero_media_event` (`event_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------------------------
-- 8. TABLE DE JOURNALISATION DES ACTIONS SENSIBLES (AUDIT TRAIL SÉCURITÉ)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `security_audit_logs` (
  `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
  `actor_type` ENUM('mdiv_admin', 'business_user', 'system') NOT NULL,
  `actor_id` INT NULL DEFAULT NULL,
  `actor_email` VARCHAR(255) NULL DEFAULT NULL,
  `organization_id` INT NULL DEFAULT NULL,
  `action` VARCHAR(100) NOT NULL,
  `resource_type` VARCHAR(80) NOT NULL,
  `resource_id` VARCHAR(80) NULL DEFAULT NULL,
  `details_json` TEXT NULL,
  `ip_address` VARCHAR(64) NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_audit_org_date` (`organization_id`, `created_at`),
  INDEX `idx_audit_action` (`action`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
