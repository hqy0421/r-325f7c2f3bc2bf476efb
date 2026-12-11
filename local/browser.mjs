
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { DevTools, capturePageImage } from './cdp.mjs';

function browserCandidates() {
  return [
    process.env.CHROMIUM_PATH,
    process.env.ProgramFiles && join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    process.env['ProgramFiles(x86)'] && join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ].filter(Boolean);
}

export async function findChromium() {
  for (const candidate of browserCandidates()) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      if (process.env.CHROMIUM_PATH === candidate) {
        throw new Error('CHROMIUM_PATH does not point to an accessible browser.');
      }
    }
  }
  throw new Error('Set CHROMIUM_PATH to the executable for a local Chromium browser.');
}

async function waitForPort(profile, processState) {
  const portFile = join(profile, 'DevToolsActivePort');
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (processState.error) {
      throw processState.error;
    }
    try {
      const [port, path] = (await readFile(portFile, 'utf8')).trim().split(/\r?\n/);
      if (Number(port) > 0 && path?.startsWith('/devtools/browser/')) {
        return 'http://127.0.0.1:' + port;
      }
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error;
      }
    }
    await pause(75);
  }
  throw new Error('Chromium did not start its local recording connection.');
}

async function waitForPage(origin) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const list = await fetch(new URL('/json/list', origin), { signal: AbortSignal.timeout(2000) }).then(r => r.json());
      const tab = list.find(target => target.type === 'page' && target.url === 'about:blank');
      if (tab) {
        return tab.webSocketDebuggerUrl;
      }
    } catch (error) {
      if (attempt === 49) {
        throw error;
      }
    }
    await pause(100);
  }
  throw new Error('The recorder browser did not open its initial tab.');
}

export async function launchChromium({ runtime, headless = false, width = 1300, height = 900 }) {
  const executable = await findChromium();
  const parent = resolve(runtime);
  await mkdir(parent, { recursive: true });
  const profile = await mkdtemp(join(parent, 'chromium-'));
  const flags = [
    '--user-data-dir=' + profile,
    '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-default-apps',
    '--disable-sync',
    '--window-size=' + width + ',' + height
  ];
  if (headless) {
    flags.push('--headless=new', '--hide-scrollbars');
  }
  const child = spawn(executable, [...flags, 'about:blank'], { stdio: 'ignore', windowsHide: headless });
  const state = {};
  child.on('error', error => {
    state.error = error;
  });
  const exited = once(child, 'exit').catch(() => []);
  let page;
  let cleaned;
  const cleanupProfile = () => {
    if (!resolve(profile).startsWith(parent + sep + 'chromium-')) {
      return Promise.reject(new Error('Chromium profile path is outside the runtime directory.'));
    }
    return cleaned ??= rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(error => {
      if (error.code !== 'EBUSY' && error.code !== 'EPERM') {
        throw error;
      }
    });
  };
  async function close() {
    if (page && child.exitCode == null) {
      await page.send('Browser.close').catch(() => {});
    }
    if (child.exitCode == null) {
      const timeout = await Promise.race([exited.then(() => false), pause(2000, true)]);
      if (timeout) {
        child.kill();
        await Promise.race([exited, pause(2000)]);
      }
    }
    page?.close();
    await cleanupProfile();
  }
  try {
    const recorderOrigin = await waitForPort(profile, state);
    page = await DevTools.connect(await waitForPage(recorderOrigin));
    await page.send('Page.enable');
    if (headless) {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    }
    return {
      page,
      exited,
      close,
      version: await page.send('Browser.getVersion'),
      async navigate(url) {
        const { errorText } = await page.send('Page.navigate', { url });
        if (errorText) {
          throw new Error(errorText);
        }
      },
      async capture(expectedOrigin) {
        const origin = await page.evaluate('location.origin');
        if (origin !== expectedOrigin) {
          throw new Error('The recording tab is no longer displaying the workbench.');
        }
        return capturePageImage(page);
      }
    };
  } catch (error) {
    await close();
    throw error;
  }
}
