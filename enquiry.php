<?php
declare(strict_types=1);

header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function respond(int $status, string $code, string $message, bool $duplicate = false): never
{
    http_response_code($status);
    $result = ['ok' => $status === 200, 'code' => $code, 'message' => $message, 'duplicate' => $duplicate];
    if (str_contains($_SERVER['HTTP_ACCEPT'] ?? '', 'application/json')) {
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($result, JSON_UNESCAPED_UNICODE);
    } else {
        header('Content-Type: text/html; charset=utf-8');
        echo '<!doctype html><html lang="en"><meta charset="utf-8">';
        echo '<meta name="viewport" content="width=device-width, initial-scale=1">';
        echo '<title>International Admissions Enquiry</title><main><h1>International Admissions Enquiry</h1><p>';
        echo htmlspecialchars($message, ENT_QUOTES, 'UTF-8');
        echo '</p><p><a href="./#enquire">Return to the enquiry form</a></p>';
        echo '<p><a href="https://rntu.ac.in/enquiry-form">RNTU’s official enquiry form</a></p></main></html>';
    }
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    respond(405, 'method', 'Please submit the enquiry form.');
}
if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 16384) {
    respond(413, 'size', 'Your enquiry is too long. Please shorten the message.');
}

$fetchSite = $_SERVER['HTTP_SEC_FETCH_SITE'] ?? '';
$pageOrigin = rtrim((string) getenv('RNTU_PAGE_ORIGIN'), '/');
$requestOrigin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($fetchSite === 'cross-site' || ($pageOrigin !== '' && $requestOrigin !== $pageOrigin)) {
    respond(403, 'origin', 'Please submit the enquiry from the International Admissions page.');
}

$webhook = (string) getenv('RNTU_ENQUIRY_WEBHOOK');
$token = (string) getenv('RNTU_ENQUIRY_TOKEN');
$dbPath = (string) getenv('RNTU_ENQUIRY_DB');
$validHook = filter_var($webhook, FILTER_VALIDATE_URL) && parse_url($webhook, PHP_URL_SCHEME) === 'https';
if (!$validHook || $token === '' || preg_match('/[\r\n]/', $token) || $dbPath === '' || $pageOrigin === '') {
    respond(503, 'not_configured', 'This form is awaiting its admissions connection. Please use RNTU’s official enquiry form.');
}
if (!function_exists('curl_init') || !extension_loaded('pdo_sqlite') || !function_exists('mb_strlen')) {
    error_log('RNTU enquiry configuration is missing a PHP extension.');
    respond(503, 'setup', 'Enquiry delivery is temporarily unavailable. Please contact International Admissions directly.');
}

function field(string $key, int $max, bool $required = false): string
{
    $value = $_POST[$key] ?? '';
    if (is_string($value)) {
        $value = trim($value);
        if ((!$required || $value !== '') && mb_check_encoding($value, 'UTF-8') && mb_strlen($value, 'UTF-8') <= $max) {
            return $value;
        }
    }
    respond(422, 'validation', 'Check the required fields and shorten any long entries before submitting.');
}

if (field('website', 160) !== '') {
    respond(422, 'validation', 'Please review the enquiry and try again.');
}
if (field('consent', 3, true) !== 'yes') {
    respond(422, 'consent', 'Please agree to be contacted about your enquiry.');
}
$email = field('email', 254, true);
if (!filter_var($email, FILTER_VALIDATE_EMAIL, FILTER_FLAG_EMAIL_UNICODE)) {
    respond(422, 'email', 'Enter a valid email address.');
}
$phoneInput = field('phone', 25, true);
$phone = preg_replace('/[^+0-9]/', '', $phoneInput);
if (!preg_match('/^\+[0-9][0-9 .-]*$/D', $phoneInput) || !preg_match('/^\+[1-9][0-9]{7,14}$/D', $phone)) {
    respond(422, 'phone', 'Enter your phone number with + and the country code.');
}
$programme = field('programme', 50, true);
if (!in_array($programme, ['Undergraduate', 'Postgraduate', 'Diploma', 'Certificate', 'Undecided'], true)) {
    respond(422, 'programme', 'Select an interested programme level.');
}
$requestId = field('request_id', 32);
if ($requestId === '') {
    $requestId = bin2hex(random_bytes(16));
}
if (!preg_match('/^[a-f0-9]{32}$/D', $requestId)) {
    respond(422, 'request_id', 'Reload the page and try again.');
}
$payload = [
    'request_id' => $requestId,
    'source' => 'rntu_international_admissions',
    'full_name' => field('full_name', 120, true),
    'email' => $email,
    'phone' => $phone,
    'country' => field('country', 100, true),
    'qualification' => field('qualification', 140, true),
    'programme' => $programme,
    'preferred_intake' => field('intake', 80),
    'message' => field('message', 2000),
    'contact_consent' => true,
    'consent_version' => 'rntu-eduzina-enquiry-v1',
];

