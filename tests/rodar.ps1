# Roda tests/teste.html no Chrome headless (sobe um servidor HTTP local com python) e confere RESULTADO: PASS.
# Uso: powershell -ExecutionPolicy Bypass -File tests\rodar.ps1
$ErrorActionPreference = "Stop"
$raiz = Split-Path -Parent $PSScriptRoot
$porta = 8790  # 8765 e bloqueada por permissao neste PC (WinError 10013)

$chrome = @(
  "C:\Program Files\Google\Chrome\Application\chrome.exe",
  "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
  "C:\Program Files\Microsoft\Edge\Application\msedge.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $chrome) { Write-Host "FAIL: Chrome/Edge nao encontrado"; exit 1 }

$srv = Start-Process python -ArgumentList "-m", "http.server", $porta, "--bind", "127.0.0.1" -WorkingDirectory $raiz -PassThru -WindowStyle Hidden
$perfil = Join-Path $env:TEMP ("forja3d_teste_" + [guid]::NewGuid().ToString("N"))
$salvo = Join-Path $env:TEMP ("forja3d_dom_" + [guid]::NewGuid().ToString("N") + ".html")
try {
  # espera o servidor responder (ate 15 s) antes de abrir o Chrome
  $url = "http://127.0.0.1:$porta/tests/teste.html"
  $pronto = $false
  for ($i = 0; $i -lt 30 -and -not $pronto; $i++) {
    try { $null = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2; $pronto = $true } catch { Start-Sleep -Milliseconds 500 }
  }
  if (-not $pronto) { Write-Host "FAIL: servidor HTTP local nao respondeu na porta $porta"; exit 1 }
  # DOM vai para arquivo (stdout do Chrome); espera no maximo 2 min
  $chromeArgs = "--headless=new --disable-gpu --no-sandbox --user-data-dir=`"$perfil`" --virtual-time-budget=20000 --dump-dom `"$url`""
  $p = Start-Process -FilePath $chrome -ArgumentList $chromeArgs -RedirectStandardOutput $salvo -RedirectStandardError (Join-Path $env:TEMP "forja3d_chrome_err.txt") -PassThru -WindowStyle Hidden
  if (-not $p.WaitForExit(120000)) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; Write-Host "FAIL: Chrome passou de 2 min" }
  $html = if (Test-Path $salvo) { Get-Content $salvo -Raw -Encoding UTF8 } else { $null }
  if (-not $html) { $html = "" }
} finally {
  Stop-Process -Id $srv.Id -Force -ErrorAction SilentlyContinue
  Remove-Item -Recurse -Force $perfil -ErrorAction SilentlyContinue
  Remove-Item -Force $salvo -ErrorAction SilentlyContinue
}

# so le o bloco <pre id="resultado"> (o codigo-fonte da pagina tambem contem essas palavras)
$pre = [regex]::Match($html, '<pre id="resultado">([\s\S]*?)</pre>')
if (-not $pre.Success) { Write-Host "FAIL: pagina de teste nao executou (sem bloco de resultado)"; Write-Host "RESULTADO: FAIL"; exit 1 }
$bloco = [System.Net.WebUtility]::HtmlDecode($pre.Groups[1].Value)
$bloco -split "`r?`n" | Where-Object { $_ -match "^\[(ok|FALHOU)\]|^Falha ao carregar|^RESULTADO:" } | ForEach-Object { Write-Host $_ }
if ($bloco -match "(?m)^RESULTADO: PASS$") { exit 0 }
Write-Host "RESULTADO: FAIL"
exit 1
