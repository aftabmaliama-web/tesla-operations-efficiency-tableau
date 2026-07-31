$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Xml.Linq

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Split-Path -Parent $scriptDir
$workbookPath = Join-Path $scriptDir 'tesla_operations_efficiency.twb'
$hyperPath = Join-Path $scriptDir 'tesla_operations_efficiency.hyper'

if (-not (Test-Path -LiteralPath $workbookPath)) {
    throw "Workbook not found: $workbookPath"
}

$document = [System.Xml.Linq.XDocument]::Load($workbookPath)
$root = $document.Root

if ($root.Name.LocalName -ne 'workbook') {
    throw 'Root element is not workbook.'
}

$descendants = @($root.Descendants())
$relationships = @($descendants | Where-Object { $_.Name.LocalName -eq 'relationship' })
$worksheets = @($descendants | Where-Object { $_.Name.LocalName -eq 'worksheet' })
$dashboards = @($descendants | Where-Object { $_.Name.LocalName -eq 'dashboard' })
$objects = @($descendants | Where-Object { $_.Name.LocalName -eq 'object' })
$extracts = @($descendants | Where-Object { $_.Name.LocalName -eq 'extract' })
$enabledExtracts = @($extracts | Where-Object {
    $_.Attribute('enabled') -and $_.Attribute('enabled').Value -eq 'true'
})
$hyperConnections = @($extracts | ForEach-Object { $_.Descendants() } | Where-Object {
    $_.Name.LocalName -eq 'connection' -and
    $_.Attribute('class') -and $_.Attribute('class').Value -eq 'hyper' -and
    $_.Attribute('dbname') -and
    [System.IO.Path]::GetFileName($_.Attribute('dbname').Value) -eq 'tesla_operations_efficiency.hyper'
})
$extractObjectProperties = @($objects | ForEach-Object { $_.Elements() } | Where-Object {
    $_.Name.LocalName -eq 'properties' -and
    $_.Attribute('context') -and $_.Attribute('context').Value -eq 'extract'
})
$joins = @($descendants | Where-Object {
    $_.Name.LocalName -eq 'relation' -and $_.Attribute('type') -and $_.Attribute('type').Value -eq 'join'
})

$expectedDashboards = @('Executive Pulse', 'Vehicle Operations', 'Economics & Geography')
$actualDashboards = @($dashboards | ForEach-Object { $_.Attribute('name').Value })
$missingDashboards = @($expectedDashboards | Where-Object { $_ -notin $actualDashboards })

$expectedCalculations = @(
    'Total Production',
    'Total Deliveries',
    'Production-Delivery Gap',
    'Production-Delivery Gap %',
    'Delivery Conversion Ratio',
    'Delivery Growth QoQ',
    'Delivery Growth YoY',
    'Gross Margin Change in bps',
    'Operating Margin Change in bps',
    'Automotive Revenue per Delivery Proxy',
    'Geographic Revenue Share',
    'FCF Margin',
    'Energy Deployment Growth QoQ',
    'Production-Delivery Signal',
    'Latest Delivery Growth YoY',
    'Latest Delivery Growth QoQ',
    'Latest FCF Margin',
    'Latest Automotive Revenue per Delivery Proxy',
    'Latest Complete Quarter',
    'Latest Quarter Label',
    'Latest Executive Insight'
)
$calculationColumns = @($descendants | Where-Object {
    $_.Name.LocalName -eq 'column' -and @($_.Elements() | Where-Object { $_.Name.LocalName -eq 'calculation' }).Count -gt 0
})
$actualCalculations = @($calculationColumns | ForEach-Object { $_.Attribute('caption').Value })
$uniqueActualCalculations = @($actualCalculations | Sort-Object -Unique)
$primaryDatasource = @($root.Elements() | Where-Object {
    $_.Name.LocalName -eq 'datasources'
} | ForEach-Object {
    $_.Elements() | Where-Object { $_.Name.LocalName -eq 'datasource' }
})[0]
$definedCalculationColumns = @($primaryDatasource.Elements() | Where-Object {
    $_.Name.LocalName -eq 'column' -and @($_.Elements() | Where-Object { $_.Name.LocalName -eq 'calculation' }).Count -gt 0
})
$uniqueCalculationInternalNames = @($definedCalculationColumns | ForEach-Object {
    $_.Attribute('name').Value
} | Sort-Object -Unique)
$missingCalculations = @($expectedCalculations | Where-Object { $_ -notin $actualCalculations })

