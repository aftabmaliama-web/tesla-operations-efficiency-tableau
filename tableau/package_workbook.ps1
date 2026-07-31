$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$workbookPath = Join-Path $scriptDir 'tesla_operations_efficiency.twb'
$hyperPath = Join-Path $scriptDir 'tesla_operations_efficiency.hyper'
$packagePath = Join-Path $scriptDir 'tesla_operations_efficiency.twbx'
$temporaryPath = Join-Path $scriptDir (
    'tesla_operations_efficiency.' + [guid]::NewGuid().ToString('N') + '.tmp'
)

if (-not (Test-Path -LiteralPath $workbookPath)) {
    throw "Workbook not found: $workbookPath"
}
if (-not (Test-Path -LiteralPath $hyperPath)) {
    throw "Hyper extract not found: $hyperPath"
}

try {
    $archive = [System.IO.Compression.ZipFile]::Open(
        $temporaryPath,
        [System.IO.Compression.ZipArchiveMode]::Create
    )
    try {
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $archive,
            $workbookPath,
            'tesla_operations_efficiency.twb',
            [System.IO.Compression.CompressionLevel]::Optimal
        ) | Out-Null
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $archive,
            $hyperPath,
            'tesla_operations_efficiency.hyper',
            [System.IO.Compression.CompressionLevel]::Optimal
        ) | Out-Null
    }
    finally {
        $archive.Dispose()
    }

    if (Test-Path -LiteralPath $packagePath) {
        [System.IO.File]::Copy($temporaryPath, $packagePath, $true)
    }
    else {
        [System.IO.File]::Move($temporaryPath, $packagePath)
    }
}
finally {
    if (Test-Path -LiteralPath $temporaryPath) {
        Remove-Item -LiteralPath $temporaryPath -Force
    }
}

Write-Output "Wrote $packagePath"
