<?php
/**
 * Streaming Apple Health Export Parser (PHP 7.4+ / 8.x)
 * Supports .zip archives (export.xml / 輸出.xml / 导出.xml + ECG CSV + GPX routes)
 * and standalone XML exports using constant-memory XMLReader streaming.
 */
class HealthParser
{
    public function __construct()
    {
    }

    /**
     * Stream-parse an Apple Health .zip or .xml file directly into a self-contained
     * bundle array without persisting any user data on the server.
     */
    public function parseFileToBundle(string $filePath, string $displayName = ''): array
    {
        if (!is_file($filePath)) {
            throw new RuntimeException("Source file not found: {$filePath}");
        }

        $startedAt = microtime(true);
        $ext = strtolower(pathinfo($filePath, PATHINFO_EXTENSION));
        $zip = null;
        $xmlUri = null;
        $tempXmlPath = null;
        $ecgEntries = [];
        $gpxEntries = [];
        $archiveFiles = [];

        try {
            if ($ext === 'zip') {
                if (!class_exists('ZipArchive')) {
                    throw new RuntimeException('PHP ZipArchive extension (ext-zip) is required.');
                }
                $zip = new ZipArchive();
                $res = $zip->open($filePath);
                if ($res !== true) {
                    throw new RuntimeException("Failed to open ZIP archive (code {$res}).");
                }

                $xmlEntryName = null;
                for ($i = 0; $i < $zip->numFiles; $i++) {
                    $stat = $zip->statIndex($i);
                    $name = $stat['name'];
                    $archiveFiles[] = ['name' => $name, 'size' => (int)$stat['size']];
                    $lower = strtolower($name);

                    if (substr($lower, -4) === '.xml') {
                        $base = basename($lower);
                        if ($base !== 'export_cda.xml') {
                            if ($xmlEntryName === null || in_array($base, ['export.xml', '輸出.xml', '导出.xml', 'output.xml'], true)) {
                                $xmlEntryName = $name;
                            }
                        }
                    } elseif (substr($lower, -4) === '.csv' && strpos($lower, 'electrocardiogram') !== false) {
                        $ecgEntries[] = $name;
                    } elseif (substr($lower, -4) === '.gpx') {
                        $gpxEntries[] = $name;
                    }
                }

                if ($xmlEntryName === null) {
                    throw new RuntimeException('No Apple Health export XML found inside the ZIP archive.');
                }

                $candidateUri = 'zip://' . realpath($filePath) . '#' . $xmlEntryName;
                $probe = new XMLReader();
                if (@$probe->open($candidateUri)) {
                    $probe->close();
                    $xmlUri = $candidateUri;
                } else {
                    $tempXmlPath = sys_get_temp_dir() . '/pulse_xml_' . uniqid('', true) . '.xml';
                    $stream = $zip->getStream($xmlEntryName);
                    if (!$stream) {
                        throw new RuntimeException("Unable to read XML entry: {$xmlEntryName}");
                    }
                    $out = fopen($tempXmlPath, 'wb');
                    stream_copy_to_stream($stream, $out);
                    fclose($out);
                    fclose($stream);
                    $xmlUri = $tempXmlPath;
                }
            } elseif ($ext === 'xml') {
                $xmlUri = $filePath;
                $archiveFiles[] = ['name' => basename($filePath), 'size' => (int)filesize($filePath)];
            } else {
                throw new RuntimeException("Unsupported file type: .{$ext}");
            }

            $parsed = $this->parseXmlStream($xmlUri);

            // Parse ECG CSVs
            sort($ecgEntries);
            $ecgs = [];
            $ecgsMeta = [];
            foreach ($ecgEntries as $idx => $entryName) {
                $rawCsv = $zip->getFromName($entryName);
                if ($rawCsv !== false) {
                    $ecg = $this->parseEcgCsv($rawCsv, basename($entryName), $idx);
                    $ecgs[] = $ecg;
                    $meta = $ecg;
                    unset($meta['samples']);
                    $ecgsMeta[] = $meta;
                }
            }

            // Parse GPX routes
            sort($gpxEntries);
            $routes = [];
            $routesIndex = [];
            foreach ($gpxEntries as $entryName) {
                $rawGpx = $zip->getFromName($entryName);
                if ($rawGpx !== false) {
                    $route = $this->parseGpx($rawGpx, basename($entryName));
                    $slug = preg_replace('/[^a-zA-Z0-9._-]/', '_', basename($entryName));
                    $routes[$slug] = $route;
                    $routesIndex[basename($entryName)] = [
                        'slug' => $slug,
                        'file' => basename($entryName),
                        'pointCount' => count($route['points']),
                        'distanceKm' => $route['stats']['distanceKm'],
                        'elevGainM' => $route['stats']['elevGainM'],
                        'elevLossM' => $route['stats']['elevLossM'],
                        'avgSpeedKmh' => $route['stats']['avgSpeedKmh'],
                        'maxSpeedKmh' => $route['stats']['maxSpeedKmh'],
                        'durationMin' => $route['stats']['durationMin'],
                        'startTime' => $route['stats']['startTime'],
                    ];
                }
            }

            foreach ($parsed['workouts'] as &$w) {
                if (!empty($w['routeFile']) && isset($routesIndex[$w['routeFile']])) {
                    $w['routeSummary'] = $routesIndex[$w['routeFile']];
                }
            }
            unset($w);

            $elapsed = round(microtime(true) - $startedAt, 2);
            $datasetId = 'ds_' . date('Ymd_His') . '_' . substr(md5(($displayName ?: $filePath) . microtime(true)), 0, 6);

            $manifest = [
                'id' => $datasetId,
                'displayName' => $displayName !== '' ? $displayName : basename($filePath),
                'sourceSizeBytes' => (int)filesize($filePath),
                'importedAt' => date('c'),
                'parseSeconds' => $elapsed,
                'exportDate' => $parsed['exportDate'],
                'profile' => $parsed['profile'],
                'latestVitals' => $parsed['latestVitals'],
                'dateRange' => $parsed['dateRange'],
                'counts' => $parsed['counts'],
                'recordTypes' => $parsed['recordTypes'],
                'sources' => $parsed['sources'],
                'archiveFiles' => $archiveFiles,
                'ecgCount' => count($ecgsMeta),
                'routeCount' => count($routesIndex),
                'audiogramCount' => count($parsed['audiograms']),
                'workoutCount' => count($parsed['workouts']),
                'anomalies' => $parsed['anomalies'],
            ];

            return [
                'manifest' => $manifest,
                'daily' => $parsed['daily'],
                'sleep' => $parsed['sleep'],
                'workouts' => $parsed['workouts'],
                'audiograms' => $parsed['audiograms'],
                'ecgsMeta' => $ecgsMeta,
                'ecgs' => $ecgs,
                'routes' => $routes,
                'events' => $parsed['events'],
                'headphones' => $parsed['headphones'],
                'months' => $parsed['months'],
            ];
        } finally {
            if ($zip !== null) {
                @$zip->close();
            }
            if ($tempXmlPath !== null && is_file($tempXmlPath)) {
                @unlink($tempXmlPath);
            }
        }
    }

