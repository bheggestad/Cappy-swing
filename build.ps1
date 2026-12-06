# Bygger spillet fra src/ :
#   index.html                 – hele spillet i én fil (GitHub Pages / dobbeltklikk)
#   apps-script/Spill.html     – spillet for Google Apps Script (henter three1-4 med include)
#   apps-script/three1-4.html  – 3D-motoren delt i fire biter (Apps Script liker ikke enorme filer)
# Kjør:  powershell -ExecutionPolicy Bypass -File build.ps1
$root = $PSScriptRoot
$utf8 = New-Object Text.UTF8Encoding $false
$game = [IO.File]::ReadAllText("$root\src\game.html").Replace("`r`n", "`n")
# build stamp, so the page can see that a newer version is out and reload itself
$game = $game.Replace("const BUILD = '__BUILD__';", "const BUILD = '$((Get-Date).ToUniversalTime().ToString('yyyyMMddHHmmss'))';")
$three = [IO.File]::ReadAllText("$root\src\three.js")

[IO.File]::WriteAllText("$root\index.html", $game.Replace('<!--THREE-->', "<script>$three</script>"), $utf8)

New-Item -ItemType Directory -Force "$root\apps-script" | Out-Null
$n = 4; $size = [Math]::Ceiling($three.Length / $n); $inc = ''
for ($i = 0; $i -lt $n; $i++) {
  $part = $three.Substring($i * $size, [Math]::Min($size, $three.Length - $i * $size))
  [IO.File]::WriteAllText("$root\apps-script\three$($i + 1).html", $part, $utf8)
  $inc += "<?!= include('three$($i + 1)') ?>"
}
[IO.File]::WriteAllText("$root\apps-script\Spill.html", $game.Replace('<!--THREE-->', "<script>$inc</script>"), $utf8)
Write-Output "Bygget: index.html ($([int]((Get-Item "$root\index.html").Length / 1kb)) kB) + apps-script/"
