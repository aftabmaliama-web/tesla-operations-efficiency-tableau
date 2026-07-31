$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.Xml.Linq

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$packagePath = Join-Path $scriptDir 'tesla_operations_efficiency.twbx'

if (-not (Test-Path -LiteralPath $packagePath)) {
    throw "Packaged workbook not found: $packagePath"
}

$archive = [System.IO.Compression.ZipFile]::OpenRead($packagePath)
try {
    $workbookEntries = @($archive.Entries | Where-Object { $_.FullName -like '*.twb' })
    $hyperEntries = @($archive.Entries | Where-Object { $_.FullName -like '*.hyper' })
    if ($workbookEntries.Count -ne 1) {
        throw "Packaged workbook entries=$($workbookEntries.Count), expected=1"
    }
    if ($hyperEntries.Count -ne 1) {
        throw "Packaged Hyper entries=$($hyperEntries.Count), expected=1"
    }

    $stream = $workbookEntries[0].Open()
    try {
        $document = [System.Xml.Linq.XDocument]::Load($stream)
    }
    finally {
        $stream.Dispose()
    }
}
finally {
    $archive.Dispose()
}

$descendants = @($document.Root.Descendants())
$worksheets = @($descendants | Where-Object { $_.Name.LocalName -eq 'worksheet' })
$dashboards = @($descendants | Where-Object { $_.Name.LocalName -eq 'dashboard' })
$worksheetNames = @($worksheets | ForEach-Object { $_.Attribute('name').Value })
$joins = @($descendants | Where-Object {
    $_.Name.LocalName -eq 'relation' -and
    $_.Attribute('type') -and
    $_.Attribute('type').Value -eq 'join'
})
$userInstances = @($descendants | Where-Object {
    $_.Name.LocalName -eq 'column-instance' -and
    $_.Attribute('derivation') -and
    $_.Attribute('derivation').Value -eq 'User'
})
$attributeInstances = @($descendants | Where-Object {
    $_.Name.LocalName -eq 'column-instance' -and
    $_.Attribute('derivation') -and
    $_.Attribute('derivation').Value -eq 'Attribute'
})
$dashboardText = ($dashboards | ForEach-Object { $_.Value }) -join "`n"
$requiredFootnote = ([char]0x2020).ToString() + ' Q4 2025 geographic revenue derived from FY2025 less 9M 2025 reported revenue.'
$worksheetDashboardZones = @($dashboards | ForEach-Object { $_.Descendants() } | Where-Object {
    $_.Name.LocalName -eq 'zone' -and
    $_.Attribute('name') -and
    $_.Attribute('name').Value -in $worksheetNames -and
    $_.Attribute('friendly-name')
})
$worksheetZonesShowingInternalTitles = @($worksheetDashboardZones | Where-Object {
    -not $_.Attribute('show-title') -or $_.Attribute('show-title').Value -ne 'false'
})
$geographicShareFormulas = @($descendants | Where-Object {
    $_.Name.LocalName -eq 'column' -and
    $_.Attribute('caption') -and
    $_.Attribute('caption').Value -eq 'Geographic Revenue Share'
} | ForEach-Object {
    @($_.Elements() | Where-Object { $_.Name.LocalName -eq 'calculation' }) |
        ForEach-Object { $_.Attribute('formula').Value }
})
$nonFixedGeographicShareFormulas = @($geographicShareFormulas | Where-Object {
    $_ -notmatch '\{\s*FIXED\s+\[quarter_id\]\s*:\s*SUM\(\[revenue_m\]\)\s*\}'
})
$latestQuarterColumns = @($descendants | Where-Object {
    $_.Name.LocalName -eq 'column' -and
    $_.Attribute('caption') -and
    $_.Attribute('caption').Value -eq 'Latest Complete Quarter'
})
$latestQuarterInternalNames = @($latestQuarterColumns | ForEach-Object {
    $_.Attribute('name').Value.Trim('[', ']')
} | Sort-Object -Unique)
$latestQuarterFilters = @($descendants | Where-Object {
    if ($_.Name.LocalName -ne 'filter' -or -not $_.Attribute('column')) {
        return $false
    }
    $filterColumnValue = $_.Attribute('column').Value
    @($latestQuarterInternalNames | Where-Object { $filterColumnValue.Contains($_) }).Count -gt 0
})
$sharedLatestQuarterZones = @($worksheetDashboardZones | Where-Object {
    $_.Attribute('name').Value -eq 'Shared - Latest Quarter Label'
})
$sharedLatestQuarterViewpoints = @($descendants | Where-Object {
    $_.Name.LocalName -eq 'viewpoint' -and
    $_.Attribute('name') -and
    $_.Attribute('name').Value -eq 'Shared - Latest Quarter Label'
})
$dashboardSizes = @($dashboards | ForEach-Object {
    @($_.Elements() | Where-Object { $_.Name.LocalName -eq 'size' })[0]
})
$invalidDashboardSizes = @($dashboardSizes | Where-Object {
    -not $_ -or
    $_.Attribute('minwidth').Value -ne '1366' -or
    $_.Attribute('maxwidth').Value -ne '1366' -or
    $_.Attribute('minheight').Value -ne '850' -or
    $_.Attribute('maxheight').Value -ne '850'
})

