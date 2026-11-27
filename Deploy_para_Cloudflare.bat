@echo off
title GuiaData - Publicar na Nuvem
chcp 65001 >nul
cd /d "%~dp0"

echo ========================================================
echo   GuiaData - Publicacao Oficial na Nuvem
echo ========================================================
echo.

call npx wrangler deploy
if %errorlevel% equ 0 (
    echo.
    echo ========================================================
    echo   SUCESSO! GuiaData atualizado em producao na nuvem!
    echo ========================================================
) else (
    echo.
    echo [AVISO] Nao autenticado ou falha no envio. Execute:
    echo   npx wrangler login
)

echo.
pause
