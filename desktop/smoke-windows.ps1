# Run only on a disposable hosted Windows runner. The installer can register file associations.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:LEXIPDF_RUNNER -ne 'github-hosted') {
    throw 'Use a GitHub-hosted runner for this installer test.'
}
$version = (Get-Content desktop/package.json -Raw | ConvertFrom-Json).version
$setup = Get-Item "release/LexiPDF-$version-setup.exe"
$portable = Get-Item "release/LexiPDF-$version-portable.exe"
$install = Join-Path $env:RUNNER_TEMP 'LexiPDF-test'
$fixture = Join-Path $env:RUNNER_TEMP 'LexiPDF sample.pdf'
node -e "require('pdf-lib').PDFDocument.create().then(async doc => { doc.addPage(); require('fs').writeFileSync(process.argv[1], await doc.save()); })" $fixture
if ($LASTEXITCODE -ne 0) { throw 'Could not create the test PDF.' }

function Test-Reader([string]$exe, [string]$edition) {
    $profile = Join-Path $env:RUNNER_TEMP "profile-$edition"
    $arguments = '--user-data-dir="{0}" "{1}"' -f $profile, $fixture
    $launcher = Start-Process -FilePath $exe -ArgumentList $arguments -PassThru
    $limit = (Get-Date).AddSeconds(75)
    do {
        Start-Sleep -Seconds 1
        $window = Get-Process -Name LexiPDF -ErrorAction SilentlyContinue |
            Where-Object { $_.MainWindowTitle -like '*LexiPDF sample.pdf*' } |
            Select-Object -First 1
        if ($window) {
            Write-Host "$edition opened $($window.MainWindowTitle)"
            if (-not $window.CloseMainWindow() -or -not $window.WaitForExit(20000)) {
                throw "$edition did not close normally."
            }
            if (-not $launcher.WaitForExit(20000)) { throw "$edition launcher did not exit." }
            return
        }
    } while ((Get-Date) -lt $limit)
    Get-Process -Name 'LexiPDF*' -ErrorAction SilentlyContinue | Format-Table Id, ProcessName, MainWindowTitle
    throw "$edition did not open the test PDF."
}

$installer = Start-Process -FilePath $setup.FullName -ArgumentList "/S /D=$install" -Wait -PassThru
if ($installer.ExitCode -ne 0) { throw "Installer failed with $($installer.ExitCode)" }
Test-Reader (Join-Path $install 'LexiPDF.exe') 'installed'
Test-Reader $portable.FullName 'portable'
@($setup, $portable) | ForEach-Object {
    $hash = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $($_.Name)"
} | Set-Content -LiteralPath release/SHA256SUMS.txt -Encoding ascii