$failures = @()
if ($worksheets.Count -ne 35) { $failures += "worksheets=$($worksheets.Count), expected=35" }
if ($dashboards.Count -ne 3) { $failures += "dashboards=$($dashboards.Count), expected=3" }
if ($joins.Count -ne 0) { $failures += "physical joins=$($joins.Count), expected=0" }
if ($userInstances.Count -eq 0) { $failures += 'no User/AGG calculated-field instances found' }
if ($attributeInstances.Count -ne 6) { $failures += "Attribute/ATTR instances=$($attributeInstances.Count), expected=6" }
if (-not $dashboardText.Contains($requiredFootnote)) { $failures += 'required Q4 2025 geography footnote missing' }
if ($worksheetDashboardZones.Count -ne 37 -or $worksheetZonesShowingInternalTitles.Count -ne 0) { $failures += 'dashboard worksheet zones must hide internal worksheet names' }
if ($geographicShareFormulas.Count -eq 0 -or $nonFixedGeographicShareFormulas.Count -ne 0) { $failures += 'geographic revenue share must use a fixed quarterly denominator' }
if ($latestQuarterFilters.Count -ne 14) { $failures += "latest-quarter KPI filters=$($latestQuarterFilters.Count), expected=14" }
if ($sharedLatestQuarterZones.Count -ne 3) { $failures += "latest-quarter context zones=$($sharedLatestQuarterZones.Count), expected=3" }
if ($sharedLatestQuarterViewpoints.Count -ne 3) { $failures += "latest-quarter visual viewpoints=$($sharedLatestQuarterViewpoints.Count), expected=3" }
if ($dashboardSizes.Count -ne 3 -or $invalidDashboardSizes.Count -ne 0) { $failures += 'dashboard presentation size must be fixed at 1366x850' }

if ($failures.Count -gt 0) {
    $failures | ForEach-Object { Write-Error $_ }
    exit 1
}

Write-Output 'TABLEAU PACKAGED WORKBOOK VALIDATION: PASS'
Write-Output 'Package entries: 1 workbook, 1 Hyper extract'
Write-Output "Worksheets: $($worksheets.Count)"
Write-Output "Dashboards: $($dashboards.Count)"
Write-Output "User/AGG instances: $($userInstances.Count)"
Write-Output "Attribute/ATTR instances: $($attributeInstances.Count)"
Write-Output 'Q4 2025 geography footnote: present'
Write-Output 'Dashboard worksheet titles: polished text zones'
Write-Output 'Geographic revenue share: fixed quarterly denominator'
Write-Output "Latest-quarter KPI filters: $($latestQuarterFilters.Count)"
Write-Output 'Latest-quarter context: shown on all three dashboards'
Write-Output 'Latest-quarter visual viewpoints: registered on all three dashboards'
Write-Output 'Presentation canvas: fixed 1366x850'
Write-Output 'Physical joins: 0'
Write-Output 'XML well-formed: yes'
