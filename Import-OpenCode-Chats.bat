@echo off
setlocal EnableExtensions
title Open Ghost - offline OpenCode import

echo.
echo ============================================================
echo   Open Ghost - offline OpenCode chat importer
echo ============================================================
echo.
echo This copies chats and messages from OpenCode into Open Ghost.
echo It works completely offline and never touches the network.
echo.

if /I "%OG_IMPORT_ALLOW_RUNNING%"=="1" goto apps_ok

:check_apps
set "RUNNING="
powershell -NoProfile -Command "if (Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(OpenCode|openghost|opencode-cli)\.exe$' -or ($_.Name -eq 'electron.exe' -and $_.ExecutablePath -match 'OpenGhost') }) { exit 0 } else { exit 1 }" >nul 2>nul
if errorlevel 1 goto apps_ok

echo OpenCode or Open Ghost is still running.
echo Close both apps first so their databases are not in use.
echo.
choice /C YN /N /M "Close OpenCode and Open Ghost now? [Y/N] "
if errorlevel 2 goto cancelled
if errorlevel 1 goto close_apps

:close_apps
echo Closing OpenCode and Open Ghost...
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(OpenCode|openghost|opencode-cli)\.exe$' -or ($_.Name -eq 'electron.exe' -and $_.ExecutablePath -match 'OpenGhost') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>nul
timeout /t 2 /nobreak >nul
powershell -NoProfile -Command "if (Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(OpenCode|openghost|opencode-cli)\.exe$' -or ($_.Name -eq 'electron.exe' -and $_.ExecutablePath -match 'OpenGhost') }) { exit 0 } else { exit 1 }" >nul 2>nul
if not errorlevel 1 (
  echo.
  echo Could not close every app process. Close them manually and run this again.
  echo.
  pause
  exit /b 1
)

:apps_ok
echo [1/4] Extracting importer...
set "OG_SELF=%~f0"
set "OG_JS=%TEMP%\openghost-import-%RANDOM%.js"
set "OG_IMPORT_LOG=%TEMP%\openghost-import-%RANDOM%.log"
powershell -NoProfile -Command "$t=[IO.File]::ReadAllText($env:OG_SELF); $m=[regex]::Match($t,'(?s)//__OG_JS_BEGIN__\r?\n(.*?)\r?\n//__OG_JS_END__'); if(-not $m.Success){exit 1}; [IO.File]::WriteAllText($env:OG_JS,$m.Groups[1].Value,[Text.UTF8Encoding]::new($false))"
if errorlevel 1 (
  echo Failed to extract the embedded importer script.
  pause
  exit /b 1
)

set "RUNNER="
set "ELECTRON_EXE="
if defined OG_IMPORT_RUNNER goto runner_chosen

where node >nul 2>nul
if errorlevel 1 goto find_electron
node -e "require('node:sqlite')" >nul 2>nul
if errorlevel 1 goto find_electron
set "RUNNER=node"
goto runner_chosen

:find_electron
for %%P in (
  "%LOCALAPPDATA%\Programs\OpenGhost\electron\electron.exe"
  "%CD%\app\electron\electron.exe"
  "%CD%\electron\electron.exe"
) do if not defined ELECTRON_EXE if exist "%%~P" set "ELECTRON_EXE=%%~P"
if defined ELECTRON_EXE set "RUNNER=electron"
goto runner_chosen

:runner_chosen
if not defined OG_IMPORT_RUNNER goto runner_default
set "RUNNER=%OG_IMPORT_RUNNER%"
if /I "%RUNNER%"=="electron" call :set_electron
goto runner_check
:runner_default
:runner_check
if not defined RUNNER (
  echo.
  echo Node.js 22+ or the installed Open Ghost Electron runtime was not found.
  echo Install Open Ghost first, or install Node.js, then run this again.
  echo.
  del /q "%OG_JS%" >nul 2>nul
  pause
  exit /b 1
)
if /I "%RUNNER%"=="electron" if not defined ELECTRON_EXE (
  echo.
  echo Open Ghost Electron runtime was not found.
  echo Start Open Ghost once or reinstall it, then run this again.
  echo.
  del /q "%OG_JS%" >nul 2>nul
  pause
  exit /b 1
)

echo [2/4] Running offline import...
if /I "%RUNNER%"=="electron" goto run_electron
node "%OG_JS%" >nul 2>&1
set "IMPORT_RC=%ERRORLEVEL%"
goto show_result

:run_electron
set "ELECTRON_RUN_AS_NODE=1"
"%ELECTRON_EXE%" "%OG_JS%" >nul 2>&1
set "IMPORT_RC=%ERRORLEVEL%"
set "ELECTRON_RUN_AS_NODE="

