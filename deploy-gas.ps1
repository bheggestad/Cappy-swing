# Laster opp Code.gs til Google Apps Script og oppdaterer den FASTE nettapp-lenken til en ny versjon.
# Krever clasp (npm i -g @google/clasp) og at du er logget inn (clasp login).
# Kjør:  powershell -ExecutionPolicy Bypass -File deploy-gas.ps1 "hva som er nytt"
param([string]$desc = 'Oppdatering')
$ErrorActionPreference = 'Stop'
$DEPLOYMENT = 'AKfycbyc5ZjHK2B1jq9H6-g3mL8kwGkePC0HGeSG7EWsPHhudZdjejOUdSZNGhtiyAlSbqSLsg'   # lenken spillet bruker
$clasp = (Get-Command clasp -ErrorAction SilentlyContinue).Source
if (-not $clasp) { $clasp = Get-ChildItem "$env:LOCALAPPDATA\Programs\node-*\clasp.cmd" | Select-Object -Last 1 -ExpandProperty FullName }
$env:Path = (Split-Path $clasp) + ';' + $env:Path
Push-Location $PSScriptRoot
try {
  & $clasp push -f
  if ($LASTEXITCODE) { throw 'clasp push feilet' }
  $out = & $clasp create-version $desc
  $ver = [regex]::Match(($out -join ' '), '\d+').Value
  if (-not $ver) { throw "Fant ikke versjonsnummer: $out" }
  & $clasp update-deployment $DEPLOYMENT -V $ver -d $desc
  if ($LASTEXITCODE) { throw 'clasp update-deployment feilet' }
  Write-Output "Ferdig: lenken kjører nå versjon $ver"
} finally { Pop-Location }
