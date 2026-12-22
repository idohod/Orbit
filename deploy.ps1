# Publishes the app to the website (Firebase Hosting), so every user gets the latest version.
# Run it after you've checked a change on localhost:   .\deploy.ps1
# Before publishing, raise ORBIT_VERSION in version.js (1.1 -> 1.2 ...) so open copies offer to refresh.
# First time only: run  npx firebase-tools login  and sign in with your Google account.
# After publishing, the same files are saved on GitHub as one commit per version ("Version 1.4") and pushed.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$config = Get-Content -Raw -Encoding UTF8 config.js
if ($config -notmatch "projectId:\s*'([^']+)'") {
  Write-Host "Add the Firebase settings to config.js first (projectId is empty)." -ForegroundColor Red
  exit 1
}
$project = $Matches[1]

# The version open copies of the app compare against: taken from version.js.
$versionJs = Get-Content -Raw -Encoding UTF8 version.js
if ($versionJs -notmatch "ORBIT_VERSION\s*=\s*'([^']+)'") {
  Write-Host "version.js has no ORBIT_VERSION." -ForegroundColor Red
  exit 1
}
$version = $Matches[1]
$lastFile = Join-Path $PSScriptRoot '.last-deployed-version'
if ((Test-Path $lastFile) -and ((Get-Content -Raw $lastFile).Trim() -eq $version)) {
  Write-Host "Note: version $version was already published. Raise ORBIT_VERSION in version.js if you want open copies to offer a refresh." -ForegroundColor Yellow
}
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'version.json'), "{`"version`":`"$version`"}`n")

Write-Host "Publishing version $version to https://$project.web.app ..." -ForegroundColor Cyan
npx --yes firebase-tools deploy --only "hosting,firestore:rules" --project $project
if ($LASTEXITCODE -eq 0) {
  [IO.File]::WriteAllText($lastFile, $version)
  Write-Host "Done: version $version is live at https://$project.web.app" -ForegroundColor Green
} else { exit $LASTEXITCODE }

# Save the published version on GitHub: one commit per version, then push.
if (Test-Path (Join-Path $PSScriptRoot '.git')) {
  git add -A
  git diff --cached --quiet
  if ($LASTEXITCODE -ne 0) {
    git commit -q -m "Version $version"
    if ($LASTEXITCODE -ne 0) { Write-Host 'Published, but the GitHub commit failed. Run: git commit' -ForegroundColor Yellow; exit 1 }
  } else { Write-Host 'No file changes since the last commit.' -ForegroundColor Yellow }
  git push -q origin HEAD
  if ($LASTEXITCODE -eq 0) { Write-Host "Saved version $version on GitHub" -ForegroundColor Green }
  else { Write-Host 'Published, but pushing to GitHub failed. Run: git push' -ForegroundColor Yellow; exit 1 }
}