    private function parseXmlStream(string $xmlUri): array
    {
        if (!class_exists('XMLReader')) {
            throw new RuntimeException('PHP XMLReader extension (ext-xmlreader) is required.');
        }
        $xr = new XMLReader();
        if (!$xr->open($xmlUri, null, LIBXML_NONET | LIBXML_COMPACT)) {
            throw new RuntimeException("Unable to open XML stream: {$xmlUri}");
        }

        $exportDate = null;
        $profile = [];
        $totalRecords = 0;
        $recordTypes = [];
        $sources = [];

        // Hourly deduplication buckets for cumulative metrics: [$type][$hourKey][$source] = sum
        $hourlyCumulative = [
            'steps' => [],
            'distWalk' => [],
            'distCycle' => [],
            'activeKcal' => [],
            'basalKcal' => [],
            'flights' => [],
            'exerciseMin' => [],
            'standMin' => [],
            'daylightMin' => [],
        ];
        $cumulativeMap = [
            'HKQuantityTypeIdentifierStepCount' => 'steps',
            'HKQuantityTypeIdentifierDistanceWalkingRunning' => 'distWalk',
            'HKQuantityTypeIdentifierDistanceCycling' => 'distCycle',
            'HKQuantityTypeIdentifierActiveEnergyBurned' => 'activeKcal',
            'HKQuantityTypeIdentifierBasalEnergyBurned' => 'basalKcal',
            'HKQuantityTypeIdentifierFlightsClimbed' => 'flights',
            'HKQuantityTypeIdentifierAppleExerciseTime' => 'exerciseMin',
            'HKQuantityTypeIdentifierAppleStandTime' => 'standMin',
            'HKQuantityTypeIdentifierTimeInDaylight' => 'daylightMin',
        ];

        // Daily statistical accumulators: [$date][$metric] = [sum, count, min, max]
        $dailyStats = [];
        $statMap = [
            'HKQuantityTypeIdentifierHeartRate' => ['key' => 'hr', 'scale' => 1.0],
            'HKQuantityTypeIdentifierHeartRateVariabilitySDNN' => ['key' => 'hrv', 'scale' => 1.0],
            'HKQuantityTypeIdentifierRestingHeartRate' => ['key' => 'rhr', 'scale' => 1.0],
            'HKQuantityTypeIdentifierWalkingHeartRateAverage' => ['key' => 'whr', 'scale' => 1.0],
            'HKQuantityTypeIdentifierRespiratoryRate' => ['key' => 'resp', 'scale' => 1.0],
            'HKQuantityTypeIdentifierOxygenSaturation' => ['key' => 'spo2', 'scale' => 100.0], // stored 0..1
            'HKQuantityTypeIdentifierAppleSleepingWristTemperature' => ['key' => 'wristTemp', 'scale' => 1.0],
            'HKQuantityTypeIdentifierWalkingSpeed' => ['key' => 'walkSpeed', 'scale' => 1.0],
            'HKQuantityTypeIdentifierWalkingStepLength' => ['key' => 'stepLen', 'scale' => 1.0],
            'HKQuantityTypeIdentifierWalkingDoubleSupportPercentage' => ['key' => 'doubleSupport', 'scale' => 100.0],
            'HKQuantityTypeIdentifierWalkingAsymmetryPercentage' => ['key' => 'asymmetry', 'scale' => 100.0],
            'HKQuantityTypeIdentifierAppleWalkingSteadiness' => ['key' => 'steadiness', 'scale' => 100.0],
            'HKQuantityTypeIdentifierHeadphoneAudioExposure' => ['key' => 'headphoneDb', 'scale' => 1.0],
            'HKQuantityTypeIdentifierEnvironmentalAudioExposure' => ['key' => 'envDb', 'scale' => 1.0],
            'HKQuantityTypeIdentifierEnvironmentalSoundReduction' => ['key' => 'soundRedDb', 'scale' => 1.0],
            'HKQuantityTypeIdentifierPhysicalEffort' => ['key' => 'effort', 'scale' => 1.0],
        ];

        // Latest vitals (tracked with timestamp so chronological order doesn't matter)
        $trackedSeries = [
            'HKQuantityTypeIdentifierHeight' => [],
            'HKQuantityTypeIdentifierBodyMass' => [],
            'HKQuantityTypeIdentifierBodyMassIndex' => [],
            'HKQuantityTypeIdentifierVO2Max' => [],
            'HKQuantityTypeIdentifierAtrialFibrillationBurden' => [],
            'HKQuantityTypeIdentifierSixMinuteWalkTestDistance' => [],
            'HKDataTypeSleepDurationGoal' => [],
        ];

        $events = [
            'highHeartRate' => [],
            'audioExposure' => [],
            'symptoms' => [],
            'vo2Max' => [],
            'afibBurden' => [],
            'bodyMetrics' => [],
        ];

        $activitySummaries = [];
        $sleepByNight = [];
        $workouts = [];
        $audiograms = [];
        $months = [];
        $sourceList = [];
        $sourceIdxMap = [];
        $hpDevices = [];
        $hpDaily = [];
        $hpRawIntervals = [];

        $minDate = null;
        $maxDate = null;

        while ($xr->read()) {
            if ($xr->nodeType !== XMLReader::ELEMENT) {
                continue;
            }
            $nodeName = $xr->name;

            if ($nodeName === 'ExportDate') {
                $exportDate = $xr->getAttribute('value');
                continue;
            }

            if ($nodeName === 'Me') {
                $profile = [
                    'dob' => $xr->getAttribute('HKCharacteristicTypeIdentifierDateOfBirth'),
                    'sex' => $xr->getAttribute('HKCharacteristicTypeIdentifierBiologicalSex'),
                    'bloodType' => $xr->getAttribute('HKCharacteristicTypeIdentifierBloodType'),
                    'skinType' => $xr->getAttribute('HKCharacteristicTypeIdentifierFitzpatrickSkinType'),
                    'cardioMeds' => $xr->getAttribute('HKCharacteristicTypeIdentifierCardioFitnessMedicationsUse'),
                ];
                continue;
            }

            if ($nodeName === 'ActivitySummary') {
                $dc = $xr->getAttribute('dateComponents');
                if ($dc) {
                    $activitySummaries[$dc] = [
                        'move' => round((float)$xr->getAttribute('activeEnergyBurned'), 1),
                        'moveGoal' => round((float)$xr->getAttribute('activeEnergyBurnedGoal'), 1),
                        'ex' => round((float)$xr->getAttribute('appleExerciseTime'), 1),
                        'exGoal' => round((float)$xr->getAttribute('appleExerciseTimeGoal'), 1),
                        'stand' => (int)$xr->getAttribute('appleStandHours'),
                        'standGoal' => (int)$xr->getAttribute('appleStandHoursGoal'),
                    ];
                }
                continue;
            }

            if ($nodeName === 'Record') {
                $totalRecords++;
                $type = $xr->getAttribute('type');
                $startStr = $xr->getAttribute('startDate');
                $endStr = $xr->getAttribute('endDate');
                $valStr = $xr->getAttribute('value');
                $unit = $xr->getAttribute('unit') ?? '';
                $src = $xr->getAttribute('sourceName') ?? 'Unknown';

                $date = substr($startStr, 0, 10);
                $ym = substr($startStr, 0, 7);
                $hourKey = substr($startStr, 0, 13); // YYYY-MM-DD HH

                if ($minDate === null || $date < $minDate) {
                    $minDate = $date;
                }
                if ($maxDate === null || $date > $maxDate) {
                    $maxDate = $date;
                }

                if (!isset($recordTypes[$type])) {
                    $recordTypes[$type] = [
                        'count' => 0,
                        'unit' => $unit,
                        'minDate' => $date,
                        'maxDate' => $date,
                    ];
                }
                $recordTypes[$type]['count']++;
                if ($date < $recordTypes[$type]['minDate']) {
                    $recordTypes[$type]['minDate'] = $date;
                }
                if ($date > $recordTypes[$type]['maxDate']) {
                    $recordTypes[$type]['maxDate'] = $date;
                }

                $sources[$src] = ($sources[$src] ?? 0) + 1;
                if (!isset($sourceIdxMap[$src])) {
                    $sourceIdxMap[$src] = count($sourceList);
                    $sourceList[] = $src;
                }
                $srcIdx = $sourceIdxMap[$src];

                // 1. Cumulative hourly-deduped records
                if (isset($cumulativeMap[$type])) {
                    $key = $cumulativeMap[$type];
                    $val = (float)$valStr;
                    if (!isset($hourlyCumulative[$key][$hourKey][$src])) {
                        $hourlyCumulative[$key][$hourKey][$src] = 0.0;
                    }
                    $hourlyCumulative[$key][$hourKey][$src] += $val;
                    continue;
                }

                // 2. Statistical records
                if (isset($statMap[$type])) {
                    $cfg = $statMap[$type];
                    $k = $cfg['key'];
                    $val = (float)$valStr;
                    if ($cfg['scale'] !== 1.0 && $val <= 1.5) {
                        $val *= $cfg['scale'];
                    }
                    if (!isset($dailyStats[$date][$k])) {
                        $dailyStats[$date][$k] = ['s' => 0.0, 'c' => 0, 'min' => $val, 'max' => $val];
                    }
                    $dailyStats[$date][$k]['s'] += $val;
                    $dailyStats[$date][$k]['c']++;
                    if ($val < $dailyStats[$date][$k]['min']) {
                        $dailyStats[$date][$k]['min'] = $val;
                    }
                    if ($val > $dailyStats[$date][$k]['max']) {
                        $dailyStats[$date][$k]['max'] = $val;
                    }

                    // Store intraday HR and audio in monthly shard
                    if ($k === 'hr') {
                        $secOfDay = ((int)substr($startStr, 11, 2)) * 3600
                            + ((int)substr($startStr, 14, 2)) * 60
                            + ((int)substr($startStr, 17, 2));
                        $months[$ym]['hr'][] = [$date, $secOfDay, round($val, 1), $srcIdx];
                    } elseif ($k === 'hrv') {
                        $timeStr = substr($startStr, 11, 5);
                        $months[$ym]['hrv'][] = [$date, $timeStr, round($val, 1)];
                    } elseif ($k === 'spo2') {
                        $timeStr = substr($startStr, 11, 5);
                        $months[$ym]['spo2'][] = [$date, $timeStr, round($val, 1)];
                    } elseif ($k === 'headphoneDb' || $k === 'envDb') {
                        $hr = (int)substr($startStr, 11, 2);
                        if (!isset($months[$ym]['audio'][$date][$hr][$k])) {
                            $months[$ym]['audio'][$date][$hr][$k] = ['s' => 0.0, 'c' => 0, 'max' => $val];
                        }
                        $months[$ym]['audio'][$date][$hr][$k]['s'] += $val;
                        $months[$ym]['audio'][$date][$hr][$k]['c']++;
                        if ($val > $months[$ym]['audio'][$date][$hr][$k]['max']) {
                            $months[$ym]['audio'][$date][$hr][$k]['max'] = $val;
                        }

                        if ($k === 'headphoneDb') {
                            $sTs = strtotime($startStr) ?: 0;
                            $eTs = strtotime($endStr) ?: 0;
                            $durSec = ($eTs > $sTs) ? min(7200, $eTs - $sTs) : 0;
                            $devAttr = $xr->getAttribute('device') ?? '';
                            $devName = $src;
                            if ($devAttr !== '' && preg_match('/name:([^,>]+)/', $devAttr, $dm)) {
                                $devName = trim($dm[1]);
                            }
                            $mfg = '';
                            if ($devAttr !== '' && preg_match('/manufacturer:([^,>]+)/', $devAttr, $mm)) {
                                $mfg = trim($mm[1]);
                            }
                            $devKey = $devName . '||' . $src;
                            if (!isset($hpDevices[$devKey])) {
                                $hpDevices[$devKey] = [
                                    'key' => $devKey,
                                    'name' => $devName,
                                    'source' => $src,
                                    'manufacturer' => $mfg,
                                    'durSec' => 0,
                                    'count' => 0,
                                    'dbWeighted' => 0.0,
                                    'dbWeight' => 0,
                                    'maxDb' => $val,
                                    'minDate' => $date,
                                    'maxDate' => $date,
                                ];
                            }
                            $wgt = max(1, $durSec);
                            $hpDevices[$devKey]['durSec'] += $durSec;
                            $hpDevices[$devKey]['count']++;
                            $hpDevices[$devKey]['dbWeighted'] += $val * $wgt;
                            $hpDevices[$devKey]['dbWeight'] += $wgt;
                            if ($val > $hpDevices[$devKey]['maxDb']) {
                                $hpDevices[$devKey]['maxDb'] = $val;
                            }
                            if ($date < $hpDevices[$devKey]['minDate']) $hpDevices[$devKey]['minDate'] = $date;
                            if ($date > $hpDevices[$devKey]['maxDate']) $hpDevices[$devKey]['maxDate'] = $date;

                            if (!isset($hpDaily[$date][$devKey])) {
                                // [durSec, dbWeighted, dbWeight, maxDb, count, hoursMap]
                                $hpDaily[$date][$devKey] = [0, 0.0, 0, $val, 0, []];
                            }
                            $hpDaily[$date][$devKey][0] += $durSec;
                            $hpDaily[$date][$devKey][1] += $val * $wgt;
                            $hpDaily[$date][$devKey][2] += $wgt;
                            if ($val > $hpDaily[$date][$devKey][3]) $hpDaily[$date][$devKey][3] = $val;
                            $hpDaily[$date][$devKey][4]++;
                            $hpDaily[$date][$devKey][5][$hr] = ($hpDaily[$date][$devKey][5][$hr] ?? 0) + $durSec;
                            if ($durSec > 0) {
                                // Pack 8 bytes (two uint32 timestamps) per interval to save ~70MB PHP array overhead
                                $hpRawIntervals[$devKey] = ($hpRawIntervals[$devKey] ?? '') . pack('VV', $sTs, $sTs + $durSec);
                            }
                        }
                    }
                    continue;
                }

                // 3. Sleep Analysis
                if ($type === 'HKCategoryTypeIdentifierSleepAnalysis') {
                    $sTs = strtotime($startStr);
                    $eTs = strtotime($endStr);
                    if ($sTs && $eTs && $eTs > $sTs) {
                        $durMin = ($eTs - $sTs) / 60.0;
                        // Assign night to wake-up window (if start >= 18:00, attribute to next calendar day)
                        $startHour = (int)substr($startStr, 11, 2);
                        $nightDate = $startHour >= 18
                            ? date('Y-m-d', strtotime($date . ' +1 day'))
                            : $date;
                        $nightYm = substr($nightDate, 0, 7);

                        $stage = $this->mapSleepStage($valStr);
                        if (!isset($sleepByNight[$nightDate])) {
                            $sleepByNight[$nightDate] = [
                                'date' => $nightDate,
                                'inBedMin' => 0.0,
                                'coreMin' => 0.0,
                                'deepMin' => 0.0,
                                'remMin' => 0.0,
                                'awakeMin' => 0.0,
                                'unspecMin' => 0.0,
                                'minAsleepTs' => null,
                                'maxAsleepTs' => null,
                                'minBedTs' => null,
                                'maxBedTs' => null,
                            ];
                        }
                        if ($stage === 'inBed') {
                            $sleepByNight[$nightDate]['inBedMin'] += $durMin;
                            if ($sleepByNight[$nightDate]['minBedTs'] === null || $sTs < $sleepByNight[$nightDate]['minBedTs']) {
                                $sleepByNight[$nightDate]['minBedTs'] = $sTs;
                            }
                            if ($sleepByNight[$nightDate]['maxBedTs'] === null || $eTs > $sleepByNight[$nightDate]['maxBedTs']) {
                                $sleepByNight[$nightDate]['maxBedTs'] = $eTs;
                            }
                        } else {
                            $sleepByNight[$nightDate][$stage . 'Min'] += $durMin;
                            if ($stage !== 'awake') {
                                if ($sleepByNight[$nightDate]['minAsleepTs'] === null || $sTs < $sleepByNight[$nightDate]['minAsleepTs']) {
                                    $sleepByNight[$nightDate]['minAsleepTs'] = $sTs;
                                }
                                if ($sleepByNight[$nightDate]['maxAsleepTs'] === null || $eTs > $sleepByNight[$nightDate]['maxAsleepTs']) {
                                    $sleepByNight[$nightDate]['maxAsleepTs'] = $eTs;
                                }
                            }
                        }
                        $months[$nightYm]['sleep'][] = [$nightDate, $sTs, $eTs, $stage];
                    }
                    continue;
                }

                // 4. Tracked latest vitals / episodic events
                if (isset($trackedSeries[$type])) {
                    $trackedSeries[$type][] = [
                        'ts' => strtotime($startStr) ?: 0,
                        'date' => $startStr,
                        'val' => (float)$valStr,
                        'unit' => $unit,
                        'src' => $src,
                    ];
                    continue;
                }

                if ($type === 'HKCategoryTypeIdentifierHighHeartRateEvent') {
                    $events['highHeartRate'][] = [
                        'start' => $startStr,
                        'end' => $endStr,
                        'date' => $date,
                        'src' => $src,
                    ];
                } elseif ($type === 'HKCategoryTypeIdentifierAudioExposureEvent') {
                    $events['audioExposure'][] = [
                        'start' => $startStr,
                        'end' => $endStr,
                        'date' => $date,
                        'value' => $valStr,
                        'src' => $src,
                    ];
                } elseif (in_array($type, ['HKCategoryTypeIdentifierFatigue', 'HKCategoryTypeIdentifierDizziness'], true)) {
                    $events['symptoms'][] = [
                        'type' => str_replace('HKCategoryTypeIdentifier', '', $type),
                        'start' => $startStr,
                        'date' => $date,
                        'src' => $src,
                    ];
                }
                continue;
            }

            if ($nodeName === 'Workout') {
                $outerXml = $xr->readOuterXML();
                if ($outerXml !== '') {
                    $w = $this->parseWorkoutElement($outerXml);
                    if ($w !== null) {
                        $workouts[] = $w;
                    }
                }
                // Advance past children since readOuterXML read the subtree
                $xr->next();
                continue;
            }

            if ($nodeName === 'Audiogram') {
                $outerXml = $xr->readOuterXML();
                if ($outerXml !== '') {
                    $ag = $this->parseAudiogramElement($outerXml);
                    if ($ag !== null) {
                        $audiograms[] = $ag;
                    }
                }
                $xr->next();
                continue;
            }
        }
        $xr->close();

        // Aggregate hourly-deduped cumulative metrics into daily totals and monthly hourly bars
        $dailyCumulative = [];
        foreach ($hourlyCumulative as $metric => $hours) {
            foreach ($hours as $hourKey => $bySource) {
                $d = substr($hourKey, 0, 10);
                $ym = substr($hourKey, 0, 7);
                $hr = (int)substr($hourKey, 11, 2);
                $maxVal = max($bySource);
                $dailyCumulative[$d][$metric] = ($dailyCumulative[$d][$metric] ?? 0.0) + $maxVal;

                if ($metric === 'steps') {
                    $months[$ym]['steps'][$d][$hr] = (int)round($maxVal);
                } elseif ($metric === 'activeKcal') {
                    $months[$ym]['activeKcal'][$d][$hr] = round($maxVal, 1);
                }
            }
        }

        // Collapse audio hourly buckets in months
        foreach ($months as $ym => &$mPayload) {
            $mPayload['sources'] = $sourceList;
            if (!empty($mPayload['audio'])) {
                $compactAudio = [];
                foreach ($mPayload['audio'] as $d => $hrs) {
                    foreach ($hrs as $hr => $kinds) {
                        $hpAvg = isset($kinds['headphoneDb']) ? round($kinds['headphoneDb']['s'] / $kinds['headphoneDb']['c'], 1) : null;
                        $hpMax = isset($kinds['headphoneDb']) ? round($kinds['headphoneDb']['max'], 1) : null;
                        $envAvg = isset($kinds['envDb']) ? round($kinds['envDb']['s'] / $kinds['envDb']['c'], 1) : null;
                        $compactAudio[$d][$hr] = [$hpAvg, $hpMax, $envAvg];
                    }
                }
                $mPayload['audio'] = $compactAudio;
            }
        }
        unset($mPayload);

        // Finalize sleep nights
        $sleepList = [];
        foreach ($sleepByNight as $d => $s) {
            $asleepMin = $s['coreMin'] + $s['deepMin'] + $s['remMin'] + $s['unspecMin'];
            // Only store nights that have at least 15m of sleep or in-bed data
            if ($asleepMin < 15 && $s['inBedMin'] < 15) {
                continue;
            }
            $startTs = $s['minAsleepTs'] ?? $s['minBedTs'];
            $endTs = $s['maxAsleepTs'] ?? $s['maxBedTs'];
            // Calculate hours relative to midnight of nightDate (-12 .. +18)
            $midnightTs = strtotime($d . ' 00:00:00');
            $bedRelHr = $startTs ? round(($startTs - $midnightTs) / 3600.0, 2) : null;
            $wakeRelHr = $endTs ? round(($endTs - $midnightTs) / 3600.0, 2) : null;

            $sleepList[$d] = [
                'date' => $d,
                'asleepMin' => round($asleepMin, 1),
                'inBedMin' => round($s['inBedMin'], 1),
                'coreMin' => round($s['coreMin'], 1),
                'deepMin' => round($s['deepMin'], 1),
                'remMin' => round($s['remMin'], 1),
                'awakeMin' => round($s['awakeMin'], 1),
                'unspecMin' => round($s['unspecMin'], 1),
                'bedRelHr' => $bedRelHr,
                'wakeRelHr' => $wakeRelHr,
                'startStr' => $startTs ? date('H:i', $startTs) : null,
                'endStr' => $endTs ? date('H:i', $endTs) : null,
            ];
        }
        ksort($sleepList);

        // Build unified sorted daily timeline array
        $allDates = array_unique(array_merge(
            array_keys($dailyCumulative),
            array_keys($dailyStats),
            array_keys($activitySummaries),
            array_keys($sleepList)
        ));
        sort($allDates);

        $daily = [];
        foreach ($allDates as $d) {
            if ($d < '2015-01-01' || $d > '2035-01-01') {
                continue;
            }
            $row = ['d' => $d];

            if (isset($dailyCumulative[$d])) {
                $dc = $dailyCumulative[$d];
                if (!empty($dc['steps'])) $row['steps'] = (int)round($dc['steps']);
                if (!empty($dc['distWalk'])) $row['distKm'] = round($dc['distWalk'], 2);
                if (!empty($dc['distCycle'])) $row['cycleKm'] = round($dc['distCycle'], 2);
                if (!empty($dc['activeKcal'])) $row['activeKcal'] = round($dc['activeKcal'], 1);
                if (!empty($dc['basalKcal'])) $row['basalKcal'] = round($dc['basalKcal'], 1);
                if (!empty($dc['flights'])) $row['flights'] = (int)round($dc['flights']);
                if (!empty($dc['exerciseMin'])) $row['exMin'] = round($dc['exerciseMin'], 1);
                if (!empty($dc['standMin'])) $row['standMin'] = round($dc['standMin'], 1);
                if (!empty($dc['daylightMin'])) $row['daylightMin'] = (int)round($dc['daylightMin']);
            }

            if (isset($activitySummaries[$d])) {
                $as = $activitySummaries[$d];
                $row['ringMove'] = $as['move'];
                $row['ringMoveGoal'] = $as['moveGoal'];
                $row['ringEx'] = $as['ex'];
                $row['ringExGoal'] = $as['exGoal'];
                $row['ringStand'] = $as['stand'];
                $row['ringStandGoal'] = $as['standGoal'];
                if (!isset($row['activeKcal']) && $as['move'] > 0) {
                    $row['activeKcal'] = $as['move'];
                }
            }

            if (isset($dailyStats[$d])) {
                $ds = $dailyStats[$d];
                if (isset($ds['hr'])) {
                    $row['hrAvg'] = round($ds['hr']['s'] / $ds['hr']['c'], 1);
                    $row['hrMin'] = round($ds['hr']['min'], 0);
                    $row['hrMax'] = round($ds['hr']['max'], 0);
                    $row['hrCnt'] = $ds['hr']['c'];
                }
                if (isset($ds['rhr'])) {
                    $row['rhr'] = round($ds['rhr']['s'] / $ds['rhr']['c'], 1);
                }
                if (isset($ds['whr'])) {
                    $row['whr'] = round($ds['whr']['s'] / $ds['whr']['c'], 1);
                }
                if (isset($ds['hrv'])) {
                    $row['hrv'] = round($ds['hrv']['s'] / $ds['hrv']['c'], 1);
                }
                if (isset($ds['spo2'])) {
                    $row['spo2Avg'] = round($ds['spo2']['s'] / $ds['spo2']['c'], 1);
                    $row['spo2Min'] = round($ds['spo2']['min'], 1);
                }
                if (isset($ds['resp'])) {
                    $row['respAvg'] = round($ds['resp']['s'] / $ds['resp']['c'], 1);
                }
                if (isset($ds['wristTemp'])) {
                    $row['wristTemp'] = round($ds['wristTemp']['s'] / $ds['wristTemp']['c'], 2);
                }
                if (isset($ds['walkSpeed'])) {
                    $row['walkSpeed'] = round($ds['walkSpeed']['s'] / $ds['walkSpeed']['c'], 2);
                }
                if (isset($ds['stepLen'])) {
                    $row['stepLen'] = round($ds['stepLen']['s'] / $ds['stepLen']['c'], 1);
                }
                if (isset($ds['doubleSupport'])) {
                    $row['doubleSupport'] = round($ds['doubleSupport']['s'] / $ds['doubleSupport']['c'], 1);
                }
                if (isset($ds['asymmetry'])) {
                    $row['asymmetry'] = round($ds['asymmetry']['s'] / $ds['asymmetry']['c'], 1);
                }
                if (isset($ds['steadiness'])) {
                    $row['steadiness'] = round($ds['steadiness']['s'] / $ds['steadiness']['c'], 1);
                }
                if (isset($ds['headphoneDb'])) {
                    $row['hpDbAvg'] = round($ds['headphoneDb']['s'] / $ds['headphoneDb']['c'], 1);
                    $row['hpDbMax'] = round($ds['headphoneDb']['max'], 1);
                }
                if (isset($ds['envDb'])) {
                    $row['envDbAvg'] = round($ds['envDb']['s'] / $ds['envDb']['c'], 1);
                }
            }

            if (isset($sleepList[$d])) {
                $row['sleepMin'] = $sleepList[$d]['asleepMin'];
                $row['inBedMin'] = $sleepList[$d]['inBedMin'];
            }

            $daily[] = $row;
        }

        // Sort tracked series chronologically & extract latest + anomalies
        $latestVitals = [];
        $anomalies = [];
        $sortFn = fn($a, $b) => $a['ts'] <=> $b['ts'];
        foreach ($trackedSeries as $t => $items) {
            usort($items, $sortFn);
            $trackedSeries[$t] = $items;
        }

        $pickLatest = function (string $id) use ($trackedSeries) {
            $arr = $trackedSeries[$id] ?? [];
            if (empty($arr)) return null;
            return end($arr);
        };

        if ($v = $pickLatest('HKQuantityTypeIdentifierHeight')) $latestVitals['height'] = $v;
        if ($v = $pickLatest('HKQuantityTypeIdentifierBodyMass')) $latestVitals['weight'] = $v;
        if ($v = $pickLatest('HKQuantityTypeIdentifierBodyMassIndex')) $latestVitals['bmi'] = $v;
        if ($v = $pickLatest('HKQuantityTypeIdentifierVO2Max')) $latestVitals['vo2Max'] = $v;
        if ($v = $pickLatest('HKQuantityTypeIdentifierAtrialFibrillationBurden')) $latestVitals['afibBurden'] = $v;
        if ($v = $pickLatest('HKQuantityTypeIdentifierSixMinuteWalkTestDistance')) $latestVitals['sixMinWalk'] = $v;
        if ($v = $pickLatest('HKDataTypeSleepDurationGoal')) $latestVitals['sleepGoalHr'] = $v;

        $events['vo2Max'] = $trackedSeries['HKQuantityTypeIdentifierVO2Max'];
        $events['afibBurden'] = $trackedSeries['HKQuantityTypeIdentifierAtrialFibrillationBurden'];
        $events['bodyMetrics'] = [
            'height' => $trackedSeries['HKQuantityTypeIdentifierHeight'],
            'weight' => $trackedSeries['HKQuantityTypeIdentifierBodyMass'],
            'bmi' => $trackedSeries['HKQuantityTypeIdentifierBodyMassIndex'],
        ];

        // Detect notable data artifacts / clinical notes for provenance transparency
        foreach ($trackedSeries['HKQuantityTypeIdentifierBodyMassIndex'] as $bmiItem) {
            if ($bmiItem['val'] < 10) {
                $anomalies[] = "Detected historical BMI outlier ({$bmiItem['val']}) from {$bmiItem['src']} on " . substr($bmiItem['date'], 0, 10) . '; dashboard displays latest chronological record.';
            }
        }
        if (!empty($events['highHeartRate'])) {
            $anomalies[] = count($events['highHeartRate']) . ' High Heart Rate notifications recorded by Apple Watch.';
        }
        if (!empty($events['symptoms'])) {
            $anomalies[] = count($events['symptoms']) . ' user-logged symptom entries (Fatigue / Dizziness) linked to ECG.';
        }

        // Format headphone devices & daily records
        $hpDevList = [];
        foreach ($hpDevices as $devKey => $info) {
            $hpDevList[] = [
                'key' => $info['key'],
                'name' => $info['name'],
                'source' => $info['source'],
                'manufacturer' => $info['manufacturer'],
                'durSec' => $info['durSec'],
                'count' => $info['count'],
                'avgDb' => $info['dbWeight'] > 0 ? round($info['dbWeighted'] / $info['dbWeight'], 1) : 0,
                'maxDb' => round($info['maxDb'], 1),
                'minDate' => $info['minDate'],
                'maxDate' => $info['maxDate'],
            ];
        }
        usort($hpDevList, fn($a, $b) => $b['durSec'] <=> $a['durSec']);

        ksort($hpDaily);
        $hpDailyCompact = [];
        foreach ($hpDaily as $d => $byDev) {
            foreach ($byDev as $devKey => $vals) {
                $hpDailyCompact[] = [
                    'd' => $d,
                    'k' => $devKey,
                    's' => $vals[0],
                    'w' => round($vals[1], 1),
                    'wt' => $vals[2],
                    'mx' => round($vals[3], 1),
                    'c' => $vals[4],
                    'h' => $vals[5],
                ];
            }
        }

        // Compute continuous listening sessions per device without creating nested sub-arrays
        $activitySummariesCount = count($activitySummaries);
        unset($hourlyCumulative, $dailyStats, $activitySummaries, $dailyCumulative);
        $hpSessions = [];
        foreach ($hpRawIntervals as $devKey => $bin) {
            unset($hpRawIntervals[$devKey]);
            $ints = unpack('V*', $bin);
            $byStart = [];
            $cntInts = count($ints);
            for ($i = 1; $i <= $cntInts; $i += 2) {
                $s = $ints[$i];
                $e = $ints[$i + 1];
                if (!isset($byStart[$s]) || $e > $byStart[$s]) {
                    $byStart[$s] = $e;
                }
            }
            unset($ints, $bin);
            ksort($byStart, SORT_NUMERIC);

            $curStart = null;
            $curEnd = null;
            $curActive = 0;
            $prevEnd = null;
            foreach ($byStart as $s => $e) {
                if ($prevEnd !== null && $s < $prevEnd) {
                    if ($e <= $prevEnd) continue;
                    $s = $prevEnd;
                }
                $prevEnd = $e;
                $dur = $e - $s;

                if ($curStart === null) {
                    $curStart = $s;
                    $curEnd = $e;
                    $curActive = $dur;
                } elseif ($s <= $curEnd + 300) {
                    if ($e > $curEnd) $curEnd = $e;
                    $curActive += $dur;
                } else {
                    if ($curActive >= 60) {
                        $hpSessions[] = [date('Y-m-d', $curStart), $devKey, $curActive];
                    }
                    $curStart = $s;
                    $curEnd = $e;
                    $curActive = $dur;
                }
            }
            if ($curStart !== null && $curActive >= 60) {
                $hpSessions[] = [date('Y-m-d', $curStart), $devKey, $curActive];
            }
            unset($byStart);
        }
        unset($hpRawIntervals);

        // Sort workouts newest first
        usort($workouts, fn($a, $b) => strcmp($b['startDate'], $a['startDate']));
        usort($audiograms, fn($a, $b) => strcmp($b['startDate'], $a['startDate']));
        arsort($sources);
        uasort($recordTypes, fn($a, $b) => $b['count'] <=> $a['count']);

        return [
            'exportDate' => $exportDate,
            'profile' => $profile,
            'latestVitals' => $latestVitals,
            'dateRange' => ['min' => $minDate, 'max' => $maxDate],
            'counts' => [
                'records' => $totalRecords,
                'recordTypes' => count($recordTypes),
                'activitySummaries' => $activitySummariesCount,
                'sleepNights' => count($sleepList),
                'workouts' => count($workouts),
                'audiograms' => count($audiograms),
                'sources' => count($sources),
            ],
            'recordTypes' => $recordTypes,
            'sources' => $sources,
            'daily' => $daily,
            'sleep' => array_values($sleepList),
            'workouts' => $workouts,
            'audiograms' => $audiograms,
            'events' => $events,
            'headphones' => [
                'devices' => $hpDevList,
                'daily' => $hpDailyCompact,
                'sessions' => $hpSessions,
            ],
            'months' => $months,
            'anomalies' => $anomalies,
        ];
    }

