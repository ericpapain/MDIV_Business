<?php
// public/api/hero_media.php
// CMS Diaporama Hero dynamique (lecture publique + gestion strictement réservée MDIV Admin)

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, x-auth-token');
header('Access-Control-Allow-Credentials: true');
header('Content-Type: application/json; charset=UTF-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(200); exit(); }

require_once __DIR__ . '/rbac.php';

$pdo = get_db_connection();
ensure_rbac_tables($pdo);

$action = $_GET['action'] ?? 'list_public';
$raw = file_get_contents('php://input');
$data = json_decode($raw, true) ?: $_POST;
if (empty($action) && !empty($data['action'])) $action = $data['action'];

function format_hero_slide(array $r): array {
    return [
        'id' => intval($r['id']),
        'event_id' => !empty($r['event_id']) ? intval($r['event_id']) : null,
        'source_type' => $r['source_type'] ?? 'replay_gallery',
        'source_label' => $r['source_label'] ?? null,
        'media_type' => ($r['media_type'] ?? 'image') === 'video' ? 'video' : 'image',
        'media_url' => $r['media_url'],
        'poster_url' => $r['poster_url'] ?? null,
        'alt_text' => $r['alt_text'] ?? null,
        'caption' => $r['caption'] ?? null,
        'sort_order' => intval($r['sort_order'] ?? 0),
        'duration_ms' => max(2000, intval($r['duration_ms'] ?? 6000)),
        'transition_type' => $r['transition_type'] ?? 'crossfade',
        'is_active' => !empty($r['is_active']),
        'status' => ($r['status'] ?? 'published') === 'draft' ? 'draft' : 'published',
        'created_at' => $r['created_at'] ?? null,
        'updated_at' => $r['updated_at'] ?? null,
    ];
}

try {
    // 1. Lecture publique (uniquement actifs et publiés)
    if ($action === 'list_public' || $action === 'public') {
        $st = $pdo->query("SELECT * FROM hero_media_slides WHERE is_active = 1 AND status = 'published' AND TRIM(media_url) != '' ORDER BY sort_order ASC, id ASC");
        $rows = $st ? $st->fetchAll(PDO::FETCH_ASSOC) : [];
        echo json_encode(['success' => true, 'data' => array_map('format_hero_slide', $rows)]);
        exit();
    }

    // Toutes les actions d'administration exigent MDIV Admin
    $actor = require_mdiv_admin($pdo);

    if ($action === 'list_admin') {
        $st = $pdo->query("SELECT * FROM hero_media_slides ORDER BY sort_order ASC, id ASC");
        $rows = $st ? $st->fetchAll(PDO::FETCH_ASSOC) : [];
        echo json_encode(['success' => true, 'data' => array_map('format_hero_slide', $rows)]);
        exit();
    }

    if ($action === 'list_gallery_sources') {
        $stS = $pdo->query("SELECT * FROM hero_media_slides");
        $slideMap = [];
        if ($stS) {
            foreach ($stS->fetchAll(PDO::FETCH_ASSOC) as $s) {
                $slideMap[trim($s['media_url'])] = $s;
            }
        }
        $stE = $pdo->query("SELECT id, title, type, image_url, replay_data FROM events ORDER BY date DESC");
        $events = $stE ? $stE->fetchAll(PDO::FETCH_ASSOC) : [];
        $candidates = [];
        $seen = [];

        $push = function ($url, $mType, $evId, $srcType, $label, $poster = null) use (&$candidates, &$seen, $slideMap) {
            $clean = trim((string)$url);
            if ($clean === '' || isset($seen[$clean])) return;
            $seen[$clean] = true;
            $existing = $slideMap[$clean] ?? null;
            $candidates[] = [
                'media_url' => $clean,
                'media_type' => $mType,
                'event_id' => $evId,
                'source_type' => $srcType,
                'source_label' => $label,
                'poster_url' => $poster,
                'slide_id' => $existing ? intval($existing['id']) : null,
                'is_in_hero' => $existing ? !empty($existing['is_active']) : false,
                'is_active' => $existing ? !empty($existing['is_active']) : false,
                'sort_order' => $existing ? intval($existing['sort_order']) : 999,
            ];
        };

        foreach ($events as $ev) {
            $evId = intval($ev['id']);
            $isSejour = stripos((string)($ev['type'] ?? ''), 'sejour') !== false || stripos((string)($ev['type'] ?? ''), 'séjour') !== false;
            $srcType = $isSejour ? 'sejour' : 'event';
            $label = ($isSejour ? 'Séjour' : 'Événement') . ' · ' . ($ev['title'] ?? "#$evId");
            if (!empty($ev['image_url'])) $push($ev['image_url'], 'image', $evId, $srcType, $label);
            if (!empty($ev['replay_data'])) {
                $replay = is_string($ev['replay_data']) ? json_decode($ev['replay_data'], true) : $ev['replay_data'];
                if (is_array($replay)) {
                    if (!empty($replay['hero_video_url']) && preg_match('/\.(mp4|webm|ogg)(\?.*)?$/i', $replay['hero_video_url'])) {
                        $push($replay['hero_video_url'], 'video', $evId, 'replay_gallery', "$label (Vidéo Replay)", $ev['image_url'] ?? null);
                    }
                    if (!empty($replay['photos']) && is_array($replay['photos'])) {
                        foreach ($replay['photos'] as $pUrl) {
                            if (is_string($pUrl) && trim($pUrl) !== '') $push($pUrl, 'image', $evId, 'replay_gallery', "$label (Galerie)");
                        }
                    }
                    if (!empty($replay['highlights']) && is_array($replay['highlights'])) {
                        foreach ($replay['highlights'] as $h) {
                            if (!empty($h['image_url'])) $push($h['image_url'], 'image', $evId, 'replay_gallery', "$label (Moment fort)");
                        }
                    }
                }
            }
        }
        echo json_encode(['success' => true, 'data' => $candidates]);
        exit();
    }

    if (($action === 'save_slide' || $action === 'toggle_gallery_media') && $_SERVER['REQUEST_METHOD'] === 'POST') {
        $mediaUrl = trim((string)($data['media_url'] ?? ''));
        if ($mediaUrl === '') { http_response_code(400); echo json_encode(['success' => false, 'error' => 'media_url requis']); exit(); }

        $id = !empty($data['id']) ? intval($data['id']) : 0;
        if ($id > 0) {
            $st = $pdo->prepare("SELECT * FROM hero_media_slides WHERE id = ? LIMIT 1");
            $st->execute([$id]);
        } else {
            $st = $pdo->prepare("SELECT * FROM hero_media_slides WHERE media_url = ? LIMIT 1");
            $st->execute([$mediaUrl]);
        }
        $existing = $st->fetch(PDO::FETCH_ASSOC);

        $isVideo = ($data['media_type'] ?? '') === 'video' || preg_match('/\.(mp4|webm|ogg)(\?.*)?$/i', $mediaUrl);
        $mediaType = $isVideo ? 'video' : 'image';

        if ($existing) {
            $upd = $pdo->prepare("UPDATE hero_media_slides SET event_id=?, source_type=?, source_label=?, media_type=?, media_url=?, poster_url=?, alt_text=?, caption=?, sort_order=?, duration_ms=?, transition_type=?, is_active=?, status=?, updated_at=NOW() WHERE id=?");
            $upd->execute([
                array_key_exists('event_id', $data) ? ($data['event_id'] ? intval($data['event_id']) : null) : $existing['event_id'],
                $data['source_type'] ?? $existing['source_type'],
                array_key_exists('source_label', $data) ? $data['source_label'] : $existing['source_label'],
                $mediaType,
                $mediaUrl,
                array_key_exists('poster_url', $data) ? $data['poster_url'] : $existing['poster_url'],
                array_key_exists('alt_text', $data) ? $data['alt_text'] : $existing['alt_text'],
                array_key_exists('caption', $data) ? $data['caption'] : $existing['caption'],
                isset($data['sort_order']) ? intval($data['sort_order']) : intval($existing['sort_order']),
                isset($data['duration_ms']) ? max(2000, intval($data['duration_ms'])) : intval($existing['duration_ms']),
                $data['transition_type'] ?? $existing['transition_type'],
                isset($data['is_active']) ? ($data['is_active'] ? 1 : 0) : intval($existing['is_active']),
                $data['status'] ?? $existing['status'],
                intval($existing['id']),
            ]);
            $stR = $pdo->prepare("SELECT * FROM hero_media_slides WHERE id = ?");
            $stR->execute([intval($existing['id'])]);
            echo json_encode(['success' => true, 'data' => format_hero_slide($stR->fetch(PDO::FETCH_ASSOC))]);
            exit();
        }

        if ($action === 'toggle_gallery_media' && empty($data['is_active'])) {
            echo json_encode(['success' => true, 'data' => ['removed' => true, 'media_url' => $mediaUrl]]);
            exit();
        }

        $maxOrder = (int)$pdo->query("SELECT COALESCE(MAX(sort_order), 0) FROM hero_media_slides")->fetchColumn();
        $ins = $pdo->prepare("INSERT INTO hero_media_slides (event_id, source_type, source_label, media_type, media_url, poster_url, alt_text, caption, sort_order, duration_ms, transition_type, is_active, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())");
        $ins->execute([
            !empty($data['event_id']) ? intval($data['event_id']) : null,
            $data['source_type'] ?? 'replay_gallery',
            $data['source_label'] ?? null,
            $mediaType,
            $mediaUrl,
            $data['poster_url'] ?? null,
            $data['alt_text'] ?? null,
            $data['caption'] ?? null,
            isset($data['sort_order']) ? intval($data['sort_order']) : ($maxOrder + 1),
            max(2000, intval($data['duration_ms'] ?? 6000)),
            $data['transition_type'] ?? 'crossfade',
            (!isset($data['is_active']) || $data['is_active']) ? 1 : 0,
            ($data['status'] ?? 'published') === 'draft' ? 'draft' : 'published',
        ]);
        $newId = (int)$pdo->lastInsertId();
        $stR = $pdo->prepare("SELECT * FROM hero_media_slides WHERE id = ?");
        $stR->execute([$newId]);
        echo json_encode(['success' => true, 'data' => format_hero_slide($stR->fetch(PDO::FETCH_ASSOC))]);
        exit();
    }

    if ($action === 'reorder_slides' && $_SERVER['REQUEST_METHOD'] === 'POST') {
        $ids = is_array($data['ordered_ids'] ?? null) ? $data['ordered_ids'] : [];
        $upd = $pdo->prepare("UPDATE hero_media_slides SET sort_order = ?, updated_at = NOW() WHERE id = ?");
        foreach ($ids as $idx => $sid) {
            $upd->execute([$idx + 1, intval($sid)]);
        }
        $st = $pdo->query("SELECT * FROM hero_media_slides ORDER BY sort_order ASC, id ASC");
        echo json_encode(['success' => true, 'data' => array_map('format_hero_slide', $st->fetchAll(PDO::FETCH_ASSOC))]);
        exit();
    }

    if ($action === 'delete_slide' && $_SERVER['REQUEST_METHOD'] === 'POST') {
        $id = intval($data['id'] ?? ($_GET['id'] ?? 0));
        $pdo->prepare("DELETE FROM hero_media_slides WHERE id = ?")->execute([$id]);
        echo json_encode(['success' => true, 'message' => 'Média retiré du Hero (fichier original conservé).']);
        exit();
    }

    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Action hero_media inconnue']);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