:show_result
echo.
if exist "%OG_IMPORT_LOG%" type "%OG_IMPORT_LOG%"
if not "%IMPORT_RC%"=="0" goto import_failed
echo.
echo [3/4] Import finished successfully.
echo [4/4] Open Open Ghost to see your chats.
echo Keep the backup folder until you have checked the imported chats.
echo.
del /q "%OG_JS%" >nul 2>nul
del /q "%OG_IMPORT_LOG%" >nul 2>nul
pause
exit /b 0

:import_failed
echo.
echo Import failed with exit code %IMPORT_RC%.
echo Nothing was changed if the error happened before the backup was created.
if exist "%OG_IMPORT_LOG%" (
  for %%L in ("%OG_IMPORT_LOG%") do echo Log copy: %%~fL
)
del /q "%OG_JS%" >nul 2>nul
pause
exit /b 1

:set_electron
set "ELECTRON_EXE="
for %%P in (
  "%LOCALAPPDATA%\Programs\OpenGhost\electron\electron.exe"
  "%CD%\app\electron\electron.exe"
  "%CD%\electron\electron.exe"
) do if not defined ELECTRON_EXE if exist "%%~P" set "ELECTRON_EXE=%%~P"
exit /b 0

:cancelled
echo.
echo Cancelled. Close OpenCode and Open Ghost, then run this again.
echo.
pause
exit /b 1

rem ============================================================
rem Embedded Node.js importer. Do not edit the lines above markers.
rem ============================================================
//__OG_JS_BEGIN__
"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const LOG = process.env.OG_IMPORT_LOG || path.join(os.tmpdir(), "openghost-import.log");
try { fs.writeFileSync(LOG, "", "utf8"); } catch (e) {}

function out(line) {
  try { console.log(line); } catch (e) {}
  try { fs.appendFileSync(LOG, line + "\r\n", "utf8"); } catch (e) {}
}

function fail(message) {
  out("");
  out("ERROR: " + message);
  try { process.exitCode = 1; } catch (e) {}
}

function sqlString(value) {
  return "'" + String(value).replace(/\\/g, "/").replace(/'/g, "''") + "'";
}

function fileSize(file) {
  try { return fs.statSync(file).size; } catch (e) { return 0; }
}

function dirCount(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).length;
  } catch (e) { return 0; }
}

function printConfigSummary(home) {
  const configDir = process.env.XDG_CONFIG_HOME
    ? path.join(process.env.XDG_CONFIG_HOME, "opencode")
    : path.join(home, ".config", "opencode");
  const skillDirs = [
    path.join(configDir, "skills"),
    path.join(home, ".agents", "skills"),
    path.join(home, ".claude", "skills"),
  ];
  const found = skillDirs
    .map((dir) => ({ dir, count: dirCount(dir) }))
    .filter((item) => item.count > 0);
  out("");
  out("Config and skills:");
  out("  Shared config folder: " + configDir);
  if (found.length) {
    for (const item of found) out("  " + item.count + " skills found in " + item.dir);
  } else {
    out("  No skills folders found in the shared config locations yet.");
  }
  let sharedFiles = 0;
  for (const name of ["opencode.json", "AGENTS.md", "opencode.jsonc"]) {
    if (fs.existsSync(path.join(configDir, name))) sharedFiles++;
  }
  out("  " + sharedFiles + " shared config files found (opencode.json / AGENTS.md).");
  out("  OpenCode and Open Ghost read this same folder, so skills and config");
  out("  are already available to Open Ghost without duplicating files.");
}

