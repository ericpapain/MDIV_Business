<?php
// public/api/business.php
// Espace Business cloisonné par organisation + contrôle strict des permissions côté serveur

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, x-auth-token');
header('Access-Control-Allow-Credentials: true');
header('Content-Type: application/json; charset=UTF-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(200); exit(); }

require_once __DIR__ . '/rbac.php';

$pdo = get_db_connection();
ensure_rbac_tables($pdo);

$actor = require_rbac_actor($pdo, 'business');
$orgId = intval($actor['organization_id']);

$action = $_GET['action'] ?? 'dashboard';
$raw = file_get_contents('php://input');
$data = json_decode($raw, true) ?: $_POST;
if (empty($action) && !empty($data['action'])) $action = $data['action'];

try {
    // Interdiction absolue d'auto-élévation de privilèges
    if (in_array($action, ['save_permissions', 'create_organization', 'create_user'])) {
        http_response_code(403);
        echo json_encode(['success' => false, 'code' => 'ADMIN_ONLY', 'error' => "Opération réservée à l'administration MDIV."]);
        exit();
    }

    if ($action === 'dashboard') {
        $stO = $pdo->prepare("SELECT * FROM organizations WHERE id = ? LIMIT 1");
        $stO->execute([$orgId]);
        $org = $stO->fetch(PDO::FETCH_ASSOC);
        $perms = get_org_permissions_matrix($pdo, $orgId);
        $canViewEvents = $actor['account_type'] === 'mdiv_admin' || !empty($perms['general']['events']['can_view']);
        $canViewAtt = $actor['account_type'] === 'mdiv_admin' || ($canViewEvents && !empty($perms['event_modules']['attendees_crm']['can_view']));
        $canViewCafe = $actor['account_type'] === 'mdiv_admin' || !empty($perms['general']['cafe_rencontre']['can_view']);
        $canViewCafeReq = $actor['account_type'] === 'mdiv_admin' || !empty($perms['general']['cafe_rencontre_requests']['can_view']);

        $eventsCount = null;
        $upcomingCount = null;
        $publishedCount = null;
        $attendeesCount = null;
        $cafeCampaignsCount = null;
        $cafeActiveCampaignsCount = null;
        $cafeRequestsCount = null;
        $cafeNewRequestsCount = null;
        $upcoming = [];
        $recentRegs = [];
        $recentCafeRequests = [];

        if ($canViewEvents) {
            $stE = $pdo->prepare("SELECT e.*, (SELECT COUNT(*) FROM event_attendees ea WHERE ea.event_id = e.id AND ea.status NOT IN ('cancelled','rejected','abandoned')) as attendees_count FROM events e WHERE e.organization_id = ? ORDER BY e.date ASC");
            $stE->execute([$orgId]);
            $orgEvents = $stE->fetchAll(PDO::FETCH_ASSOC);
            $eventsCount = count($orgEvents);
            $publishedCount = count(array_filter($orgEvents, fn($e) => ($e['publication_status'] ?? 'published') === 'published'));
            $now = time();
            $upcoming = array_slice(array_values(array_filter($orgEvents, fn($e) => strtotime($e['date']) >= $now && ($e['publication_status'] ?? 'published') !== 'archived')), 0, 6);
            $upcomingCount = count($upcoming);
        }

        if ($canViewAtt) {
            $stA = $pdo->prepare("SELECT ea.id, ea.event_id, e.title as event_title, ea.first_name, ea.last_name, ea.email, ea.company, ea.status, ea.created_at FROM event_attendees ea INNER JOIN events e ON e.id = ea.event_id WHERE e.organization_id = ? AND ea.status NOT IN ('cancelled','rejected','abandoned') ORDER BY ea.created_at DESC LIMIT 10");
            $stA->execute([$orgId]);
            $recentRegs = $stA->fetchAll(PDO::FETCH_ASSOC);
            $stAC = $pdo->prepare("SELECT COUNT(*) FROM event_attendees ea INNER JOIN events e ON e.id = ea.event_id WHERE e.organization_id = ? AND ea.status NOT IN ('cancelled','rejected','abandoned')");
            $stAC->execute([$orgId]);
            $attendeesCount = (int)$stAC->fetchColumn();
        }

        if ($canViewCafe) {
            try {
                $stC = $pdo->prepare("SELECT is_active FROM cafe_rencontre_campaigns WHERE organization_id = ?");
                $stC->execute([$orgId]);
                $camps = $stC->fetchAll(PDO::FETCH_ASSOC);
                $cafeCampaignsCount = count($camps);
                $cafeActiveCampaignsCount = count(array_filter($camps, fn($c) => !empty($c['is_active'])));
            } catch (Throwable $ignore) {
                $cafeCampaignsCount = 0;
                $cafeActiveCampaignsCount = 0;
            }
        }

        if ($canViewCafeReq) {
            try {
                $stCR = $pdo->prepare("SELECT r.*, c.title AS campaign_title, s.display_name AS speaker_name FROM cafe_rencontre_requests r INNER JOIN cafe_rencontre_campaigns c ON c.id = r.campaign_id LEFT JOIN cafe_rencontre_speakers s ON s.id = r.speaker_id WHERE c.organization_id = ? ORDER BY r.created_at DESC LIMIT 6");
                $stCR->execute([$orgId]);
                $recentCafeRequests = $stCR->fetchAll(PDO::FETCH_ASSOC);

                $stCRC = $pdo->prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN r.status = 'new' THEN 1 ELSE 0 END) AS new_cnt FROM cafe_rencontre_requests r INNER JOIN cafe_rencontre_campaigns c ON c.id = r.campaign_id WHERE c.organization_id = ?");
                $stCRC->execute([$orgId]);
                $crRow = $stCRC->fetch(PDO::FETCH_ASSOC);
                $cafeRequestsCount = intval($crRow['total'] ?? 0);
                $cafeNewRequestsCount = intval($crRow['new_cnt'] ?? 0);
            } catch (Throwable $ignore) {
                $cafeRequestsCount = 0;
                $cafeNewRequestsCount = 0;
            }
        }

        echo json_encode([
            'success' => true,
            'data' => [
                'organization' => $org,
                'permissions' => $perms,
                'stats' => [
                    'events_count' => $eventsCount,
                    'upcoming_events_count' => $upcomingCount,
                    'published_events_count' => $publishedCount,
                    'attendees_count' => $attendeesCount,
                    'cafe_campaigns_count' => $cafeCampaignsCount,
                    'cafe_active_campaigns_count' => $cafeActiveCampaignsCount,
                    'cafe_requests_count' => $cafeRequestsCount,
                    'cafe_new_requests_count' => $cafeNewRequestsCount,
                ],
                'upcoming_events' => $upcoming,
                'recent_registrations' => $recentRegs,
                'recent_cafe_requests' => $recentCafeRequests,
            ],
        ]);
        exit();
    }

    if ($action === 'organization') {
        if ($_SERVER['REQUEST_METHOD'] === 'GET') {
            $stO = $pdo->prepare("SELECT * FROM organizations WHERE id = ? LIMIT 1");
            $stO->execute([$orgId]);
            echo json_encode(['success' => true, 'data' => $stO->fetch(PDO::FETCH_ASSOC)]);
            exit();
        }
        if ($_SERVER['REQUEST_METHOD'] === 'POST') {
            if (isset($data['permissions']) || isset($data['status'])) {
                http_response_code(403);
                echo json_encode(['success' => false, 'code' => 'FORBIDDEN_FIELD', 'error' => 'Modification des permissions ou du statut interdite.']);
                exit();
            }
            $upd = $pdo->prepare("UPDATE organizations SET description=?, address=?, country=?, phone=?, contact_name=?, logo_url=?, extra_info=?, updated_at=NOW() WHERE id=?");
            $upd->execute([
                $data['description'] ?? null,
                $data['address'] ?? null,
                $data['country'] ?? 'France',
                $data['phone'] ?? null,
                $data['contact_name'] ?? '',
                $data['logo_url'] ?? null,
                $data['extra_info'] ?? null,
                $orgId,
            ]);
            $stO = $pdo->prepare("SELECT * FROM organizations WHERE id = ? LIMIT 1");
            $stO->execute([$orgId]);
            echo json_encode(['success' => true, 'data' => $stO->fetch(PDO::FETCH_ASSOC)]);
            exit();
        }
    }

    if ($action === 'events') {
        assert_general_permission($pdo, $actor, 'events', 'view');
        $st = $pdo->prepare("SELECT e.*, o.name as organization_name, (SELECT COUNT(*) FROM event_attendees ea WHERE ea.event_id = e.id AND ea.status NOT IN ('cancelled','rejected','abandoned')) as attendees_count FROM events e LEFT JOIN organizations o ON o.id = e.organization_id WHERE e.organization_id = ? ORDER BY e.date ASC");
        $st->execute([$orgId]);
        $all = $st->fetchAll(PDO::FETCH_ASSOC);
        $now = time();
        foreach ($all as &$ev) {
            if (!empty($ev['features_config']) && is_string($ev['features_config'])) $ev['features_config'] = json_decode($ev['features_config'], true);
            $ev['attendees_count'] = intval($ev['attendees_count'] ?? 0);
            $ev['remaining_seats'] = !empty($ev['max_attendees']) ? max(0, intval($ev['max_attendees']) - $ev['attendees_count']) : null;
        }
        unset($ev);
        $upcoming = array_values(array_filter($all, fn($e) => strtotime($e['date']) >= $now && ($e['publication_status'] ?? 'published') !== 'archived'));
        $past = array_values(array_filter($all, fn($e) => strtotime($e['date']) < $now || ($e['publication_status'] ?? 'published') === 'archived'));
        echo json_encode(['success' => true, 'data' => ['upcoming' => $upcoming, 'past' => $past]]);
        exit();
    }

    if ($action === 'create_event' && $_SERVER['REQUEST_METHOD'] === 'POST') {
        assert_general_permission($pdo, $actor, 'events', 'create');
        $pubStatus = $actor['account_type'] === 'mdiv_admin'
            ? ($data['publication_status'] ?? 'published')
            : (($data['publication_status'] ?? 'draft') === 'pending_review' ? 'pending_review' : 'draft');

        $stmt = $pdo->prepare("INSERT INTO events (organization_id, created_by_user_id, publication_status, title, title_en, date, location, description, description_en, type, image_url, price, billetterie_url, program, event_code, max_attendees, is_registration_open, features_config, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())");
        $stmt->execute([
            $orgId,
            $actor['actor_id'],
            $pubStatus,
            trim($data['title'] ?? 'Nouvel Événement'),
            $data['title_en'] ?? '',
            $data['date'] ?? date('Y-m-d H:i:s'),
            $data['location'] ?? '',
            $data['description'] ?? '',
            $data['description_en'] ?? '',
            $data['type'] ?? 'Événement',
            $data['image_url'] ?? '',
            $data['price'] ?? '',
            $data['billetterie_url'] ?? '',
            isset($data['program']) ? json_encode($data['program']) : null,
            $data['event_code'] ?? '',
            !empty($data['max_attendees']) ? intval($data['max_attendees']) : null,
            isset($data['is_registration_open']) ? ($data['is_registration_open'] ? 1 : 0) : 1,
            isset($data['features_config']) ? json_encode($data['features_config']) : null,
        ]);
        $newId = (int)$pdo->lastInsertId();
        write_security_audit_log($pdo, [
            'actor_type' => $actor['account_type'],
            'actor_id' => $actor['actor_id'],
            'actor_email' => $actor['email'],
            'organization_id' => $orgId,
            'action' => 'CREATE_EVENT',
            'resource_type' => 'event',
            'resource_id' => $newId,
        ]);
        http_response_code(201);
        echo json_encode(['success' => true, 'id' => $newId]);
        exit();
    }

    if ($action === 'update_event' && $_SERVER['REQUEST_METHOD'] === 'POST') {
        assert_general_permission($pdo, $actor, 'events', 'edit');
        $eventId = intval($data['id'] ?? 0);
        $existing = assert_event_ownership($pdo, $actor, $eventId);

        if (isset($data['organization_id']) && intval($data['organization_id']) !== intval($existing['organization_id'])) {
            http_response_code(403);
            echo json_encode(['success' => false, 'code' => 'FORBIDDEN_OWNERSHIP_CHANGE', 'error' => "Changement d'organisation propriétaire interdit."]);
            exit();
        }

        $nextPub = $existing['publication_status'] ?? 'draft';
        if ($actor['account_type'] === 'mdiv_admin' && !empty($data['publication_status'])) {
            $nextPub = $data['publication_status'];
        } elseif (in_array($data['publication_status'] ?? '', ['draft', 'pending_review', 'archived'])) {
            $nextPub = $data['publication_status'];
        }

        $upd = $pdo->prepare("UPDATE events SET title=?, title_en=?, date=?, location=?, description=?, description_en=?, type=?, image_url=?, price=?, billetterie_url=?, program=?, event_code=?, max_attendees=?, is_registration_open=?, features_config=?, publication_status=?, updated_at=NOW() WHERE id=? AND organization_id=?");
        $upd->execute([
            $data['title'] ?? $existing['title'],
            $data['title_en'] ?? $existing['title_en'],
            $data['date'] ?? $existing['date'],
            $data['location'] ?? $existing['location'],
            $data['description'] ?? $existing['description'],
            $data['description_en'] ?? $existing['description_en'],
            $data['type'] ?? $existing['type'],
            $data['image_url'] ?? $existing['image_url'],
            $data['price'] ?? $existing['price'],
            $data['billetterie_url'] ?? $existing['billetterie_url'],
            isset($data['program']) ? json_encode($data['program']) : $existing['program'],
            $data['event_code'] ?? $existing['event_code'],
            array_key_exists('max_attendees', $data) ? (!empty($data['max_attendees']) ? intval($data['max_attendees']) : null) : $existing['max_attendees'],
            array_key_exists('is_registration_open', $data) ? ($data['is_registration_open'] ? 1 : 0) : $existing['is_registration_open'],
            isset($data['features_config']) ? json_encode($data['features_config']) : $existing['features_config'],
            $nextPub,
            $eventId,
            intval($existing['organization_id']),
        ]);
        echo json_encode(['success' => true]);
        exit();
    }

    if ($action === 'delete_event' && $_SERVER['REQUEST_METHOD'] === 'POST') {
        assert_general_permission($pdo, $actor, 'events', 'delete');
        $eventId = intval($data['id'] ?? ($_GET['id'] ?? 0));
        $existing = assert_event_ownership($pdo, $actor, $eventId);
        $pdo->prepare("DELETE FROM events WHERE id = ? AND organization_id = ?")->execute([$eventId, intval($existing['organization_id'])]);
        write_security_audit_log($pdo, [
            'actor_type' => $actor['account_type'],
            'actor_id' => $actor['actor_id'],
            'actor_email' => $actor['email'],
            'organization_id' => $orgId,
            'action' => 'DELETE_EVENT',
            'resource_type' => 'event',
            'resource_id' => $eventId,
        ]);
        echo json_encode(['success' => true]);
        exit();
    }

    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Action business non reconnue']);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