    private function mapSleepStage(string $val): string
    {
        if (strpos($val, 'AsleepCore') !== false) return 'core';
        if (strpos($val, 'AsleepDeep') !== false) return 'deep';
        if (strpos($val, 'AsleepREM') !== false) return 'rem';
        if (strpos($val, 'Awake') !== false) return 'awake';
        if (strpos($val, 'InBed') !== false) return 'inBed';
        return 'unspec';
    }

    private function parseWorkoutElement(string $xml): ?array
    {
        $sx = @simplexml_load_string($xml);
        if (!$sx) return null;
        $attrs = $sx->attributes();
        $type = (string)$attrs['workoutActivityType'];
        $shortType = str_replace('HKWorkoutActivityType', '', $type);
        $start = (string)$attrs['startDate'];
        $end = (string)$attrs['endDate'];
        $dur = round((float)$attrs['duration'], 1);
        $dist = (string)$attrs['totalDistance'] !== '' ? round((float)$attrs['totalDistance'], 2) : null;
        $kcal = (string)$attrs['totalEnergyBurned'] !== '' ? round((float)$attrs['totalEnergyBurned'], 1) : null;
        $src = (string)$attrs['sourceName'];

        $hrAvg = null;
        $hrMin = null;
        $hrMax = null;
        $basalKcal = null;
        foreach ($sx->WorkoutStatistics as $st) {
            $sa = $st->attributes();
            $stType = (string)$sa['type'];
            if (strpos($stType, 'Distance') !== false && $dist === null) {
                $dist = round((float)$sa['sum'], 2);
            } elseif ($stType === 'HKQuantityTypeIdentifierActiveEnergyBurned' && $kcal === null) {
                $kcal = round((float)$sa['sum'], 1);
            } elseif ($stType === 'HKQuantityTypeIdentifierBasalEnergyBurned') {
                $basalKcal = round((float)$sa['sum'], 1);
            } elseif ($stType === 'HKQuantityTypeIdentifierHeartRate') {
                $hrAvg = round((float)$sa['average'], 1);
                $hrMin = round((float)$sa['minimum'], 0);
                $hrMax = round((float)$sa['maximum'], 0);
            }
        }

        $meta = [];
        foreach ($sx->MetadataEntry as $m) {
            $ma = $m->attributes();
            $k = (string)$ma['key'];
            $v = (string)$ma['value'];
            if ($k === 'HKElevationAscended') {
                $meta['elevCm'] = (float)$v;
            } elseif ($k === 'HKWeatherTemperature') {
                $meta['tempRaw'] = $v;
            } elseif ($k === 'HKWeatherHumidity') {
                $meta['humidityRaw'] = $v;
            } elseif ($k === 'HKAverageMETs') {
                $meta['mets'] = round((float)$v, 2);
            } elseif ($k === 'HKIndoorWorkout') {
                $meta['indoor'] = $v === '1';
            }
        }

        $routeFile = null;
        if (isset($sx->WorkoutRoute->FileReference)) {
            $refPath = (string)$sx->WorkoutRoute->FileReference->attributes()['path'];
            if ($refPath !== '') {
                $routeFile = basename($refPath);
            }
        }

        return [
            'type' => $shortType,
            'date' => substr($start, 0, 10),
            'startDate' => $start,
            'endDate' => $end,
            'durationMin' => $dur,
            'distanceKm' => $dist,
            'activeKcal' => $kcal,
            'basalKcal' => $basalKcal,
            'hrAvg' => $hrAvg,
            'hrMin' => $hrMin,
            'hrMax' => $hrMax,
            'source' => $src,
            'meta' => $meta,
            'routeFile' => $routeFile,
        ];
    }