$expectedCsvs = @(
    'dim_period.csv',
    'dim_model_group.csv',
    'dim_geography.csv',
    'fact_quarterly_company.csv',
    'fact_vehicle_operations.csv',
    'fact_geographic_revenue.csv'
)
$missingCsvs = @($expectedCsvs | Where-Object {
    -not (Test-Path -LiteralPath (Join-Path $repoRoot "data\$_"))
})

$relationEndpoints = @($descendants | Where-Object {
    $_.Name.LocalName -in @('first-end-point', 'second-end-point')
})
$objectIds = @($descendants | Where-Object { $_.Name.LocalName -eq 'object' } | ForEach-Object {
    $_.Attribute('id').Value
})
$orphanEndpoints = @($relationEndpoints | Where-Object {
    $_.Attribute('object-id').Value -notin $objectIds
})

$namedTextConnections = @($descendants | Where-Object {
    $_.Name.LocalName -eq 'connection' -and $_.Attribute('class') -and $_.Attribute('class').Value -eq 'textscan'
})
$invalidDataDirectories = @($namedTextConnections | Where-Object {
    -not $_.Attribute('directory') -or $_.Attribute('directory').Value -ne '../data'
})

$dashboardZoneNames = @($dashboards | ForEach-Object { $_.Descendants() } | Where-Object {
    $_.Name.LocalName -eq 'zone' -and $_.Attribute('name')
} | ForEach-Object { $_.Attribute('name').Value })
$worksheetNames = @($worksheets | ForEach-Object { $_.Attribute('name').Value })
$orphanDashboardZones = @($dashboardZoneNames | Where-Object { $_ -notin $worksheetNames })

$rootChildNames = @($root.Elements() | ForEach-Object { $_.Name.LocalName })
$requiredOrder = @('document-format-change-manifest', 'preferences', 'datasources', 'worksheets', 'dashboards', 'windows', 'thumbnails')
$actualRequiredOrder = @($rootChildNames | Where-Object { $_ -in $requiredOrder })
$orderMismatch = -not (($actualRequiredOrder -join '|') -eq ($requiredOrder -join '|'))

