import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAndroidEnvironment, reportAndroidEnvironment } from './check-android-env.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const android = join(root, 'android');
const cache = join(root, '.tool-cache');

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed (${result.signal ?? result.status}).`);
  }
}

function propertyValue(value) {
  return value.replace(/[\\\s=:#!]/g, (character) => `\\${character}`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--release')) {
    throw new Error('Usage: node scripts/build-apk.mjs [--release]');
  }
  const release = args[0] === '--release';
  const variant = release ? 'release' : 'debug';
  const environment = checkAndroidEnvironment();
  if (!reportAndroidEnvironment(environment)) {
    throw new Error('Install the missing Android components before assembling the APK.');
  }

  const javaHome = join(cache, 'java-home');
  const androidUserHome = join(cache, 'android-user');
  const tmp = join(cache, 'tmp');
  const gradleUserHome = join(cache, 'gradle');
  for (const directory of [javaHome, androidUserHome, tmp, gradleUserHome]) {
    await mkdir(directory, { recursive: true });
  }
  const env = {
    ...process.env,
    CI: '1',
    ANDROID_HOME: environment.sdkPath,
    ANDROID_SDK_ROOT: environment.sdkPath,
    ANDROID_USER_HOME: androidUserHome,
    GRADLE_USER_HOME: gradleUserHome,
    TMPDIR: tmp,
    JAVA_TOOL_OPTIONS: [
      process.env.JAVA_TOOL_OPTIONS,
      '-XX:-UsePerfData',
      `-Duser.home="${javaHome}"`,
      `-Djava.io.tmpdir="${tmp}"`,
    ].filter(Boolean).join(' '),
  };

  run(process.execPath, ['scripts/sync-web.mjs'], { env });
  run('npx', ['--no-install', 'cap', 'sync', 'android'], { env });
  await writeFile(join(android, 'local.properties'), `sdk.dir=${propertyValue(environment.sdkPath)}\n`);
  const gradleArgs = [release ? 'assembleRelease' : 'assembleDebug'];
  if (process.env.LEXIPDF_GRADLE_ONLINE !== '1') gradleArgs.push('--offline');
  run('./gradlew', gradleArgs, { cwd: android, env });

  const output = join(android, 'app/build/outputs/apk', variant);
  const metadata = JSON.parse(await readFile(join(output, 'output-metadata.json'), 'utf8'));
  const apkName = `app-${variant}.apk`;
  if (!metadata.elements.some((element) => element.outputFile === apkName)) {
    throw new Error(release
      ? 'No signed release APK. Set keystore.properties or the LEXIPDF_* signing variables.'
      : 'Gradle did not report a debug APK.');
  }
  const apk = join(output, apkName);
  run(join(environment.sdkPath, 'build-tools/35.0.0/apksigner'), ['verify', apk], { env });
  const artifacts = join(root, 'release-artifacts');
  await mkdir(artifacts, { recursive: true });
  await copyFile(apk, join(artifacts, `LexiPDF-${variant}.apk`));
  console.log(`Archived release-artifacts/LexiPDF-${variant}.apk`);
}

main().catch((error) => {
  console.error(`APK build failed: ${error.message}`);
  if (error.message.startsWith('./gradlew') && process.env.LEXIPDF_GRADLE_ONLINE !== '1') {
    console.error('For an empty Gradle dependency cache, run this command once with LEXIPDF_GRADLE_ONLINE=1.');
  }
  process.exitCode = 1;
});
