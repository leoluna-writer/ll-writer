#!/bin/bash
# LL Writer - Script de Configuración
# Este script descarga TinyMCE y configura el proyecto

echo "=========================================="
echo "  LL Writer - Configuración Inicial"
echo "=========================================="

# Verificar Python
if ! command -v python3 &> /dev/null; then
    echo "Error: Python 3 no está instalado"
    exit 1
fi

# Crear entorno virtual si no existe
if [ ! -d "venv" ]; then
    echo "Creando entorno virtual..."
    python3 -m venv venv
fi

# Activar entorno virtual
echo "Activando entorno virtual..."
source venv/bin/activate

# Instalar dependencias
echo "Instalando dependencias de Python..."
pip install -r requirements.txt

# Descargar TinyMCE
echo "Descargando TinyMCE..."
mkdir -p app/static/js/tinymce

# Usar wget o curl para descargar TinyMCE
TINYMCE_URL="https://github.com/tinymce/tinymce/releases/download/6.8.4/tinymce_6.8.4.zip"
TEMP_ZIP="/tmp/tinymce.zip"

if command -v wget &> /dev/null; then
    wget -O "$TEMP_ZIP" "$TINYMCE_URL"
elif command -v curl &> /dev/null; then
    curl -L -o "$TEMP_ZIP" "$TINYMCE_URL"
else
    echo "Error: Necesitas wget o curl para descargar TinyMCE"
    echo "Descarga manualmente desde: $TINYMCE_URL"
    echo "Y extrae el contenido en: app/static/js/tinymce/"
    exit 1
fi

# Extraer TinyMCE
echo "Extrayendo TinyMCE..."
unzip -q "$TEMP_ZIP" -d /tmp/
cp -r /tmp/tinymce/js/tinymce/* app/static/js/tinymce/
rm -rf /tmp/tinymce "$TEMP_ZIP"

echo ""
echo "=========================================="
echo "  ¡Configuración completada!"
echo "=========================================="
echo ""
echo "Para iniciar LL Writer:"
echo "  1. Activa el entorno virtual: source venv/bin/activate"
echo "  2. Ejecuta: python app.py"
echo "  3. Abre http://localhost:5000 en tu navegador"
echo ""
echo "Tus datos se guardarán en la carpeta 'data/'"
echo "Para sincronizar con la nube, mueve o vincula la carpeta 'data/'"
echo "a tu servicio de sincronización (Dropbox, Drive, etc.)"
echo ""