$emptyWorksheets = @($worksheets | Where-Object {
    $rows = @($_.Descendants() | Where-Object { $_.Name.LocalName -eq 'rows' })[0]
    $cols = @($_.Descendants() | Where-Object { $_.Name.LocalName -eq 'cols' })[0]
    [string]::IsNullOrWhiteSpace($rows.Value) -and [string]::IsNullOrWhiteSpace($cols.Value)
})
$filterZones = @($descendants | Where-Object {
    $_.Name.LocalName -eq 'zone' -and $_.Attribute('type-v2') -and $_.Attribute('type-v2').Value -eq 'filter'
})
$actions = @($descendants | Where-Object { $_.Name.LocalName -eq 'action' })
$filterDashboards = @($dashboards | Where-Object {
    @($_.Descendants() | Where-Object {
        $_.Name.LocalName -eq 'zone' -and $_.Attribute('type-v2') -and $_.Attribute('type-v2').Value -eq 'filter'
    }).Count -gt 0
})
$filterDashboardsMissingDependencies = @($filterDashboards | Where-Object {
    @($_.Elements() | Where-Object { $_.Name.LocalName -eq 'datasource-dependencies' }).Count -eq 0
})
$dashboardText = ($dashboards | ForEach-Object { $_.Value }) -join "`n"
$requiredFootnote = ([char]0x2020).ToString() + ' Q4 2025 geographic revenue derived from FY2025 less 9M 2025 reported revenue.'
$grossMarginColumns = @($descendants | Where-Object {
    $_.Name.LocalName -eq 'column' -and $_.Attribute('name') -and $_.Attribute('name').Value -eq '[gross_margin_pct]'
})
$operatingMarginColumns = @($descendants | Where-Object {
    $_.Name.LocalName -eq 'column' -and $_.Attribute('name') -and $_.Attribute('name').Value -eq '[operating_margin_pct]'
})
$literalMarginFormats = @($grossMarginColumns + $operatingMarginColumns | Where-Object {
    $_.Attribute('default-format') -and $_.Attribute('default-format').Value -eq '0.0\%'
})
$bpsFormulas = @($calculationColumns | Where-Object {
    $_.Attribute('caption') -and $_.Attribute('caption').Value -in @('Gross Margin Change in bps', 'Operating Margin Change in bps')
} | ForEach-Object {
    @($_.Elements() | Where-Object { $_.Name.LocalName -eq 'calculation' })[0].Attribute('formula').Value
})
$badBpsFormulas = @($bpsFormulas | Where-Object { $_ -notmatch '\*\s*100\s*$' })
$growthWorksheets = @($worksheetNames | Where-Object {
    $_ -in @('Executive KPI - Delivery Growth YoY', 'Executive KPI - Delivery Growth QoQ')
})
$worksheetDashboardZones = @($descendants | Where-Object {
    $_.Name.LocalName -eq 'zone' -and
    $_.Attribute('name') -and
    $_.Attribute('name').Value -in $worksheetNames -and
    $_.Attribute('friendly-name')
})
$worksheetZonesShowingInternalTitles = @($worksheetDashboardZones | Where-Object {
    -not $_.Attribute('show-title') -or $_.Attribute('show-title').Value -ne 'false'
})
$geographicShareFormulas = @($calculationColumns | Where-Object {
    $_.Attribute('caption') -and $_.Attribute('caption').Value -eq 'Geographic Revenue Share'
} | ForEach-Object {
    @($_.Elements() | Where-Object { $_.Name.LocalName -eq 'calculation' })[0].Attribute('formula').Value
})
$nonFixedGeographicShareFormulas = @($geographicShareFormulas | Where-Object {
    $_ -notmatch '\{\s*FIXED\s+\[quarter_id\]\s*:\s*SUM\(\[revenue_m\]\)\s*\}'
})
$requiredDisplayTitles = @(
    'DELIVERIES',
    'PRODUCTION',
    'Delivery Conversion Ratio',
    'Revenue Mix',
    'Geographic Revenue Share',
    'Geographic Revenue Trend'
)
$missingDisplayTitles = @($requiredDisplayTitles | Where-Object {
    -not $dashboardText.Contains($_)
})
$aggregateCalculationInternalNames = @($definedCalculationColumns | Where-Object {
    $formula = @($_.Elements() | Where-Object { $_.Name.LocalName -eq 'calculation' })[0].Attribute('formula').Value
    $formula -match '\b(SUM|AVG|MIN|MAX|ATTR|COUNT|COUNTD|LOOKUP|WINDOW_[A-Z_]*)\s*\(' -and
    (-not $_.Attribute('caption') -or $_.Attribute('caption').Value -ne 'Latest Complete Quarter')
} | ForEach-Object {
    $_.Attribute('name').Value
})
$aggregateCalculationInstances = @($descendants | Where-Object {
    $_.Name.LocalName -eq 'column-instance' -and
    $_.Attribute('column') -and
    $_.Attribute('column').Value -in $aggregateCalculationInternalNames
})
$invalidAggregateCalculationInstances = @($aggregateCalculationInstances | Where-Object {
    -not $_.Attribute('derivation') -or $_.Attribute('derivation').Value -ne 'User' -or
    -not $_.Attribute('name') -or $_.Attribute('name').Value -notmatch '^\[usr:'
})
$provenanceTooltipColumns = @(
    '[derived_flag]',
    '[derivation_note]',
    '[source_id (fact_geographic_revenue.csv)]'
)
$provenanceTooltipInstances = @($descendants | Where-Object {
    $_.Name.LocalName -eq 'column-instance' -and
    $_.Attribute('column') -and
    $_.Attribute('column').Value -in $provenanceTooltipColumns
})
$invalidProvenanceTooltipInstances = @($provenanceTooltipInstances | Where-Object {
    -not $_.Attribute('derivation') -or $_.Attribute('derivation').Value -ne 'Attribute' -or
    -not $_.Attribute('name') -or $_.Attribute('name').Value -notmatch '^\[attr:'
})
$latestCalculationCaptions = @(
    'Latest Delivery Growth YoY',
    'Latest Delivery Growth QoQ',
    'Latest FCF Margin',
    'Latest Automotive Revenue per Delivery Proxy',
    'Latest Complete Quarter',
    'Latest Quarter Label',
    'Latest Executive Insight'
)
$latestCalculationColumns = @($definedCalculationColumns | Where-Object {
    $_.Attribute('caption') -and $_.Attribute('caption').Value -in $latestCalculationCaptions
})
$invalidLatestCalculationFormulas = @($latestCalculationColumns | Where-Object {
    $formula = @($_.Elements() | Where-Object { $_.Name.LocalName -eq 'calculation' })[0].Attribute('formula').Value
    $formula -notmatch '\{\s*FIXED\s*:\s*MAX\(\[sort_key\]\)\s*\}' -or
    $formula -match '20\d{2}Q[1-4]'
})
$latestQuarterColumn = @($definedCalculationColumns | Where-Object {
    $_.Attribute('caption') -and $_.Attribute('caption').Value -eq 'Latest Complete Quarter'
})[0]
$latestQuarterInternalName = if ($latestQuarterColumn) { $latestQuarterColumn.Attribute('name').Value.Trim('[', ']') } else { '' }
$latestQuarterFilters = @($descendants | Where-Object {
    $_.Name.LocalName -eq 'filter' -and
    $_.Attribute('column') -and
    -not [string]::IsNullOrWhiteSpace($latestQuarterInternalName) -and
    $_.Attribute('column').Value.Contains($latestQuarterInternalName)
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
if ($relationships.Count -ne 5) { $failures += "relationship count=$($relationships.Count), expected=5" }
if ($uniqueActualCalculations.Count -ne 21) { $failures += "unique calculation count=$($uniqueActualCalculations.Count), expected=21" }
if ($uniqueCalculationInternalNames.Count -ne 21) { $failures += "unique calculation internal-name count=$($uniqueCalculationInternalNames.Count), expected=21" }
if ($worksheets.Count -ne 35) { $failures += "worksheet count=$($worksheets.Count), expected=35" }
if ($dashboards.Count -ne 3) { $failures += "dashboard count=$($dashboards.Count), expected=3" }
if ($objects.Count -ne 6) { $failures += "logical object count=$($objects.Count), expected=6" }
if ($joins.Count -ne 0) { $failures += "physical joins found=$($joins.Count), expected=0" }
if ($extracts.Count -ne 1 -or $enabledExtracts.Count -ne 1) { $failures += "enabled extract sections=$($enabledExtracts.Count), expected=1" }
if ($hyperConnections.Count -ne 1) { $failures += "Hyper connections=$($hyperConnections.Count), expected=1 extract connection" }
if ($extractObjectProperties.Count -ne 6) { $failures += "logical-table extract mappings=$($extractObjectProperties.Count), expected=6" }
if (-not (Test-Path -LiteralPath $hyperPath)) { $failures += "Hyper extract not found: $hyperPath" }
if ($missingDashboards.Count -ne 0) { $failures += "missing dashboards=$($missingDashboards -join ', ')" }
if ($missingCalculations.Count -ne 0) { $failures += "missing calculations=$($missingCalculations -join ', ')" }
if ($missingCsvs.Count -ne 0) { $failures += "missing CSVs=$($missingCsvs -join ', ')" }
if ($orphanEndpoints.Count -ne 0) { $failures += "orphan relationship endpoints=$($orphanEndpoints.Count)" }
if ($namedTextConnections.Count -ne 1) { $failures += "textscan connections=$($namedTextConnections.Count), expected=1" }
if ($invalidDataDirectories.Count -ne 0) { $failures += 'textscan connection does not use ../data' }
if ($orphanDashboardZones.Count -ne 0) { $failures += "dashboard zones without worksheets=$($orphanDashboardZones -join ', ')" }
if ($orderMismatch) { $failures += "workbook child order=$($actualRequiredOrder -join ', ')" }
if ($emptyWorksheets.Count -ne 0) { $failures += "empty worksheets=$(@($emptyWorksheets | ForEach-Object { $_.Attribute('name').Value }) -join ', ')" }
if ($filterZones.Count -ne 2) { $failures += "dashboard filter cards=$($filterZones.Count), expected=2" }
if ($actions.Count -ne 2) { $failures += "dashboard filter actions=$($actions.Count), expected=2" }
if ($filterDashboardsMissingDependencies.Count -ne 0) { $failures += 'filter dashboards are missing dashboard-level datasource dependencies' }
if (-not $dashboardText.Contains($requiredFootnote)) { $failures += 'required Q4 2025 geography footnote missing' }
if ($literalMarginFormats.Count -lt 2) { $failures += 'literal percentage-point formats missing for margin fields' }
if ($badBpsFormulas.Count -ne 0 -or $bpsFormulas.Count -ne 2) { $failures += 'basis-point formulas do not both multiply percentage-point differences by 100' }
if ($growthWorksheets.Count -ne 2) { $failures += 'Executive Pulse does not include both YoY and QoQ delivery-growth worksheets' }
if ($aggregateCalculationInstances.Count -eq 0 -or $invalidAggregateCalculationInstances.Count -ne 0) { $failures += 'aggregate calculated-field instances must use User/AGG derivation' }
if ($provenanceTooltipInstances.Count -ne 6 -or $invalidProvenanceTooltipInstances.Count -ne 0) { $failures += 'geographic provenance tooltip fields must use ATTR derivation' }
if ($worksheetDashboardZones.Count -ne 37 -or $worksheetZonesShowingInternalTitles.Count -ne 0) { $failures += 'dashboard worksheet zones must hide internal worksheet names' }
if ($geographicShareFormulas.Count -eq 0 -or $nonFixedGeographicShareFormulas.Count -ne 0) { $failures += 'geographic revenue share must use a fixed quarterly denominator' }
if ($missingDisplayTitles.Count -ne 0) { $failures += "missing polished display titles=$($missingDisplayTitles -join ', ')" }
if ($latestCalculationColumns.Count -ne 7 -or $invalidLatestCalculationFormulas.Count -ne 0) { $failures += 'latest-period calculations must derive the period from FIXED MAX(sort_key) without hard-coded quarter IDs' }
if ($latestQuarterFilters.Count -ne 14) { $failures += "latest-quarter KPI filters=$($latestQuarterFilters.Count), expected=14" }
if ($sharedLatestQuarterZones.Count -ne 3) { $failures += "latest-quarter context zones=$($sharedLatestQuarterZones.Count), expected=3" }
if ($sharedLatestQuarterViewpoints.Count -ne 3) { $failures += "latest-quarter visual viewpoints=$($sharedLatestQuarterViewpoints.Count), expected=3" }
if ($dashboardSizes.Count -ne 3 -or $invalidDashboardSizes.Count -ne 0) { $failures += 'dashboard presentation size must be fixed at 1366x850' }

if ($failures.Count -gt 0) {
    $failures | ForEach-Object { Write-Error $_ }
    exit 1
}

Write-Output 'TABLEAU VISUAL WORKBOOK VALIDATION: PASS'
Write-Output "Relationships: $($relationships.Count)"
Write-Output "Logical tables: $($objects.Count)"
Write-Output "Calculated fields: $($uniqueActualCalculations.Count)"
Write-Output "Populated worksheets: $($worksheets.Count)"
Write-Output "Dashboards: $($dashboards.Count)"
Write-Output "Dashboard filter cards: $($filterZones.Count)"
Write-Output "Dashboard filter actions: $($actions.Count)"
Write-Output 'Filter dashboard datasource dependencies: present'
Write-Output 'Q4 2025 geography footnote: present'
Write-Output 'Margin percentage-point formats: literal percent'
Write-Output 'Basis-point formulas: percentage-point difference x 100'
Write-Output 'Aggregate calculated fields: User/AGG derivation'
Write-Output 'Geographic provenance tooltips: ATTR derivation'
Write-Output 'Dashboard worksheet titles: polished text zones'
Write-Output 'Geographic revenue share: fixed quarterly denominator'
Write-Output 'Latest quarter: dynamic FIXED MAX(sort_key)'
Write-Output "Latest-quarter KPI filters: $($latestQuarterFilters.Count)"
Write-Output 'Latest-quarter context: shown on all three dashboards'
Write-Output 'Latest-quarter visual viewpoints: registered on all three dashboards'
Write-Output 'Presentation canvas: fixed 1366x850'
Write-Output 'Physical joins: 0'
Write-Output 'Extracts: 1 enabled Hyper extract (six relationship tables)'
Write-Output 'Hyper path: tesla_operations_efficiency.hyper'
Write-Output 'Data directory: ../data'
Write-Output 'XML well-formed: yes'
