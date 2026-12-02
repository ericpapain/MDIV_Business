<?php
// public/api/rbac.php
// Couche centrale RBAC, Isolation Multi-Organisations & Audit Trail (Production MySQL / PHP)

require_once __DIR__ . '/config.php';

const MDIV_GENERAL_PERMISSIONS = [
    'overview' => "Vue d'ensemble",
    'blog' => "Blog & Actualités",
    'hero_news' => "Actualités Hero",
    'ai_settings' => "Modèles & Fournisseurs IA",
    'performance' => "Pilotage & Performance",
    'applications' => "Candidatures",
    'members' => "Membres",
    'partners' => "Partenaires",
    'ambassadors' => "Ambassadeurs",
    'videos' => "Vidéos",
    'events' => "Événements",
    'cafe_rencontre' => "Café Rencontre",
    'cafe_rencontre_requests' => "Demandes RDV Café",
    'sejours' => "Séjours",
    'reviews' => "Avis & Témoignages",
    'replays' => "Replays",
    'pricing' => "Tarification",
];

const MDIV_EVENT_MODULES = [
    'catalog' => "Catalogue",
    'custom_fields' => "Champs & Questions",
    'attendees_crm' => "Inscrits & CRM",
    'pitches' => "Pitchs Entreprises",
    'b2b_meetings' => "Rendez-vous B2B",
    'tombola' => "Tombolas",
    'live_regie' => "Régie LIVE (1080p)",
    'distribution_links' => "Diffusion & Liens",
];