function main() {
  const home = os.homedir();
  const dataDir = process.env.OG_IMPORT_DATA_DIR
    ? path.resolve(process.env.OG_IMPORT_DATA_DIR)
    : (process.env.XDG_DATA_HOME
      ? path.join(process.env.XDG_DATA_HOME, "opencode")
      : path.join(home, ".local", "share", "opencode"));

  const sourcePath = path.resolve(process.env.OG_SOURCE_DB || path.join(dataDir, "opencode.db"));
  const targetPath = path.resolve(process.env.OG_DEST_DB || path.join(dataDir, "opencode-local.db"));

  out("OpenCode data folder: " + dataDir);
  out("Source (OpenCode chats):  " + sourcePath);
  out("Target (Open Ghost chats): " + targetPath);

  if (!fs.existsSync(sourcePath)) {
    fail("OpenCode database not found: " + sourcePath);
    return;
  }
  if (!fs.existsSync(targetPath)) {
    fail("Open Ghost database not found: " + targetPath + ". Open Open Ghost once, close it, then run this again.");
    return;
  }
  if (path.resolve(sourcePath).toLowerCase() === path.resolve(targetPath).toLowerCase()) {
    fail("Source and target databases are the same file.");
    return;
  }

  let DatabaseSync;
  try {
    ({ DatabaseSync } = require("node:sqlite"));
  } catch (e) {
    fail("This Node.js runtime does not include node:sqlite. Use Open Ghost's bundled Electron or Node.js 22.5+.");
    return;
  }

  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*$/, "").replace("T", "-");
  const backupDir = path.join(dataDir, "db-backup-import-" + stamp);
  const backupPath = path.join(backupDir, "opencode-local.db");

  try {
    fs.mkdirSync(backupDir, { recursive: true });
    const ro = new DatabaseSync(targetPath, { readOnly: true });
    try {
      ro.exec("VACUUM INTO " + sqlString(backupPath));
    } finally {
      ro.close();
    }
    if (!fs.existsSync(backupPath) || fileSize(backupPath) === 0) {
      throw new Error("Backup file was not created.");
    }
    out("Backup created: " + backupPath + " (" + fileSize(backupPath) + " bytes)");
  } catch (e) {
    fail("Could not back up the Open Ghost database. Close Open Ghost and try again. Details: " + e.message);
    return;
  }

  const db = new DatabaseSync(targetPath);
  let attached = false;
  try {
    db.exec("PRAGMA busy_timeout=15000;");
    db.exec("PRAGMA foreign_keys=ON;");
    db.exec("ATTACH DATABASE " + sqlString(sourcePath) + " AS src");
    attached = true;

    function columns(schema, table) {
      try {
        return db.prepare("PRAGMA " + schema + ".table_info(" + JSON.stringify(table) + ")").all().map((row) => row.name);
      } catch (e) { return []; }
    }

    function copyTable(table) {
      const sourceCols = columns("src", table);
      const targetCols = columns("main", table);
      if (!sourceCols.length || !targetCols.length) return 0;
      const targetSet = new Set(targetCols);
      const shared = sourceCols.filter((name) => targetSet.has(name));
      if (!shared.length) return 0;
      const list = shared.map((name) => '"' + name.replace(/"/g, '""') + '"').join(",");
      const statement = db.prepare(
        "INSERT OR IGNORE INTO main." + '"' + table + '" (' + list + ") " +
        "SELECT " + list + " FROM src." + '"' + table + '"'
      );
      return Number(statement.run().changes || 0);
    }

    const tables = [
      "project",
      "project_directory",
      "worktree",
      "permission",
      "credential",
      "instruction_blob",
      "blob",
      "session_v2",
      "session_message",
      "session_part",
      "instruction_entry",
      "instruction_state",
      "blob_ref",
    ];

    const inserted = {};
    db.exec("BEGIN IMMEDIATE;");
    try {
      for (const table of tables) inserted[table] = copyTable(table);
      db.exec("COMMIT;");
    } catch (e) {
      try { db.exec("ROLLBACK;"); } catch (ignore) {}
      throw e;
    }

    const missingSessions = db.prepare(
      "SELECT count(*) AS c FROM src.session_v2 s " +
      "WHERE NOT EXISTS (SELECT 1 FROM main.session_v2 d WHERE d.id = s.id)"
    ).get().c;
    const missingMessages = db.prepare(
      "SELECT count(*) AS c FROM src.session_message m " +
      "WHERE NOT EXISTS (SELECT 1 FROM main.session_message d WHERE d.id = m.id)"
    ).get().c;

    const totalSessions = db.prepare("SELECT count(*) AS c FROM main.session_v2").get().c;
    const totalMessages = db.prepare("SELECT count(*) AS c FROM main.session_message").get().c;
    const sourceSessions = db.prepare("SELECT count(*) AS c FROM src.session_v2").get().c;
    const sourceMessages = db.prepare("SELECT count(*) AS c FROM src.session_message").get().c;

    out("");
    out("Imported into Open Ghost:");
    out("  Projects added:  " + inserted.project);
    out("  Sessions added:  " + inserted.session_v2 + " of " + sourceSessions + " in OpenCode");
    out("  Messages added:  " + inserted.session_message + " of " + sourceMessages + " in OpenCode");
    if (inserted.session_part) out("  Message parts:   " + inserted.session_part);
    if (inserted.permission) out("  Permissions:     " + inserted.permission);
    if (inserted.credential) out("  Credentials:     " + inserted.credential);
    out("");
    out("Open Ghost now contains " + totalSessions + " sessions and " + totalMessages + " messages.");

    if (missingSessions !== 0 || missingMessages !== 0) {
      throw new Error("Verification failed: " + missingSessions + " sessions and " + missingMessages + " messages missing after import.");
    }
    out("Verification: all OpenCode sessions and messages are present in Open Ghost.");

    try { db.exec("DETACH DATABASE src"); attached = false; } catch (e) {}
    try { db.exec("PRAGMA main.wal_checkpoint(TRUNCATE);"); } catch (e) {}
    printConfigSummary(home);
    out("");
    out("Offline import complete.");
  } catch (e) {
    if (attached) { try { db.exec("DETACH DATABASE src"); } catch (ignore) {} }
    fail(e && e.message ? e.message : String(e));
  } finally {
    try { db.close(); } catch (e) {}
  }
}

try {
  main();
} catch (e) {
  fail(e && e.message ? e.message : String(e));
}
process.exit(process.exitCode || 0);
//__OG_JS_END__
