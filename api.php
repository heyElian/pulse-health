<?php
declare(strict_types=1);

@ini_set('display_errors', '0');
error_reporting(E_ALL);

if (extension_loaded('zlib') && !headers_sent() && strpos($_SERVER['HTTP_ACCEPT_ENCODING'] ?? '', 'gzip') !== false) {
    @ob_start('ob_gzhandler');
}

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

require_once __DIR__ . '/lib/HealthParser.php';

function jsonOut($data, int $code = 200): void
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function safeId(string $id): string
{
    return preg_replace('/[^a-zA-Z0-9_-]/', '', $id);
}

function getEphemeralTmpDir(): string
{
    $tmp = rtrim(sys_get_temp_dir(), '/\\');
    if ($tmp === '' || !is_dir($tmp) || !is_writable($tmp)) {
        jsonOut(['error' => 'Server temporary directory (sys_get_temp_dir) is not writable.'], 500);
    }
    return $tmp;
}

function sweepStaleTempFiles(string $tmpDir): void
{
    $cutoff = time() - 1800; // 30 min max lifetime for abandoned uploads
    foreach (glob($tmpDir . '/pulse_ephemeral_*') ?: [] as $path) {
        if (is_file($path) && @filemtime($path) < $cutoff) {
            @unlink($path);
        }
    }
}

$action = $_GET['action'] ?? '';

try {
    switch ($action) {
        case 'health': {
            jsonOut([
                'ok' => true,
                'stateless' => true,
                'extensions' => [
                    'zip' => class_exists('ZipArchive'),
                    'xmlreader' => class_exists('XMLReader'),
                ],
            ]);
        }

        case 'upload_chunk': {
            if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
                jsonOut(['error' => 'POST required'], 405);
            }
            $uploadId = safeId($_POST['uploadId'] ?? '');
            $chunkIndex = (int)($_POST['chunkIndex'] ?? -1);
            $totalChunks = (int)($_POST['totalChunks'] ?? 0);
            $origName = basename((string)($_POST['filename'] ?? 'export.zip'));
            $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));

            if ($uploadId === '' || $chunkIndex < 0 || $totalChunks <= 0 || !in_array($ext, ['zip', 'xml'], true)) {
                jsonOut(['error' => 'Invalid chunk parameters or unsupported file extension (.zip / .xml required).'], 400);
            }
            if (empty($_FILES['chunk']) || $_FILES['chunk']['error'] !== UPLOAD_ERR_OK) {
                $errCode = $_FILES['chunk']['error'] ?? -1;
                jsonOut(['error' => "Chunk upload failed (PHP upload error {$errCode})."], 400);
            }

            $tmpDir = getEphemeralTmpDir();
            if ($chunkIndex === 0) {
                sweepStaleTempFiles($tmpDir);
            }

            $partPath = $tmpDir . '/pulse_ephemeral_' . $uploadId . '.part';
            $in = @fopen($_FILES['chunk']['tmp_name'], 'rb');
            $mode = $chunkIndex === 0 ? 'wb' : 'ab';
            $out = @fopen($partPath, $mode);
            if (!$in || !$out) {
                $lastErr = error_get_last()['message'] ?? 'permission denied';
                if ($in) fclose($in);
                if ($out) fclose($out);
                jsonOut(['error' => "Unable to write temporary chunk ({$lastErr})."], 500);
            }
            stream_copy_to_stream($in, $out);
            fclose($in);
            fclose($out);

            if ($chunkIndex === $totalChunks - 1) {
                $token = 'pulse_ephemeral_' . $uploadId . '.' . $ext;
                $finalPath = $tmpDir . '/' . $token;
                if (!@rename($partPath, $finalPath)) {
                    @unlink($partPath);
                    jsonOut(['error' => 'Failed to finalize temporary upload.'], 500);
                }
                jsonOut([
                    'ready' => true,
                    'tempToken' => $token,
                    'displayName' => $origName,
                    'sizeBytes' => (int)filesize($finalPath),
                ]);
            }

            jsonOut(['ready' => false, 'chunkIndex' => $chunkIndex]);
        }

        case 'import': {
            if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
                jsonOut(['error' => 'POST required'], 405);
            }
            $raw = file_get_contents('php://input');
            $jsonBody = ($raw !== false && $raw !== '') ? json_decode($raw, true) : null;
            $body = is_array($jsonBody) ? $jsonBody : $_POST;

            $token = (string)($body['tempToken'] ?? $_POST['tempToken'] ?? $_GET['tempToken'] ?? '');
            $displayName = trim((string)($body['displayName'] ?? $_POST['displayName'] ?? 'Apple Health Export'));

            if ($token === '' && isset($body['file'])) {
                jsonOut(['error' => '前端脚本缓存未更新，请按 Ctrl+Shift+R（Mac: Cmd+Shift+R）强制刷新页面后重新上传。'], 400);
            }
            if (!preg_match('/^pulse_ephemeral_[a-zA-Z0-9_-]+\.(zip|xml)$/', $token)) {
                jsonOut(['error' => 'Invalid or missing temporary upload token.'], 400);
            }

            $tmpDir = getEphemeralTmpDir();
            $targetPath = $tmpDir . '/' . $token;
            if (!is_file($targetPath)) {
                jsonOut(['error' => 'Temporary upload expired or not found. Please upload again.'], 404);
            }

            @set_time_limit(240);
            @ini_set('memory_limit', '512M');

            $bundle = null;
            try {
                $parser = new HealthParser();
                $bundle = $parser->parseFileToBundle($targetPath, $displayName);
            } finally {
                // Guarantee immediate deletion (outside exit() path) so zero user data stays on server
                if (is_file($targetPath)) {
                    @unlink($targetPath);
                }
            }
            jsonOut(['ok' => true, 'bundle' => $bundle]);
        }

        default:
            jsonOut(['error' => 'Unknown action'], 400);
    }
} catch (Throwable $e) {
    jsonOut(['error' => $e->getMessage()], 500);
}
