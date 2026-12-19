@echo off
setlocal EnableDelayedExpansion
title Story Codex — Inicializador Local
chcp 65001 >nul
cd /d "%~dp0"

echo ==============================================================
echo        Story Codex + NOMEN — Inicializacao do Sistema
echo ==============================================================
echo.

REM Caso 1: Pasta completa do projeto com servidor local (package.json + server.ts)
if exist "package.json" if exist "server.ts" (
    where node >nul 2>&1
    if errorlevel 1 (
        echo [ERRO] Node.js nao foi encontrado neste computador.
        echo Para iniciar o servidor local com suporte a IA Gemini, instale o Node.js LTS ^(https://nodejs.org^).
        if exist "story-codex.html" (
            echo.
            echo Pressione qualquer tecla para abrir a versao offline ^(story-codex.html - sem IA Gemini^)...
            pause >nul
            start "" "story-codex.html"
            exit /b 0
        )
        echo.
        pause
        exit /b 1
    )

    where npm >nul 2>&1
    if errorlevel 1 (
        echo [ERRO] O gerenciador npm nao foi encontrado no PATH do sistema.
        pause
        exit /b 1
    )

    if not exist "node_modules\" (
        echo [1/3] Dependencias nao encontradas. Executando "npm install"...
        call npm install
        if errorlevel 1 (
            echo.
            echo [ERRO] Falha ao instalar as dependencias com "npm install".
            echo Verifique sua conexao com a internet e tente novamente.
            pause
            exit /b 1
        )
        echo.
    )

    if not exist ".env" (
        echo [AVISO] Arquivo ".env" nao encontrado na raiz do projeto.
        echo         O servidor sera iniciado normalmente, mas o botao "Gerar com IA"
        echo         exigira configurar GEMINI_API_KEY no arquivo ".env".
        echo         ^(Consulte ".env.example" para referencia^).
        echo.
    )

    set "APP_PORT=3000"
    if exist ".env" (
        for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
            set "KEY=%%~A"
            if /i "!KEY!"=="PORT" (
                set "RAW_PORT=%%~B"
                set "RAW_PORT=!RAW_PORT:"=!"
                set "RAW_PORT=!RAW_PORT:'=!"
                set "RAW_PORT=!RAW_PORT: =!"
                if not "!RAW_PORT!"=="" set "APP_PORT=!RAW_PORT!"
            )
        )
    )

    set "TARGET_URL=http://localhost:!APP_PORT!"
    set "STATUS_URL=http://localhost:!APP_PORT!/api/status"

    REM Verifica se o servidor ja esta respondendo na porta configurada
    powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri '!STATUS_URL!' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
    if not errorlevel 1 (
        echo [OK] Servidor local ja esta ativo em !TARGET_URL!
        echo Abrindo navegador...
        start "" "!TARGET_URL!"
        exit /b 0
    )

    echo [2/3] Iniciando servidor local Express + Vite na porta !APP_PORT!...
    start "Story Codex — Servidor Local" cmd /k "cd /d "%~dp0" && npm run dev"

    echo [3/3] Aguardando o servidor ficar pronto em !TARGET_URL! ...
    set /a TRIES=0
    :WAIT_LOOP
    set /a TRIES+=1
    powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri '!STATUS_URL!' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
    if not errorlevel 1 (
        echo.
        echo [OK] Servidor pronto! Abrindo !TARGET_URL! no navegador padrao...
        start "" "!TARGET_URL!"
        exit /b 0
    )

    if !TRIES! GEQ 30 (
        echo.
        echo [ERRO] O servidor nao respondeu em !STATUS_URL! apos 30 segundos.
        echo Verifique a janela "Story Codex — Servidor Local" para identificar possiveis erros
        echo ^(como porta !APP_PORT! ocupada ou erro de ambiente^).
        echo.
        pause
        exit /b 1
    )

    timeout /t 1 /nobreak >nul
    goto WAIT_LOOP
)

REM Caso 2: Pacote ZIP standalone (somente HTML offline, sem servidor Node)
if exist "story-codex.html" (
    echo [MODO OFFLINE] Pasta standalone detectada ^(sem servidor Node.js^).
    echo - Fichas, grafos, linha do tempo e Motor Procedural NOMEN: 100%% ativos.
    echo - Nota: O botao "Gerar com IA ^(Gemini^)" requer executar o projeto completo com servidor local.
    echo.
    echo Abrindo "story-codex.html" no navegador padrao...
    start "" "story-codex.html"
    exit /b 0
)

echo [ERRO] Nenhum arquivo de inicializacao ^("server.ts" ou "story-codex.html"^) foi encontrado nesta pasta.
echo Certifique-se de extrair todos os arquivos antes de executar "iniciar.bat".
echo.
pause
exit /b 1
