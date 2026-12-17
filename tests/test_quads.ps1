# Teste de fumaca do blender/quads.py: esfera UV pequena -> confere os arquivos de saida.
# So roda se nenhum blender.exe estiver aberto (PC fraco; nunca dois Blender ao mesmo tempo).
# Uso: powershell -ExecutionPolicy Bypass -File tests\test_quads.ps1
# Codigos de saida: 0 = PASS, 1 = FAIL, 2 = PULADO (blender ja rodando).
$ErrorActionPreference = "Stop"
$raiz = Split-Path -Parent $PSScriptRoot
$script = Join-Path $raiz "blender\quads.py"

$blender = "C:\Users\leona\Jogos\ferramentas\blender-4.5.16-windows-x64\blender.exe"
if (-not (Test-Path $blender)) { $blender = "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" }
if (-not (Test-Path $blender)) { Write-Host "FAIL: blender.exe nao encontrado"; exit 1 }

if (Get-Process blender -ErrorAction SilentlyContinue) {
  Write-Host "PULADO: blender.exe ja esta rodando. Espere ele terminar e rode de novo."
  exit 2
}

$tmp = Join-Path $env:TEMP ("forja3d_quads_" + [guid]::NewGuid().ToString("N"))
$entrada = Join-Path $tmp "esfera.obj"
$saida = Join-Path $tmp "saida"
New-Item -ItemType Directory -Path $tmp | Out-Null

# Esfera UV: 8 aneis x 12 segmentos, polos em fan. Faces quad no meio, triangulo nos polos.
$inv = [Globalization.CultureInfo]::InvariantCulture
function Fmt([double]$x) { $x.ToString("F6", $inv) }
# (PowerShell nao diferencia maiusculas: constantes com nome proprio, nunca $R/$S junto de $r/$s)
$ANEIS = 8; $SEGS = 12
$linhas = New-Object System.Collections.Generic.List[string]
$linhas.Add("v 0.000000 1.000000 0.000000")
for ($a = 1; $a -lt $ANEIS; $a++) {
  $phi = [math]::PI * $a / $ANEIS
  for ($g = 0; $g -lt $SEGS; $g++) {
    $th = 2 * [math]::PI * $g / $SEGS
    $linhas.Add("v " + (Fmt ([math]::Sin($phi) * [math]::Cos($th))) + " " + (Fmt ([math]::Cos($phi))) + " " + (Fmt ([math]::Sin($phi) * [math]::Sin($th))))
  }
}
$linhas.Add("v 0.000000 -1.000000 0.000000")
$base = 2 + ($ANEIS - 1) * $SEGS
function Idx($a, $g) { 2 + ($a - 1) * $SEGS + ($g % $SEGS) }
for ($g = 0; $g -lt $SEGS; $g++) { $linhas.Add("f 1 $(Idx 1 $g) $(Idx 1 ($g + 1))") }
for ($a = 1; $a -lt $ANEIS - 1; $a++) {
  for ($g = 0; $g -lt $SEGS; $g++) { $linhas.Add("f $(Idx $a $g) $(Idx $a ($g + 1)) $(Idx ($a + 1) ($g + 1)) $(Idx ($a + 1) $g)") }
}
for ($g = 0; $g -lt $SEGS; $g++) { $linhas.Add("f $base $(Idx ($ANEIS - 1) ($g + 1)) $(Idx ($ANEIS - 1) $g)") }
[IO.File]::WriteAllLines($entrada, $linhas, (New-Object Text.UTF8Encoding($false)))

$log = Join-Path $tmp "log.txt"
$t0 = Get-Date
cmd /c "`"$blender`" -b -P `"$script`" -- `"$entrada`" `"$saida`" 3000 256 > `"$log`" 2>&1"
$tempo = [int]((Get-Date) - $t0).TotalSeconds

$falhas = @()
$texto = if (Test-Path $log) { Get-Content $log -Raw } else { "" }
if ($texto -notmatch "PRONTO") { $falhas += "log sem linha PRONTO" }
$nome = "esfera"
$obj = Join-Path $saida "${nome}_quads.obj"
$fbx = Join-Path $saida "${nome}_quads.fbx"
$glb = Join-Path $saida "${nome}_jogo.glb"
$stl = Join-Path $saida "${nome}_impressao.stl"
foreach ($f in @($obj, $fbx, $glb, $stl)) {
  if (-not (Test-Path $f) -or (Get-Item $f).Length -eq 0) { $falhas += "faltou ou vazio: $(Split-Path -Leaf $f)" }
}
if (Test-Path $obj) {
  $faces = @(Get-Content $obj | Where-Object { $_ -like "f *" })
  $quads = @($faces | Where-Object { ($_ -split "\s+").Count -eq 5 }).Count
  if ($faces.Count -eq 0) { $falhas += "OBJ sem faces" }
  elseif ($quads -eq 0) { $falhas += "OBJ sem nenhum quad (0 de $($faces.Count))" }
  else { Write-Host "OBJ: $($faces.Count) faces, $quads quads" }
}
if (Test-Path $glb) {
  $magic = [Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes($glb), 0, 4)
  if ($magic -ne "glTF") { $falhas += "GLB com cabecalho invalido" }
}

Write-Host "Blender terminou em ${tempo}s"
Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
if ($falhas.Count -eq 0) { Write-Host "RESULTADO: PASS"; exit 0 }
foreach ($f in $falhas) { Write-Host "FALHOU: $f" }
if ($texto) { Write-Host "--- fim do log ---"; $texto -split "`n" | Select-Object -Last 15 | ForEach-Object { Write-Host $_ } }
Write-Host "RESULTADO: FAIL"
exit 1
