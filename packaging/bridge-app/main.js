// openghost: egress bridge host
//
// Runs packaging/egress-bridge.mjs inside a bounded Electron app.
//
// Why: the service shim used to start the bridge with
// `electron.exe bridge.mjs` plus ELECTRON_RUN_AS_NODE=1. Builds with the
// RunAsNode fuse disabled ignore that variable, so the child became a full
// OpenGhost window, which started the service again - a fork bomb that spawned
// hundreds of Electron processes. Giving Electron a real app directory keeps
// the process bounded: this app only hosts the bridge HTTP server and its
// engine child.
import { app } from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// Isolated test runs must not fight an installed build for Electron's
// single-instance lock and disk cache in %APPDATA%\Open Ghost Bridge.
if (process.env.OPENCODE_DESKTOP_TEST_ROOT) {
  const hostData = path.join(process.env.OPENCODE_DESKTOP_TEST_ROOT, 'bridge-host')
  fs.mkdirSync(path.join(hostData, 'session'), { recursive: true })
  app.setPath('userData', hostData)
  app.setPath('sessionData', path.join(hostData, 'session'))
}

// Open Ghost owns WARP rotation in the main-process reset engine. The bundled
// CLI has its own WARP proxy manager that would flip the client to local-proxy
// mode every 15s. Its documented env switches are not honoured by this build,
// so force its egress config to a disabled direct state before the CLI starts.
process.env.OPENGHOSTAPP_DISABLE_WARP = '1'
process.env.OPENGHOSTAPP_AUTO_ROTATE = '0'
try {
  const dataHome = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share')
  const egressDir = path.join(dataHome, 'opencode')
  fs.mkdirSync(egressDir, { recursive: true })
  const egressOff = {
    schemaVersion: 2,
    enabled: false,
    mode: 'direct',
    activeMethod: 'direct',
    failoverOrder: ['wireguard', 'ssh-tunnel', 'cloudflare-worker', 'proxy-pool', 'cloudflare-warp', 'tor'],
    autoRotateOnLimit: false,
    autoResumeOnRotate: false,
    autoHarvestFreeProxies: false,
    proactiveRotateEvery: 0,
    rotateIdentity: false,
    targetScope: 'metered',
    customHosts: [],
    maxRotationsPerHour: 0,
    cooldownMs: 3000,
    activeWorkerIndex: 0,
    activeProxyIndex: 0,
    activeWireguardIndex: 0,
    activeSshIndex: 0,
    cloudflareWorkers: [],
    wireguardProfiles: [],
    sshTunnels: [],
    warpProxyUrl: 'socks5h://127.0.0.1:40000',
    warpRotateMode: 'tunnel',
    chainProxiesViaWarp: false,
    proxies: [],
    torSocksPort: 9150,
    torControlPort: 9151,
  }
  fs.writeFileSync(path.join(egressDir, 'openghost-egress.json'), JSON.stringify(egressOff) + '\n', 'utf8')
} catch {}

const here = path.dirname(fileURLToPath(import.meta.url))
// Dynamic import() on Windows rejects bare drive-letter paths with
// ERR_UNSUPPORTED_ESM_URL_SCHEME; always hand the loader a file:// URL.
const bridge = pathToFileURL(path.resolve(here, '..', 'egress-bridge.mjs')).href

// Single instance of the bridge host; the bridge itself also locks per state
// file, so a second host exits instead of spawning another engine.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('window-all-closed', () => {})
  app.whenReady().then(async () => {
    try {
      const { main } = await import(bridge)
      await main()
    } catch (err) {
      console.error('[egress-bridge] ' + (err?.stack ?? err))
      app.exit(1)
    }
  }).catch((err) => {
    console.error('[egress-bridge] ' + (err?.stack ?? err))
    app.exit(1)
  })
}
