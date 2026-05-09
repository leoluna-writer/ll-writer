@echo off
REM LL Writer - Script de Configuración para Windows
REM Este script descarga TinyMCE y configura el proyecto

echo ==========================================
echo   LL Writer - Configuracion Inicial
echo ==========================================

REM Verificar Python
python --version >nul 2>&1
if errorlevel 1 (
    echo Error: Python no esta instalado
    pause
    exit /b 1
)

REM Crear entorno virtual si no existe
if not exist "venv" (
    echo Creando entorno virtual...
    python -m venv venv
)

REM Activar entorno virtual
echo Activando entorno virtual...
call venv\Scripts\activate.bat

REM Instalar dependencias
echo Instalando dependencias de Python...
pip install -r requirements.txt

REM Descargar TinyMCE
echo Descargando TinyMCE...
mkdir app\static\js\tinymce 2>nul

powershell -Command "Invoke-WebRequest -Uri 'https://github.com/tinymce/tinymce/releases/download/6.8.4/tinymce_6.8.4.zip' -OutFile 'C:\temp\tinymce.zip'"

REM Extraer TinyMCE
echo Extrayendo TinyMCE...
powershell -Command "Expand-Archive -Path 'C:\temp\tinymce.zip' -DestinationPath 'C:\temp\' -Force"
xcopy /E /I /Y "C:\temp\tinymce\js\tinymce\*" "app\static\js\tinymce\"
del /Q "C:\temp\tinymce.zip"
rmdir /S /Q "C:\temp\tinymce"

echo.
echo ==========================================
echo   Configuracion completada!
echo ==========================================
echo.
echo Para iniciar LL Writer:
echo   1. Activa el entorno virtual: venv\Scripts\activate.bat
echo   2. Ejecuta: python app.py
echo   3. Abre http://localhost:5000 en tu navegador
echo.
echo Tus datos se guardaran en la carpeta 'data\'
echo Para sincronizar con la nube, mueve o vincula la carpeta 'data\'
echo a tu servicio de sincronizacion (Dropbox, Drive, etc.)
echo.
pause