    private function parseAudiogramElement(string $xml): ?array
    {
        $sx = @simplexml_load_string($xml);
        if (!$sx) return null;
        $a = $sx->attributes();
        $points = [];
        foreach ($sx->SensitivityPoint as $sp) {
            $pa = $sp->attributes();
            $points[] = [
                'hz' => (int)$pa['frequencyValue'],
                'leftDb' => round((float)$pa['leftEarValue'], 1),
                'rightDb' => round((float)$pa['rightEarValue'], 1),
            ];
        }
        usort($points, fn($x, $y) => $x['hz'] <=> $y['hz']);
        return [
            'startDate' => (string)$a['startDate'],
            'date' => substr((string)$a['startDate'], 0, 10),
            'source' => (string)$a['sourceName'],
            'device' => (string)$a['device'],
            'points' => $points,
        ];
    }

    private function parseEcgCsv(string $rawCsv, string $filename, int $index): array
    {
        $lines = preg_split("/\r\n|\n|\r/", $rawCsv);
        $meta = [
            'index' => $index,
            'filename' => $filename,
            'name' => '',
            'dob' => '',
            'recordedDate' => '',
            'classification' => '',
            'symptoms' => '',
            'softwareVersion' => '',
            'device' => '',
            'sampleRateHz' => 512,
            'lead' => 'Lead I',
            'unit' => 'µV',
        ];
        $samples = [];
        $readingSamples = false;

        foreach ($lines as $line) {
            $trimmed = trim($line);
            if ($trimmed === '') {
                continue;
            }
            if (!$readingSamples) {
                $cols = str_getcsv($trimmed, ',', '"', '');
                if (count($cols) === 1 && is_numeric($cols[0])) {
                    $readingSamples = true;
                    $samples[] = (float)$cols[0];
                    continue;
                }
                if (count($cols) >= 2) {
                    $k = trim($cols[0]);
                    $v = trim(implode(',', array_slice($cols, 1)));
                    if (in_array($k, ['名稱', '姓名', 'Name'], true)) {
                        $meta['name'] = $v;
                    } elseif (in_array($k, ['出生日期', 'Date of Birth'], true)) {
                        $meta['dob'] = $v;
                    } elseif (in_array($k, ['記錄日期', '记录日期', 'Recorded Date'], true)) {
                        $meta['recordedDate'] = $v;
                    } elseif (in_array($k, ['分類', '分类', 'Classification'], true)) {
                        $meta['classification'] = $v;
                    } elseif (in_array($k, ['症狀', '症状', 'Symptoms'], true)) {
                        $meta['symptoms'] = $v;
                    } elseif (in_array($k, ['軟體版本', '软件版本', 'Software Version'], true)) {
                        $meta['softwareVersion'] = $v;
                    } elseif (in_array($k, ['裝置', '设备', 'Device'], true)) {
                        $meta['device'] = $v;
                    } elseif (in_array($k, ['取樣頻率', '采样频率', 'Sample Rate'], true)) {
                        if (preg_match('/(\d+(\.\d+)?)/', $v, $m)) {
                            $meta['sampleRateHz'] = (float)$m[1];
                        }
                    } elseif (in_array($k, ['導程', '导程', 'Lead'], true)) {
                        $meta['lead'] = $v;
                    } elseif (in_array($k, ['單位', '单位', 'Unit'], true)) {
                        $meta['unit'] = $v;
                    }
                }
            } else {
                if (is_numeric($trimmed)) {
                    $samples[] = (float)$trimmed;
                }
            }
        }

        // Basic waveform statistics & R-peak estimation for BPM summary
        $count = count($samples);
        $durationSec = $meta['sampleRateHz'] > 0 ? round($count / $meta['sampleRateHz'], 2) : 0;
        $minUv = $count > 0 ? min($samples) : 0;
        $maxUv = $count > 0 ? max($samples) : 0;
        $estBpm = $this->estimateEcgBpm($samples, $meta['sampleRateHz']);

        return array_merge($meta, [
            'sampleCount' => $count,
            'durationSec' => $durationSec,
            'minUv' => round($minUv, 1),
            'maxUv' => round($maxUv, 1),
            'estimatedBpm' => $estBpm,
            'samples' => $samples,
        ]);
    }

