<?php
// public/api/organizations.php
// Gestion des Organisations, Comptes Business & Matrice de Permissions (STRICTEMENT RÉSERVÉ ADMIN MDIV)

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, x-auth-token');
header('Access-Control-Allow-Credentials: true');
header('Content-Type: application/json; charset=UTF-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(200); exit(); }

require_once __DIR__ . '/rbac.php';

$pdo = get_db_connection();
ensure_rbac_tables($pdo);

// Contrôle strict MDIV Admin uniquement
$actor = require_mdiv_admin($pdo);

$action = $_GET['action'] ?? 'list';
$raw = file_get_contents('php://input');
$data = json_decode($raw, true) ?: $_POST;
if (empty($action) && !empty($data['action'])) $action = $data['action'];

function sanitize_org_user(array $u): array {
    return [
        'id' => intval($u['id']),
        'organization_id' => intval($u['organization_id']),
        'first_name' => $u['first_name'] ?? '',
        'last_name' => $u['last_name'] ?? '',
        'email' => $u['email'] ?? '',
        'phone' => $u['phone'] ?? null,
        'role' => $u['role'] ?? 'ORG_ADMIN',
        'must_change_password' => !empty($u['must_change_password']),
        'status' => $u['status'] === 'suspended' ? 'suspended' : 'active',
        'last_login_at' => $u['last_login_at'] ?? null,
        'created_at' => $u['created_at'] ?? null,
    ];
}

function enrich_org(PDO $pdo, array $org, bool $withDetails = true): array {
    $orgId = intval($org['id']);
    $evCount = (int)$pdo->query("SELECT COUNT(*) FROM events WHERE organization_id = $orgId")->fetchColumn();
    $attCount = 0;
    try {
        $attCount = (int)$pdo->query("SELECT COUNT(*) FROM event_attendees ea INNER JOIN events e ON e.id = ea.event_id WHERE e.organization_id = $orgId AND ea.status NOT IN ('cancelled','rejected','abandoned')")->fetchColumn();
    } catch (Throwable $t) {}
    $stU = $pdo->prepare("SELECT * FROM organization_users WHERE organization_id = ? ORDER BY id ASC");
    $stU->execute([$orgId]);
    $users = array_map('sanitize_org_user', $stU->fetchAll(PDO::FETCH_ASSOC));

    $res = [
        'id' => $orgId,
        'slug' => $org['slug'],
        'name' => $org['name'],
        'org_type' => $org['org_type'] ?? 'Entreprise',
        'logo_url' => $org['logo_url'] ?? null,
        'description' => $org['description'] ?? null,
        'address' => $org['address'] ?? null,
        'country' => $org['country'] ?? 'France',
        'phone' => $org['phone'] ?? null,
        'email' => $org['email'],
        'contact_name' => $org['contact_name'] ?? '',
        'extra_info' => $org['extra_info'] ?? null,
        'is_platform_owner' => !empty($org['is_platform_owner']),
        'status' => $org['status'] === 'suspended' ? 'suspended' : 'active',
        'created_at' => $org['created_at'],
        'updated_at' => $org['updated_at'] ?? null,
        'events_count' => $evCount,
        'attendees_count' => $attCount,
        'users_count' => count($users),
    ];
    if ($withDetails) {
        $res['users'] = $users;
        $res['permissions'] = get_org_permissions_matrix($pdo, $orgId);
    }
    return $res;
}

try {
    if ($action === 'list') {
        $search = trim($_GET['search'] ?? '');
        $status = $_GET['status'] ?? 'all';
        $orgType = $_GET['org_type'] ?? 'all';
        $page = max(1, intval($_GET['page'] ?? 1));
        $limit = max(1, min(100, intval($_GET['limit'] ?? 20)));
        $offset = ($page - 1) * $limit;

        $where = ["1=1"];
        $params = [];
        if (isset($_GET['include_owner']) && $_GET['include_owner'] === '0') {
            $where[] = "is_platform_owner = 0";
        }
        if ($status !== 'all' && in_array($status, ['active', 'suspended'])) {
            $where[] = "status = ?";
            $params[] = $status;
        }
        if ($orgType !== 'all' && $orgType !== '') {
            $where[] = "LOWER(org_type) = LOWER(?)";
            $params[] = $orgType;
        }
        if ($search !== '') {
            $where[] = "(name LIKE ? OR email LIKE ? OR contact_name LIKE ? OR country LIKE ?)";
            $like = "%$search%";
            array_push($params, $like, $like, $like, $like);
        }

        $whereSql = implode(' AND ', $where);
        $stCnt = $pdo->prepare("SELECT COUNT(*) FROM organizations WHERE $whereSql");
        $stCnt->execute($params);
        $total = (int)$stCnt->fetchColumn();

        $st = $pdo->prepare("SELECT * FROM organizations WHERE $whereSql ORDER BY is_platform_owner DESC, created_at DESC LIMIT $limit OFFSET $offset");
        $st->execute($params);
        $rows = $st->fetchAll(PDO::FETCH_ASSOC);
        $enriched = array_map(fn($r) => enrich_org($pdo, $r, true), $rows);

        echo json_encode([
            'success' => true,
            'data' => $enriched,
            'pagination' => [
                'total' => $total,
                'page' => $page,
                'limit' => $limit,
                'total_pages' => max(1, (int)ceil($total / $limit)),
            ],
        ]);
        exit();
    }

    if ($action === 'get') {
        $id = intval($_GET['id'] ?? ($data['id'] ?? 0));
        $st = $pdo->prepare("SELECT * FROM organizations WHERE id = ? LIMIT 1");
        $st->execute([$id]);
        $org = $st->fetch(PDO::FETCH_ASSOC);
        if (!$org) { http_response_code(404); echo json_encode(['success' => false, 'error' => 'Organisation introuvable.']); exit(); }
        echo json_encode(['success' => true, 'data' => enrich_org($pdo, $org, true)]);
        exit();
    }

    if ($action === 'create' && $_SERVER['REQUEST_METHOD'] === 'POST') {
        $name = trim($data['name'] ?? '');
        $email = strtolower(trim($data['email'] ?? ''));
        if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => "Nom et email professionnel valide requis."]);
            exit();
        }

        $initialUser = $data['initial_user'] ?? null;
        if (is_array($initialUser)) {
            $uEmail = strtolower(trim($initialUser['email'] ?? ''));
            $uPass = (string)($initialUser['password'] ?? '');
            if (!filter_var($uEmail, FILTER_VALIDATE_EMAIL) || strlen($uPass) < 8) {
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => "Email valide et mot de passe provisoire (8+ caractères) requis pour le compte Business."]);
                exit();
            }
            $chk = $pdo->prepare("SELECT id FROM organization_users WHERE LOWER(email) = ? LIMIT 1");
            $chk->execute([$uEmail]);
            if ($chk->fetch()) {
                http_response_code(409);
                echo json_encode(['success' => false, 'error' => "Un compte Business existe déjà avec cette adresse e-mail."]);
                exit();
            }
        }

        $baseSlug = strtolower(trim(preg_replace('/[^a-zA-Z0-9]+/', '-', iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $name) ?: $name), '-')) ?: 'organisation';
        $slug = $baseSlug;
        $i = 2;
        while (true) {
            $sChk = $pdo->prepare("SELECT id FROM organizations WHERE slug = ? LIMIT 1");
            $sChk->execute([$slug]);
            if (!$sChk->fetch()) break;
            $slug = $baseSlug . '-' . ($i++);
        }

        $ins = $pdo->prepare("INSERT INTO organizations (slug, name, org_type, logo_url, description, address, country, phone, email, contact_name, extra_info, is_platform_owner, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)");
        $ins->execute([
            $slug,
            $name,
            trim($data['org_type'] ?? 'Entreprise'),
            $data['logo_url'] ?? null,
            $data['description'] ?? null,
            $data['address'] ?? null,
            trim($data['country'] ?? 'France'),
            $data['phone'] ?? null,
            $email,
            trim($data['contact_name'] ?? ''),
            $data['extra_info'] ?? null,
            ($data['status'] ?? 'active') === 'suspended' ? 'suspended' : 'active',
        ]);
        $orgId = (int)$pdo->lastInsertId();

        if (is_array($initialUser)) {
            $insU = $pdo->prepare("INSERT INTO organization_users (organization_id, first_name, last_name, email, phone, password_hash, role, must_change_password, status, created_by_admin_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
            $insU->execute([
                $orgId,
                trim($initialUser['first_name'] ?? ''),
                trim($initialUser['last_name'] ?? ''),
                strtolower(trim($initialUser['email'])),
                $initialUser['phone'] ?? ($data['phone'] ?? null),
                password_hash((string)$initialUser['password'], PASSWORD_BCRYPT),
                $initialUser['role'] ?? 'ORG_ADMIN',
                (!isset($initialUser['must_change_password']) || $initialUser['must_change_password']) ? 1 : 0,
                ($initialUser['status'] ?? 'active') === 'suspended' ? 'suspended' : 'active',
                $actor['actor_id'],
            ]);
        }

        if (!empty($data['permissions']) && is_array($data['permissions'])) {
            save_org_permissions_matrix($pdo, $orgId, $data['permissions']);
        }

        write_security_audit_log($pdo, [
            'actor_type' => 'mdiv_admin',
            'actor_id' => $actor['actor_id'],
            'actor_email' => $actor['email'],
            'organization_id' => $orgId,
            'action' => 'CREATE_ORGANIZATION',
            'resource_type' => 'organization',
            'resource_id' => $orgId,
            'details' => ['name' => $name, 'email' => $email],
        ]);

        $st = $pdo->prepare("SELECT * FROM organizations WHERE id = ?");
        $st->execute([$orgId]);
        http_response_code(201);
        echo json_encode(['success' => true, 'data' => enrich_org($pdo, $st->fetch(PDO::FETCH_ASSOC), true)]);
        exit();
    }

    if (($action === 'update' || $action === 'toggle_status') && $_SERVER['REQUEST_METHOD'] === 'POST') {
        $id = intval($data['id'] ?? 0);
        $st = $pdo->prepare("SELECT * FROM organizations WHERE id = ? LIMIT 1");
        $st->execute([$id]);
        $existing = $st->fetch(PDO::FETCH_ASSOC);
        if (!$existing) { http_response_code(404); echo json_encode(['success' => false, 'error' => 'Organisation introuvable.']); exit(); }

        if ($action === 'toggle_status') {
            $newStatus = !empty($existing['is_platform_owner']) ? 'active' : (($data['status'] ?? 'active') === 'suspended' ? 'suspended' : 'active');
            $pdo->prepare("UPDATE organizations SET status = ?, updated_at = NOW() WHERE id = ?")->execute([$newStatus, $id]);
        } else {
            $newStatus = !empty($existing['is_platform_owner']) ? 'active' : (($data['status'] ?? $existing['status']) === 'suspended' ? 'suspended' : 'active');
            $upd = $pdo->prepare("UPDATE organizations SET name=?, org_type=?, logo_url=?, description=?, address=?, country=?, phone=?, email=?, contact_name=?, extra_info=?, status=?, updated_at=NOW() WHERE id=?");
            $upd->execute([
                trim($data['name'] ?? $existing['name']),
                trim($data['org_type'] ?? $existing['org_type']),
                array_key_exists('logo_url', $data) ? $data['logo_url'] : $existing['logo_url'],
                array_key_exists('description', $data) ? $data['description'] : $existing['description'],
                array_key_exists('address', $data) ? $data['address'] : $existing['address'],
                trim($data['country'] ?? $existing['country']),
                array_key_exists('phone', $data) ? $data['phone'] : $existing['phone'],
                strtolower(trim($data['email'] ?? $existing['email'])),
                trim($data['contact_name'] ?? $existing['contact_name']),
                array_key_exists('extra_info', $data) ? $data['extra_info'] : $existing['extra_info'],
                $newStatus,
                $id,
            ]);
            if (!empty($data['permissions']) && is_array($data['permissions'])) {
                save_org_permissions_matrix($pdo, $id, $data['permissions']);
            }
        }

        write_security_audit_log($pdo, [
            'actor_type' => 'mdiv_admin',
            'actor_id' => $actor['actor_id'],
            'actor_email' => $actor['email'],
            'organization_id' => $id,
            'action' => $action === 'toggle_status' ? 'TOGGLE_ORG_STATUS' : 'UPDATE_ORGANIZATION',
            'resource_type' => 'organization',
            'resource_id' => $id,
        ]);

        $st->execute([$id]);
        echo json_encode(['success' => true, 'data' => enrich_org($pdo, $st->fetch(PDO::FETCH_ASSOC), true)]);
        exit();
    }

    if ($action === 'save_permissions' && $_SERVER['REQUEST_METHOD'] === 'POST') {
        $orgId = intval($data['organization_id'] ?? ($data['id'] ?? 0));
        if ($orgId <= 0) { http_response_code(400); echo json_encode(['success' => false, 'error' => 'organization_id requis.']); exit(); }
        $matrix = save_org_permissions_matrix($pdo, $orgId, $data['permissions'] ?? $data);
        write_security_audit_log($pdo, [
            'actor_type' => 'mdiv_admin',
            'actor_id' => $actor['actor_id'],
            'actor_email' => $actor['email'],
            'organization_id' => $orgId,
            'action' => 'UPDATE_PERMISSIONS',
            'resource_type' => 'organization_permissions',
            'resource_id' => $orgId,
        ]);
        echo json_encode(['success' => true, 'data' => $matrix]);
        exit();
    }

    if ($action === 'create_user' && $_SERVER['REQUEST_METHOD'] === 'POST') {
        $orgId = intval($data['organization_id'] ?? 0);
        $email = strtolower(trim($data['email'] ?? ''));
        $pass = (string)($data['password'] ?? '');
        if ($orgId <= 0 || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($pass) < 8) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'organization_id, email valide et mot de passe (8+ car.) requis.']);
            exit();
        }
        $ins = $pdo->prepare("INSERT INTO organization_users (organization_id, first_name, last_name, email, phone, password_hash, role, must_change_password, status, created_by_admin_id) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)");
        $ins->execute([
            $orgId,
            trim($data['first_name'] ?? ''),
            trim($data['last_name'] ?? ''),
            $email,
            $data['phone'] ?? null,
            password_hash($pass, PASSWORD_BCRYPT),
            $data['role'] ?? 'ORG_ADMIN',
            ($data['status'] ?? 'active') === 'suspended' ? 'suspended' : 'active',
            $actor['actor_id'],
        ]);
        $uid = (int)$pdo->lastInsertId();
        write_security_audit_log($pdo, [
            'actor_type' => 'mdiv_admin',
            'actor_id' => $actor['actor_id'],
            'actor_email' => $actor['email'],
            'organization_id' => $orgId,
            'action' => 'CREATE_BUSINESS_USER',
            'resource_type' => 'organization_user',
            'resource_id' => $uid,
            'details' => ['email' => $email],
        ]);
        $stU = $pdo->prepare("SELECT * FROM organization_users WHERE id = ?");
        $stU->execute([$uid]);
        http_response_code(201);
        echo json_encode(['success' => true, 'data' => sanitize_org_user($stU->fetch(PDO::FETCH_ASSOC))]);
        exit();
    }

    if ($action === 'update_user' && $_SERVER['REQUEST_METHOD'] === 'POST') {
        $uid = intval($data['id'] ?? ($data['user_id'] ?? 0));
        $stU = $pdo->prepare("SELECT * FROM organization_users WHERE id = ? LIMIT 1");
        $stU->execute([$uid]);
        $user = $stU->fetch(PDO::FETCH_ASSOC);
        if (!$user) { http_response_code(404); echo json_encode(['success' => false, 'error' => 'Compte introuvable.']); exit(); }

        $newHash = (!empty($data['new_password']) && strlen($data['new_password']) >= 8)
            ? password_hash($data['new_password'], PASSWORD_BCRYPT)
            : $user['password_hash'];
        $mustChange = !empty($data['new_password']) ? 1 : (int)$user['must_change_password'];

        $upd = $pdo->prepare("UPDATE organization_users SET first_name=?, last_name=?, phone=?, role=?, status=?, password_hash=?, must_change_password=?, updated_at=NOW() WHERE id=?");
        $upd->execute([
            trim($data['first_name'] ?? $user['first_name']),
            trim($data['last_name'] ?? $user['last_name']),
            array_key_exists('phone', $data) ? $data['phone'] : $user['phone'],
            $data['role'] ?? $user['role'],
            ($data['status'] ?? $user['status']) === 'suspended' ? 'suspended' : 'active',
            $newHash,
            $mustChange,
            $uid,
        ]);

        write_security_audit_log($pdo, [
            'actor_type' => 'mdiv_admin',
            'actor_id' => $actor['actor_id'],
            'actor_email' => $actor['email'],
            'organization_id' => intval($user['organization_id']),
            'action' => 'UPDATE_BUSINESS_USER',
            'resource_type' => 'organization_user',
            'resource_id' => $uid,
        ]);

        $stU->execute([$uid]);
        echo json_encode(['success' => true, 'data' => sanitize_org_user($stU->fetch(PDO::FETCH_ASSOC))]);
        exit();
    }

    if ($action === 'org_events') {
        $orgId = intval($_GET['organization_id'] ?? ($_GET['id'] ?? 0));
        $st = $pdo->prepare("SELECT e.*, (SELECT COUNT(*) FROM event_attendees ea WHERE ea.event_id = e.id AND ea.status NOT IN ('cancelled','rejected','abandoned')) as attendees_count FROM events e WHERE e.organization_id = ? ORDER BY e.date DESC");
        $st->execute([$orgId]);
        $all = $st->fetchAll(PDO::FETCH_ASSOC);
        $now = time();
        $upcoming = array_values(array_filter($all, fn($e) => strtotime($e['date']) >= $now && ($e['publication_status'] ?? 'published') !== 'archived'));
        $past = array_values(array_filter($all, fn($e) => strtotime($e['date']) < $now || ($e['publication_status'] ?? 'published') === 'archived'));
        echo json_encode(['success' => true, 'data' => ['upcoming' => $upcoming, 'past' => $past]]);
        exit();
    }

    if ($action === 'audit_logs') {
        $orgId = intval($_GET['organization_id'] ?? 0);
        $limit = max(1, min(200, intval($_GET['limit'] ?? 100)));
        if ($orgId > 0) {
            $st = $pdo->prepare("SELECT * FROM security_audit_logs WHERE organization_id = ? ORDER BY created_at DESC LIMIT $limit");
            $st->execute([$orgId]);
        } else {
            $st = $pdo->query("SELECT * FROM security_audit_logs ORDER BY created_at DESC LIMIT $limit");
        }
        echo json_encode(['success' => true, 'data' => $st->fetchAll(PDO::FETCH_ASSOC)]);
        exit();
    }

    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Action non reconnue']);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