function ensure_rbac_tables(PDO $pdo) {
    static $initialized = false;
    if ($initialized) return;
    $initialized = true;

    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS `organizations` (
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
            INDEX `idx_org_status` (`status`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        $pdo->exec("INSERT INTO `organizations` (`id`, `slug`, `name`, `org_type`, `description`, `country`, `email`, `contact_name`, `is_platform_owner`, `status`)
            VALUES (1, 'mdiv-network', 'MDIV Network', 'Administration Centrale', 'Organisation propriétaire MDIV Network & BNE.', 'France', 'direction@mdiv-network.com', 'Direction MDIV', 1, 'active')
            ON DUPLICATE KEY UPDATE `is_platform_owner` = 1;");

        $pdo->exec("CREATE TABLE IF NOT EXISTS `organization_users` (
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
            INDEX `idx_org_user_org` (`organization_id`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        $pdo->exec("CREATE TABLE IF NOT EXISTS `permissions` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `perm_key` VARCHAR(80) NOT NULL UNIQUE,
            `category` ENUM('general', 'event_module') NOT NULL DEFAULT 'general',
            `label` VARCHAR(150) NOT NULL,
            `sort_order` INT NOT NULL DEFAULT 0
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        $pdo->exec("CREATE TABLE IF NOT EXISTS `organization_permissions` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `organization_id` INT NOT NULL,
            `permission_key` VARCHAR(80) NOT NULL,
            `can_view` TINYINT(1) NOT NULL DEFAULT 0,
            `can_create` TINYINT(1) NOT NULL DEFAULT 0,
            `can_edit` TINYINT(1) NOT NULL DEFAULT 0,
            `can_delete` TINYINT(1) NOT NULL DEFAULT 0,
            `can_export` TINYINT(1) NOT NULL DEFAULT 0,
            `updated_at` DATETIME NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY `uk_org_perm` (`organization_id`, `permission_key`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        $pdo->exec("CREATE TABLE IF NOT EXISTS `organization_event_permissions` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `organization_id` INT NOT NULL,
            `module_key` VARCHAR(80) NOT NULL,
            `can_view` TINYINT(1) NOT NULL DEFAULT 0,
            `can_create` TINYINT(1) NOT NULL DEFAULT 0,
            `can_edit` TINYINT(1) NOT NULL DEFAULT 0,
            `can_delete` TINYINT(1) NOT NULL DEFAULT 0,
            `can_export` TINYINT(1) NOT NULL DEFAULT 0,
            `updated_at` DATETIME NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY `uk_org_evt_perm` (`organization_id`, `module_key`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        $pdo->exec("CREATE TABLE IF NOT EXISTS `hero_media_slides` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `event_id` INT NULL DEFAULT NULL,
            `source_type` VARCHAR(50) NOT NULL DEFAULT 'replay_gallery',
            `source_label` VARCHAR(255) NULL DEFAULT NULL,
            `media_type` VARCHAR(20) NOT NULL DEFAULT 'image',
            `media_url` VARCHAR(500) NOT NULL,
            `poster_url` VARCHAR(500) NULL DEFAULT NULL,
            `alt_text` VARCHAR(255) NULL DEFAULT NULL,
            `caption` VARCHAR(500) NULL DEFAULT NULL,
            `sort_order` INT NOT NULL DEFAULT 0,
            `duration_ms` INT NOT NULL DEFAULT 6000,
            `transition_type` VARCHAR(40) NOT NULL DEFAULT 'crossfade',
            `is_active` TINYINT(1) NOT NULL DEFAULT 1,
            `status` VARCHAR(20) NOT NULL DEFAULT 'published',
            `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            `updated_at` DATETIME NULL DEFAULT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        $pdo->exec("CREATE TABLE IF NOT EXISTS `security_audit_logs` (
            `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
            `actor_type` VARCHAR(30) NOT NULL,
            `actor_id` INT NULL DEFAULT NULL,
            `actor_email` VARCHAR(255) NULL DEFAULT NULL,
            `organization_id` INT NULL DEFAULT NULL,
            `action` VARCHAR(100) NOT NULL,
            `resource_type` VARCHAR(80) NOT NULL,
            `resource_id` VARCHAR(80) NULL DEFAULT NULL,
            `details_json` TEXT NULL,
            `ip_address` VARCHAR(64) NULL DEFAULT NULL,
            `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;");

        // Colonnes non destructives sur events
        try {
            $cols = [];
            $st = $pdo->query("SHOW COLUMNS FROM `events`");
            while ($r = $st->fetch(PDO::FETCH_ASSOC)) $cols[] = strtolower($r['Field']);
            if (!in_array('organization_id', $cols)) $pdo->exec("ALTER TABLE `events` ADD COLUMN `organization_id` INT NOT NULL DEFAULT 1");
            if (!in_array('created_by_user_id', $cols)) $pdo->exec("ALTER TABLE `events` ADD COLUMN `created_by_user_id` INT NULL DEFAULT NULL");
            if (!in_array('publication_status', $cols)) $pdo->exec("ALTER TABLE `events` ADD COLUMN `publication_status` VARCHAR(30) NOT NULL DEFAULT 'published'");
            if (!in_array('updated_at', $cols)) $pdo->exec("ALTER TABLE `events` ADD COLUMN `updated_at` DATETIME NULL DEFAULT NULL");
        } catch (Throwable $t) {}

        // Colonne organization_id sur event_attendees
        try {
            $colsA = [];
            $stA = $pdo->query("SHOW COLUMNS FROM `event_attendees`");
            while ($r = $stA->fetch(PDO::FETCH_ASSOC)) $colsA[] = strtolower($r['Field']);
            if (!in_array('organization_id', $colsA)) $pdo->exec("ALTER TABLE `event_attendees` ADD COLUMN `organization_id` INT NOT NULL DEFAULT 1");
        } catch (Throwable $t) {}
    } catch (Throwable $e) {
        error_log("ensure_rbac_tables notice: " . $e->getMessage());
    }
}

function empty_permission_flags() {
    return [
        'can_view' => false,
        'can_create' => false,
        'can_edit' => false,
        'can_delete' => false,
        'can_export' => false,
    ];
}

function normalize_permission_flags($raw) {
    $f = [
        'can_view' => !empty($raw['can_view']),
        'can_create' => !empty($raw['can_create']),
        'can_edit' => !empty($raw['can_edit']),
        'can_delete' => !empty($raw['can_delete']),
        'can_export' => !empty($raw['can_export']),
    ];
    if ($f['can_create'] || $f['can_edit'] || $f['can_delete'] || $f['can_export']) {
        $f['can_view'] = true;
    }
    return $f;
}

function get_org_permissions_matrix(PDO $pdo, int $orgId): array {
    $matrix = ['general' => [], 'event_modules' => []];
    foreach (array_keys(MDIV_GENERAL_PERMISSIONS) as $k) {
        $matrix['general'][$k] = empty_permission_flags();
    }
    foreach (array_keys(MDIV_EVENT_MODULES) as $k) {
        $matrix['event_modules'][$k] = empty_permission_flags();
    }

    $stOrg = $pdo->prepare("SELECT is_platform_owner FROM organizations WHERE id = ?");
    $stOrg->execute([$orgId]);
    $org = $stOrg->fetch(PDO::FETCH_ASSOC);
    if ($org && !empty($org['is_platform_owner'])) {
        $all = ['can_view' => true, 'can_create' => true, 'can_edit' => true, 'can_delete' => true, 'can_export' => true];
        foreach (array_keys($matrix['general']) as $k) $matrix['general'][$k] = $all;
        foreach (array_keys($matrix['event_modules']) as $k) $matrix['event_modules'][$k] = $all;
        return $matrix;
    }

    $st1 = $pdo->prepare("SELECT * FROM organization_permissions WHERE organization_id = ?");
    $st1->execute([$orgId]);
    while ($row = $st1->fetch(PDO::FETCH_ASSOC)) {
        if (isset($matrix['general'][$row['permission_key']])) {
            $matrix['general'][$row['permission_key']] = normalize_permission_flags($row);
        }
    }

    $st2 = $pdo->prepare("SELECT * FROM organization_event_permissions WHERE organization_id = ?");
    $st2->execute([$orgId]);
    while ($row = $st2->fetch(PDO::FETCH_ASSOC)) {
        if (isset($matrix['event_modules'][$row['module_key']])) {
            $matrix['event_modules'][$row['module_key']] = normalize_permission_flags($row);
        }
    }

    return $matrix;
}

function save_org_permissions_matrix(PDO $pdo, int $orgId, array $payload): array {
    if (isset($payload['general']) && is_array($payload['general'])) {
        $pdo->prepare("DELETE FROM organization_permissions WHERE organization_id = ?")->execute([$orgId]);
        $ins = $pdo->prepare("INSERT INTO organization_permissions (organization_id, permission_key, can_view, can_create, can_edit, can_delete, can_export) VALUES (?, ?, ?, ?, ?, ?, ?)");
        foreach (array_keys(MDIV_GENERAL_PERMISSIONS) as $key) {
            if (!isset($payload['general'][$key])) continue;
            $f = normalize_permission_flags($payload['general'][$key]);
            if ($f['can_view'] || $f['can_create'] || $f['can_edit'] || $f['can_delete'] || $f['can_export']) {
                $ins->execute([$orgId, $key, $f['can_view'] ? 1 : 0, $f['can_create'] ? 1 : 0, $f['can_edit'] ? 1 : 0, $f['can_delete'] ? 1 : 0, $f['can_export'] ? 1 : 0]);
            }
        }
    }

    if (isset($payload['event_modules']) && is_array($payload['event_modules'])) {
        $pdo->prepare("DELETE FROM organization_event_permissions WHERE organization_id = ?")->execute([$orgId]);
        $insE = $pdo->prepare("INSERT INTO organization_event_permissions (organization_id, module_key, can_view, can_create, can_edit, can_delete, can_export) VALUES (?, ?, ?, ?, ?, ?, ?)");
        foreach (array_keys(MDIV_EVENT_MODULES) as $key) {
            if (!isset($payload['event_modules'][$key])) continue;
            $f = normalize_permission_flags($payload['event_modules'][$key]);
            if ($f['can_view'] || $f['can_create'] || $f['can_edit'] || $f['can_delete'] || $f['can_export']) {
                $insE->execute([$orgId, $key, $f['can_view'] ? 1 : 0, $f['can_create'] ? 1 : 0, $f['can_edit'] ? 1 : 0, $f['can_delete'] ? 1 : 0, $f['can_export'] ? 1 : 0]);
            }
        }
    }

    return get_org_permissions_matrix($pdo, $orgId);
}

function write_security_audit_log(PDO $pdo, array $entry) {
    try {
        $safeDetails = [];
        if (!empty($entry['details']) && is_array($entry['details'])) {
            foreach ($entry['details'] as $k => $v) {
                if (preg_match('/pass|secret|token|hash/i', (string)$k)) continue;
                $safeDetails[$k] = $v;
            }
        }
        $stmt = $pdo->prepare("INSERT INTO security_audit_logs (actor_type, actor_id, actor_email, organization_id, action, resource_type, resource_id, details_json, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
        $stmt->execute([
            $entry['actor_type'] ?? 'system',
            $entry['actor_id'] ?? null,
            $entry['actor_email'] ?? null,
            $entry['organization_id'] ?? null,
            $entry['action'] ?? 'UNKNOWN',
            $entry['resource_type'] ?? 'resource',
            isset($entry['resource_id']) ? (string)$entry['resource_id'] : null,
            !empty($safeDetails) ? json_encode($safeDetails, JSON_UNESCAPED_UNICODE) : null,
            $_SERVER['REMOTE_ADDR'] ?? null,
        ]);
    } catch (Throwable $e) {
        error_log("Audit log warning: " . $e->getMessage());
    }
}

/**
 * Résout l'acteur authentifié depuis PHP Session Admin, Cookie JWT ou Authorization Bearer.
 * Re-vérifie systématiquement le statut live en base de données.
 */
function resolve_rbac_actor(PDO $pdo, ?string $preferredScope = null): array {
    ensure_rbac_tables($pdo);

    if (session_status() === PHP_SESSION_NONE) {
        @session_start();
    }

    // 1. Extraction JWT Bearer ou Cookies dédiés (TOUJOURS prioritaire sur $_SESSION si un Bearer explicite est fourni)
    $bearer = get_bearer_token();
    $adminCookie = $_COOKIE['mdiv_admin_jwt'] ?? null;
    $bizCookie = $_COOKIE['mdiv_business_jwt'] ?? null;

    if ($preferredScope === 'business') {
        // En scope Business strict, ne JAMAIS retomber sur le cookie ou la session PHP Admin MDIV
        $candidates = [$bearer, $bizCookie];
    } elseif ($preferredScope === 'mdiv_admin') {
        $candidates = [$bearer, $adminCookie];
    } else {
        $candidates = [$bearer, $adminCookie, $bizCookie];
    }

    $payload = null;
    foreach ($candidates as $tok) {
        if (!$tok) continue;
        $v = verify_jwt($tok);
        if ($v && !empty($v['account_type'])) {
            // En scope business strict, rejeter un token admin qui traînerait
            if ($preferredScope === 'business' && $v['account_type'] !== 'business') {
                continue;
            }
            $payload = $v;
            break;
        }
    }

    // 2. Fallback Session PHP historique Admin MDIV uniquement hors scope Business et si aucun JWT valide n'a été résolu
    if (!$payload && $preferredScope !== 'business' && !empty($_SESSION['admin_logged_in']) && $_SESSION['admin_logged_in'] === true) {
        return [
            'actor' => [
                'account_type' => 'mdiv_admin',
                'actor_id' => intval($_SESSION['admin_id'] ?? 1),
                'email' => $_SESSION['admin_username'] ?? 'direction@mdiv-network.com',
                'organization_id' => 1,
                'role' => 'MDIV_ADMIN',
            ]
        ];
    }

    if (!$payload) {
        return ['actor' => null, 'status' => 401, 'code' => 'UNAUTHORIZED', 'error' => 'Authentification requise ou session expirée.'];
    }

    if ($payload['account_type'] === 'mdiv_admin') {
        return [
            'actor' => [
                'account_type' => 'mdiv_admin',
                'actor_id' => intval($payload['admin_id'] ?? 1),
                'email' => $payload['email'] ?? ($payload['username'] ?? 'direction@mdiv-network.com'),
                'organization_id' => 1,
                'role' => 'MDIV_ADMIN',
            ]
        ];
    }

    if ($payload['account_type'] === 'business') {
        $userId = intval($payload['user_id'] ?? 0);
        $stU = $pdo->prepare("SELECT * FROM organization_users WHERE id = ? LIMIT 1");
        $stU->execute([$userId]);
        $user = $stU->fetch(PDO::FETCH_ASSOC);
        if (!$user) {
            return ['actor' => null, 'status' => 401, 'code' => 'UNAUTHORIZED', 'error' => 'Compte Business introuvable.'];
        }
        $stO = $pdo->prepare("SELECT * FROM organizations WHERE id = ? LIMIT 1");
        $stO->execute([$user['organization_id']]);
        $org = $stO->fetch(PDO::FETCH_ASSOC);
        if (!$org) {
            return ['actor' => null, 'status' => 403, 'code' => 'ORGANIZATION_NOT_FOUND', 'error' => 'Organisation introuvable.'];
        }
        if ($org['status'] === 'suspended') {
            return ['actor' => null, 'status' => 403, 'code' => 'ORGANIZATION_SUSPENDED', 'error' => 'Votre organisation est suspendue. Accès refusé.'];
        }
        if ($user['status'] === 'suspended') {
            return ['actor' => null, 'status' => 403, 'code' => 'ACCOUNT_SUSPENDED', 'error' => 'Votre compte utilisateur est suspendu. Accès refusé.'];
        }
        return [
            'actor' => [
                'account_type' => 'business_user',
                'actor_id' => intval($user['id']),
                'email' => $user['email'],
                'organization_id' => intval($org['id']),
                'role' => $user['role'] ?? 'ORG_ADMIN',
                'permissions' => get_org_permissions_matrix($pdo, intval($org['id'])),
            ]
        ];
    }

    return ['actor' => null, 'status' => 403, 'code' => 'FORBIDDEN', 'error' => 'Type de compte non autorisé.'];
}

function require_mdiv_admin(PDO $pdo): array {
    $res = resolve_rbac_actor($pdo, 'mdiv_admin');
    if (empty($res['actor'])) {
        http_response_code($res['status'] ?? 401);
        echo json_encode(['success' => false, 'code' => $res['code'] ?? 'UNAUTHORIZED', 'error' => $res['error'] ?? 'Non autorisé']);
        exit();
    }
    if ($res['actor']['account_type'] !== 'mdiv_admin') {
        http_response_code(403);
        echo json_encode(['success' => false, 'code' => 'ADMIN_ONLY', 'error' => "Accès interdit : réservé à l'administration MDIV."]);
        exit();
    }
    return $res['actor'];
}

function require_rbac_actor(PDO $pdo, ?string $preferredScope = null): array {
    $res = resolve_rbac_actor($pdo, $preferredScope);
    if (empty($res['actor'])) {
        http_response_code($res['status'] ?? 401);
        echo json_encode(['success' => false, 'code' => $res['code'] ?? 'UNAUTHORIZED', 'error' => $res['error'] ?? 'Authentification requise']);
        exit();
    }
    return $res['actor'];
}

function has_general_permission(PDO $pdo, int $orgId, string $permKey, string $action = 'view'): bool {
    $matrix = get_org_permissions_matrix($pdo, $orgId);
    $flag = 'can_' . $action;
    return !empty($matrix['general'][$permKey][$flag]);
}

function assert_general_permission(PDO $pdo, array $actor, string $permKey, string $action = 'view'): void {
    if ($actor['account_type'] === 'mdiv_admin') return;
    $matrix = get_org_permissions_matrix($pdo, intval($actor['organization_id']));
    $flag = 'can_' . $action;
    if (empty($matrix['general'][$permKey][$flag])) {
        http_response_code(403);
        echo json_encode(['success' => false, 'code' => 'PERMISSION_DENIED', 'error' => "Permission refusée ($permKey:$action)."]);
        exit();
    }
}

function assert_event_module_permission(PDO $pdo, array $actor, string $moduleKey, string $action = 'view'): void {
    if ($actor['account_type'] === 'mdiv_admin') return;
    $matrix = get_org_permissions_matrix($pdo, intval($actor['organization_id']));
    $flag = 'can_' . $action;
    if (empty($matrix['general']['events']['can_view']) || empty($matrix['event_modules'][$moduleKey][$flag])) {
        http_response_code(403);
        echo json_encode(['success' => false, 'code' => 'EVENT_MODULE_PERMISSION_DENIED', 'error' => "Permission module événementiel refusée ($moduleKey:$action)."]);
        exit();
    }
}

function assert_event_ownership(PDO $pdo, array $actor, int $eventId): array {
    $st = $pdo->prepare("SELECT * FROM events WHERE id = ? LIMIT 1");
    $st->execute([$eventId]);
    $ev = $st->fetch(PDO::FETCH_ASSOC);
    if (!$ev) {
        http_response_code(404);
        echo json_encode(['success' => false, 'code' => 'EVENT_NOT_FOUND', 'error' => 'Événement introuvable.']);
        exit();
    }
    $eventOrgId = intval($ev['organization_id'] ?? 1);
    if ($actor['account_type'] === 'business_user' && $eventOrgId !== intval($actor['organization_id'])) {
        http_response_code(403);
        echo json_encode(['success' => false, 'code' => 'TENANT_ISOLATION_VIOLATION', 'error' => "Accès refusé : cet événement n'appartient pas à votre organisation."]);
        exit();
    }
    return $ev;
}