    private function estimateEcgBpm(array $samples, float $fs): ?int
    {
        $n = count($samples);
        if ($n < (int)($fs * 3) || $fs <= 0) {
            return null;
        }
        // Detrend baseline wander using a sliding prefix-sum moving average (~0.3s window)
        $halfWin = max(10, (int)round($fs * 0.15));
        $prefix = [0.0];
        for ($i = 0; $i < $n; $i++) {
            $prefix[$i + 1] = $prefix[$i] + $samples[$i];
        }
        $hp = [];
        for ($i = 0; $i < $n; $i++) {
            $lo = max(0, $i - $halfWin);
            $hi = min($n - 1, $i + $halfWin);
            $baseline = ($prefix[$hi + 1] - $prefix[$lo]) / ($hi - $lo + 1);
            $hp[$i] = $samples[$i] - $baseline;
        }

        // Use 98.5th percentile of detrended signal to ignore brief artifact spikes
        $sorted = $hp;
        sort($sorted);
        $p98 = $sorted[(int)floor($n * 0.985)];
        $thresh = max(80.0, $p98 * 0.55);
        $minGap = (int)($fs * 0.28); // max ~214 bpm
        $peaks = [];
        $lastPeak = -$minGap;

        for ($i = 2; $i < $n - 2; $i++) {
            $v = $hp[$i];
            if ($v > $thresh && $v >= $hp[$i - 1] && $v >= $hp[$i + 1]) {
                if (($i - $lastPeak) >= $minGap) {
                    $peaks[] = $i;
                    $lastPeak = $i;
                } elseif ($v > $hp[$lastPeak]) {
                    $peaks[count($peaks) - 1] = $i;
                    $lastPeak = $i;
                }
            }
        }

        if (count($peaks) < 3) {
            return null;
        }
        $intervals = [];
        for ($i = 1; $i < count($peaks); $i++) {
            $dt = ($peaks[$i] - $peaks[$i - 1]) / $fs;
            if ($dt >= 0.28 && $dt <= 2.0) {
                $intervals[] = $dt;
            }
        }
        if (empty($intervals)) {
            return null;
        }
        sort($intervals);
        $medianDt = $intervals[(int)(count($intervals) / 2)];
        return (int)round(60.0 / $medianDt);
    }

