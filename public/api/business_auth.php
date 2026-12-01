<?php
// public/api/business_auth.php
// Authentification dédiée aux comptes Business d'organisations externes (jamais d'accès /admin)

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, x-auth-token');
header('Access-Control-Allow-Credentials: true');
header('Content-Type: application/json; charset=UTF-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(200); exit(); }

require_once __DIR__ . '/rbac.php';

$pdo = get_db_connection();
ensure_rbac_tables($pdo);

$action = $_GET['action'] ?? '';
$raw = file_get_contents('php://input');
$data = json_decode($raw, true) ?: $_POST;
if (empty($action) && !empty($data['action'])) $action = $data['action'];

function format_biz_user(array $u): array {
    return [
        'id' => intval($u['id']),
        'organization_id' => intval($u['organization_id']),
        'first_name' => $u['first_name'] ?? '',
        'last_name' => $u['last_name'] ?? '',
        'email' => $u['email'],
        'phone' => $u['phone'] ?? null,
        'role' => $u['role'] ?? 'ORG_ADMIN',
        'must_change_password' => !empty($u['must_change_password']),
        'status' => $u['status'],
        'last_login_at' => $u['last_login_at'] ?? null,
        'created_at' => $u['created_at'] ?? null,
    ];
}

try {
    if ($action === 'login' && $_SERVER['REQUEST_METHOD'] === 'POST') {
        $email = strtolower(trim($data['email'] ?? ($data['identifier'] ?? '')));
        $password = (string)($data['password'] ?? '');
        if ($email === '' || $password === '') {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Email et mot de passe requis.']);
            exit();
        }

        $st = $pdo->prepare("SELECT * FROM organization_users WHERE LOWER(email) = ? LIMIT 1");
        $st->execute([$email]);
        $user = $st->fetch(PDO::FETCH_ASSOC);

        if (!$user || !password_verify($password, $user['password_hash'])) {
            http_response_code(401);
            echo json_encode(['success' => false, 'error' => 'Identifiants incorrects.']);
            exit();
        }

        $stO = $pdo->prepare("SELECT * FROM organizations WHERE id = ? LIMIT 1");
        $stO->execute([$user['organization_id']]);
        $org = $stO->fetch(PDO::FETCH_ASSOC);
        if (!$org) {
            http_response_code(403);
            echo json_encode(['success' => false, 'error' => 'Organisation associée introuvable.']);
            exit();
        }
        if ($org['status'] === 'suspended') {
            http_response_code(403);
            echo json_encode(['success' => false, 'code' => 'ORGANIZATION_SUSPENDED', 'error' => "Votre organisation est actuellement suspendue. Veuillez contacter MDIV."]);
            exit();
        }
        if ($user['status'] === 'suspended') {
            http_response_code(403);
            echo json_encode(['success' => false, 'code' => 'ACCOUNT_SUSPENDED', 'error' => "Votre compte est actuellement suspendu. Veuillez contacter MDIV."]);
            exit();
        }

        $pdo->prepare("UPDATE organization_users SET last_login_at = NOW() WHERE id = ?")->execute([$user['id']]);

        $token = generate_jwt([
            'account_type' => 'business',
            'user_id' => intval($user['id']),
            'organization_id' => intval($org['id']),
            'email' => $user['email'],
            'role' => $user['role'] ?? 'ORG_ADMIN',
        ]);

        setcookie('mdiv_business_jwt', $token, [
            'expires' => time() + 86400 * 7,
            'path' => '/',
            'httponly' => true,
            'samesite' => 'Lax',
        ]);

        write_security_audit_log($pdo, [
            'actor_type' => 'business_user',
            'actor_id' => intval($user['id']),
            'actor_email' => $user['email'],
            'organization_id' => intval($org['id']),
            'action' => 'BUSINESS_LOGIN',
            'resource_type' => 'session',
            'resource_id' => $user['id'],
        ]);

        echo json_encode([
            'success' => true,
            'token' => $token,
            'user' => format_biz_user($user),
            'organization' => $org,
            'permissions' => get_org_permissions_matrix($pdo, intval($org['id'])),
        ]);
        exit();
    }

    if ($action === 'logout') {
        setcookie('mdiv_business_jwt', '', ['expires' => time() - 3600, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax']);
        echo json_encode(['success' => true, 'message' => 'Déconnexion réussie.']);
        exit();
    }

    if ($action === 'me' || $action === 'check') {
        $actor = require_rbac_actor($pdo, 'business');
        if ($actor['account_type'] !== 'business_user') {
            http_response_code(403);
            echo json_encode(['success' => false, 'code' => 'BUSINESS_ACCOUNT_REQUIRED', 'error' => 'Compte Business requis.']);
            exit();
        }
        $stU = $pdo->prepare("SELECT * FROM organization_users WHERE id = ?");
        $stU->execute([$actor['actor_id']]);
        $user = $stU->fetch(PDO::FETCH_ASSOC);
        $stO = $pdo->prepare("SELECT * FROM organizations WHERE id = ?");
        $stO->execute([$actor['organization_id']]);
        $org = $stO->fetch(PDO::FETCH_ASSOC);

        echo json_encode([
            'success' => true,
            'authenticated' => true,
            'user' => format_biz_user($user),
            'organization' => $org,
            'permissions' => get_org_permissions_matrix($pdo, intval($org['id'])),
        ]);
        exit();
    }

    if ($action === 'change_password' && $_SERVER['REQUEST_METHOD'] === 'POST') {
        $actor = require_rbac_actor($pdo, 'business');
        if ($actor['account_type'] !== 'business_user') {
            http_response_code(403);
            echo json_encode(['success' => false, 'error' => 'Réservé aux comptes Business.']);
            exit();
        }
        $current = (string)($data['current_password'] ?? '');
        $next = (string)($data['new_password'] ?? '');
        if (strlen($next) < 8) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Le nouveau mot de passe doit contenir au moins 8 caractères.']);
            exit();
        }
        $stU = $pdo->prepare("SELECT * FROM organization_users WHERE id = ?");
        $stU->execute([$actor['actor_id']]);
        $user = $stU->fetch(PDO::FETCH_ASSOC);
        if (!$user || !password_verify($current, $user['password_hash'])) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Mot de passe actuel incorrect.']);
            exit();
        }
        $pdo->prepare("UPDATE organization_users SET password_hash = ?, must_change_password = 0, updated_at = NOW() WHERE id = ?")
            ->execute([password_hash($next, PASSWORD_BCRYPT), $user['id']]);
        write_security_audit_log($pdo, [
            'actor_type' => 'business_user',
            'actor_id' => $actor['actor_id'],
            'actor_email' => $actor['email'],
            'organization_id' => $actor['organization_id'],
            'action' => 'CHANGE_PASSWORD',
            'resource_type' => 'organization_user',
            'resource_id' => $user['id'],
        ]);
        echo json_encode(['success' => true, 'message' => 'Mot de passe mis à jour avec succès.']);
        exit();
    }

    if ($action === 'forgot_password' && $_SERVER['REQUEST_METHOD'] === 'POST') {
        $email = strtolower(trim($data['email'] ?? ''));
        $st = $pdo->prepare("SELECT id, organization_id, email FROM organization_users WHERE LOWER(email) = ? LIMIT 1");
        $st->execute([$email]);
        $user = $st->fetch(PDO::FETCH_ASSOC);
        if ($user) {
            $token = bin2hex(random_bytes(20));
            $expires = date('Y-m-d H:i:s', time() + 3600);
            $pdo->prepare("UPDATE organization_users SET reset_token = ?, reset_expires = ? WHERE id = ?")->execute([$token, $expires, $user['id']]);
            @mail($user['email'], "Réinitialisation mot de passe — Espace Business MDIV", "Votre jeton de réinitialisation (valable 1h) : $token", "From: MDIV Network <contact@mdiv-business.com>\r\n");
        }
        echo json_encode(['success' => true, 'message' => 'Si un compte correspond, un lien de réinitialisation a été envoyé.']);
        exit();
    }

    if ($action === 'reset_password' && $_SERVER['REQUEST_METHOD'] === 'POST') {
        $token = trim($data['token'] ?? '');
        $next = (string)($data['new_password'] ?? '');
        if ($token === '' || strlen($next) < 8) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Jeton valide et nouveau mot de passe (8+ car.) requis.']);
            exit();
        }
        $st = $pdo->prepare("SELECT id FROM organization_users WHERE reset_token = ? AND reset_expires > NOW() LIMIT 1");
        $st->execute([$token]);
        $user = $st->fetch(PDO::FETCH_ASSOC);
        if (!$user) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Lien invalide ou expiré.']);
            exit();
        }
        $pdo->prepare("UPDATE organization_users SET password_hash = ?, must_change_password = 0, reset_token = NULL, reset_expires = NULL, updated_at = NOW() WHERE id = ?")
            ->execute([password_hash($next, PASSWORD_BCRYPT), $user['id']]);
        echo json_encode(['success' => true, 'message' => 'Mot de passe réinitialisé avec succès.']);
        exit();
    }

    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Action invalide']);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
