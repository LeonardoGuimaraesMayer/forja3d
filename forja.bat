@echo off
rem Forja3D: arraste um modelo (ou imagem) em cima deste .bat. Gera quads com 60000 faces.
chcp 65001 >nul
if "%~1"=="" (
    echo Arraste um arquivo de modelo ou imagem em cima deste .bat.
    pause
    exit /b 1
)
python "%~dp0backend\forja.py" "%~1" --faces 60000
if errorlevel 1 echo Falhou. Veja a mensagem acima.
pause