    private function parseGpx(string $rawGpx, string $filename): array
    {
        $sx = @simplexml_load_string($rawGpx);
        if (!$sx) {
            return ['filename' => $filename, 'points' => [], 'stats' => []];
        }

        $points = [];
        $minLat = null; $maxLat = null;
        $minLon = null; $maxLon = null;
        $prevLat = null; $prevLon = null; $prevEle = null;
        $totalDistM = 0.0;
        $elevGain = 0.0;
        $elevLoss = 0.0;
        $maxSpeedKmh = 0.0;
        $startTs = null;
        $endTs = null;

        // Access trk->trkseg->trkpt regardless of namespace
        $trkpts = $sx->trk->trkseg->trkpt ?? [];
        foreach ($trkpts as $pt) {
            $a = $pt->attributes();
            $lat = (float)$a['lat'];
            $lon = (float)$a['lon'];
            $ele = isset($pt->ele) ? round((float)$pt->ele, 2) : null;
            $timeStr = isset($pt->time) ? (string)$pt->time : '';
            $ts = $timeStr !== '' ? strtotime($timeStr) : null;

            $speedMs = null;
            $hAcc = null;
            if (isset($pt->extensions)) {
                if (isset($pt->extensions->speed)) $speedMs = (float)$pt->extensions->speed;
                if (isset($pt->extensions->hAcc)) $hAcc = round((float)$pt->extensions->hAcc, 1);
            }
            $speedKmh = ($speedMs !== null && $speedMs >= 0) ? round($speedMs * 3.6, 2) : 0.0;
            if ($speedKmh > $maxSpeedKmh) $maxSpeedKmh = $speedKmh;

            if ($prevLat !== null) {
                $totalDistM += $this->haversineMeters($prevLat, $prevLon, $lat, $lon);
            }
            if ($prevEle !== null && $ele !== null) {
                $dEle = $ele - $prevEle;
                if ($dEle > 0.3) $elevGain += $dEle;
                elseif ($dEle < -0.3) $elevLoss += abs($dEle);
            }

            if ($minLat === null || $lat < $minLat) $minLat = $lat;
            if ($maxLat === null || $lat > $maxLat) $maxLat = $lat;
            if ($minLon === null || $lon < $minLon) $minLon = $lon;
            if ($maxLon === null || $lon > $maxLon) $maxLon = $lon;
            if ($ts !== null) {
                if ($startTs === null) $startTs = $ts;
                $endTs = $ts;
            }

            $prevLat = $lat;
            $prevLon = $lon;
            $prevEle = $ele;

            $points[] = [
                round($lat, 6),
                round($lon, 6),
                $ele,
                $ts ? ($ts - $startTs) : count($points),
                $speedKmh,
                round($totalDistM / 1000.0, 3),
                $hAcc,
            ];
        }

        // Downsample if huge (> 2500 pts) while preserving start/end for fast frontend scrubbing
        $rawCount = count($points);
        if ($rawCount > 2500) {
            $step = $rawCount / 2500;
            $sampled = [];
            for ($i = 0; $i < 2499; $i++) {
                $sampled[] = $points[(int)floor($i * $step)];
            }
            $sampled[] = $points[$rawCount - 1];
            $points = $sampled;
        }

        $durMin = ($startTs && $endTs && $endTs > $startTs) ? round(($endTs - $startTs) / 60.0, 1) : 0;
        $distKm = round($totalDistM / 1000.0, 2);
        $avgSpeedKmh = $durMin > 0 ? round($distKm / ($durMin / 60.0), 2) : 0;

        return [
            'filename' => $filename,
            'bounds' => [
                'minLat' => $minLat,
                'maxLat' => $maxLat,
                'minLon' => $minLon,
                'maxLon' => $maxLon,
            ],
            'stats' => [
                'rawPoints' => $rawCount,
                'distanceKm' => $distKm,
                'elevGainM' => round($elevGain, 1),
                'elevLossM' => round($elevLoss, 1),
                'durationMin' => $durMin,
                'avgSpeedKmh' => $avgSpeedKmh,
                'maxSpeedKmh' => round($maxSpeedKmh, 1),
                'startTime' => $startTs ? date('Y-m-d H:i:s', $startTs) : null,
            ],
            // [lat, lon, eleM, relSec, speedKmh, cumDistKm, hAcc]
            'points' => $points,
        ];
    }

    private function haversineMeters(float $lat1, float $lon1, float $lat2, float $lon2): float
    {
        $r = 6371000.0;
        $dLat = deg2rad($lat2 - $lat1);
        $dLon = deg2rad($lon2 - $lon1);
        $a = sin($dLat / 2) * sin($dLat / 2)
            + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($dLon / 2) * sin($dLon / 2);
        return $r * 2 * atan2(sqrt($a), sqrt(1 - $a));
    }
}
