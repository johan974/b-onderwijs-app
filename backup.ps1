param(
    [string]$OutputDirectory = $PSScriptRoot,
    [string]$ProjectRoot = $PSScriptRoot
)

$ErrorActionPreference = "Stop"

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$zipName = "berea-onderwijs-pwa-$timestamp.zip"
$zipPath = Join-Path $OutputDirectory $zipName
$stageRoot = Join-Path ([System.IO.Path]::GetTempPath()) "berea-onderwijs-pwa-backup-$timestamp"

try {
    New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
    New-Item -ItemType Directory -Path $stageRoot -Force | Out-Null

    foreach ($pattern in @(".gitignore", "angular.json", "backup.ps1", "package.json", "tsconfig.json", "README.md", "wrangler.jsonc")) {
        Get-ChildItem -LiteralPath $ProjectRoot -Filter $pattern -File | ForEach-Object {
            Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $stageRoot $_.Name) -Force
        }
    }

    foreach ($module in @(".github", "design", "public", "src", "tests", "tools", "worker")) {
        $appSrc = Join-Path $ProjectRoot $module
        if (Test-Path -LiteralPath $appSrc) {
            $moduleParent = Split-Path -Path $module -Parent
            $moduleStage = Join-Path $stageRoot $moduleParent
            New-Item -ItemType Directory -Path $moduleStage -Force | Out-Null
            Copy-Item -LiteralPath $appSrc -Destination $moduleStage -Recurse -Force
        }
        else {
            Write-Warning "Skipped missing module path: $appSrc"
        }
    }

    if (Test-Path -LiteralPath $zipPath) {
        Remove-Item -LiteralPath $zipPath -Force
    }

    Compress-Archive -Path (Join-Path $stageRoot "*") -DestinationPath $zipPath -CompressionLevel Optimal
    Write-Host "Created backup: $zipPath"
}
finally {
    if (Test-Path -LiteralPath $stageRoot) {
        Remove-Item -LiteralPath $stageRoot -Recurse -Force
    }
}