try {
    $db = new PDO('sqlite:' . $dbPath);
    $db->exec('PRAGMA busy_timeout = 3000');
    $db->exec('CREATE TABLE IF NOT EXISTS submissions (id TEXT PRIMARY KEY, client TEXT NOT NULL, attempted_at INTEGER NOT NULL, delivered INTEGER NOT NULL DEFAULT 0)');
    $db->exec('CREATE INDEX IF NOT EXISTS enquiry_client_time ON submissions (client, attempted_at)');
    $db->exec('CREATE INDEX IF NOT EXISTS enquiry_time ON submissions (attempted_at)');

    $now = time();
    $client = hash_hmac('sha256', $_SERVER['REMOTE_ADDR'] ?? 'unknown', $token);
    $db->exec('BEGIN IMMEDIATE');
    $cleanup = $db->prepare('DELETE FROM submissions WHERE attempted_at < ?');
    $cleanup->execute([$now - 86400]);
    $existing = $db->prepare('SELECT attempted_at, delivered FROM submissions WHERE id = ?');
    $existing->execute([$requestId]);
    $previous = $existing->fetch(PDO::FETCH_ASSOC);
    $existing->closeCursor();
    if ($previous && (int) $previous['delivered'] === 1) {
        $db->exec('COMMIT');
        respond(200, 'received', 'Thank you. Your enquiry was received by International Admissions.', true);
    }
    if ($previous && (int) $previous['attempted_at'] > $now - 20) {
        $db->exec('COMMIT');
        header('Retry-After: 20');
        respond(409, 'processing', 'An earlier attempt is still being checked. Wait 20 seconds and try again.');
    }
    $recent = $db->prepare('SELECT COUNT(*) FROM submissions WHERE client = ? AND attempted_at >= ?');
    $recent->execute([$client, $now - 600]);
    $count = (int) $recent->fetchColumn();
    $recent->closeCursor();
    if ($count >= 8) {
        $db->exec('COMMIT');
        header('Retry-After: 600');
        respond(429, 'rate_limit', 'Too many attempts. Try again in ten minutes or contact International Admissions.');
    }
    $reserve = $db->prepare('INSERT INTO submissions (id, client, attempted_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET client = excluded.client, attempted_at = excluded.attempted_at');
    $reserve->execute([$requestId, $client, $now]);
    $db->exec('COMMIT');

    $curl = curl_init($webhook);
    curl_setopt_array($curl, [
        CURLOPT_POST => true,
        CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_CONNECTTIMEOUT => 4,
        CURLOPT_TIMEOUT => 9,
        CURLOPT_RETURNTRANSFER => false,
        CURLOPT_WRITEFUNCTION => static fn($handle, string $chunk): int => strlen($chunk),
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json; charset=utf-8',
            'Authorization: Bearer ' . $token,
            'Idempotency-Key: ' . $requestId,
        ],
        CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
    ]);
    $sent = curl_exec($curl);
    $deliveryStatus = curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
    $deliveryError = curl_errno($curl);
    unset($curl);
    if ($sent === false || $deliveryStatus < 200 || $deliveryStatus >= 300) {
        error_log('RNTU enquiry delivery could not be confirmed. HTTP status: ' . $deliveryStatus . ' cURL error: ' . $deliveryError);
        respond(502, 'delivery', 'We couldn’t confirm delivery. Wait 20 seconds before trying again, or contact International Admissions directly.');
    }
    $mark = $db->prepare('UPDATE submissions SET delivered = 1 WHERE id = ?');
    $mark->execute([$requestId]);
    respond(200, 'received', 'Thank you. Your enquiry was received by International Admissions.');
} catch (Throwable $error) {
    error_log('RNTU enquiry failed during local processing: ' . get_class($error));
    respond(503, 'unavailable', 'Enquiry delivery is temporarily unavailable. Please contact International Admissions directly.');
}
