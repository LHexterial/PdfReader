import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function isDirectory(path) {
  return statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;
}

export function checkAndroidEnvironment() {
  const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java';
  const version = spawnSync(java, ['-XX:-UsePerfData', '-version'], { encoding: 'utf8' });
  const javaVersion = version.stderr?.split('\n').find((line) => /version "\d+/.test(line))?.trim();
  const javaReady = version.status === 0 && /version "21(?:[.+-]|")/.test(javaVersion ?? '');

  const candidates = [
    ['ANDROID_HOME', process.env.ANDROID_HOME],
    ['ANDROID_SDK_ROOT', process.env.ANDROID_SDK_ROOT],
    ['~/Android/Sdk', join(homedir(), 'Android', 'Sdk')],
  ];
  const sdk = candidates.find(([, path]) => path && isDirectory(path));
  const sdkPath = sdk ? resolve(sdk[1]) : undefined;
  const required = [
    ['platform-tools', 'platform-tools', 'adb'],
    ['platforms;android-35', 'platforms/android-35', 'android.jar'],
    ['build-tools;35.0.0', 'build-tools/35.0.0', 'apksigner'],
  ];
  const components = required.map(([name, dir, file]) => ({
    name,
    ready: !!sdkPath && (statSync(join(sdkPath, dir, file), { throwIfNoEntry: false })?.isFile() ?? false),
  }));

  return { java, javaVersion, javaReady, sdk, sdkPath, candidates, components };
}

export function reportAndroidEnvironment(environment) {
  const { java, javaVersion, javaReady, sdk, sdkPath, candidates, components } = environment;
  console.log(`[${javaReady ? 'OK' : 'MISSING'}] Java 21 (${java}): ${javaVersion ?? 'not found'}`);
  for (const [name, path] of candidates) {
    console.log(`  ${name}: ${path || '(unset)'}`);
  }
  console.log(`[${sdkPath ? 'OK' : 'MISSING'}] Android SDK: ${sdkPath ? `${sdkPath} (${sdk[0]})` : 'not found'}`);
  for (const { name, ready } of components) {
    console.log(`[${ready ? 'OK' : 'MISSING'}] ${name}`);
  }

  const ready = javaReady && !!sdkPath && components.every((component) => component.ready);
  console.log(ready ? 'Android build environment is ready.' : 'Android build environment is incomplete.');
  return ready;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = reportAndroidEnvironment(checkAndroidEnvironment()) ? 0 : 1;
}
