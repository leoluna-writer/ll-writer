# LL Writer - Editor Literario

**LL Writer** es un editor de texto profesional diseñado específicamente para escritores de novelas y libros. Ofrece una experiencia de escritura limpia, sobria y sin distracciones, con todas las herramientas necesarias para organizar tu trabajo.

## Características Principales

- **Editor WYSIWYG**: Escribe directamente con formato visual, sin necesidad de aprender Markdown
- **Gestión de Capítulos**: Organiza tu novela en capítulos con carpetas personalizadas
- **Sistema de Notas**: Notas vinculadas a capítulos, porciones de texto específicas, o notas generales
- **Control de Versiones**: Guardado automático con historial de versiones para cada capítulo
- **Estilos Personalizados**: Crea y guarda estilos para títulos, párrafos, diálogos y más
- **Panel de Sugerencias**: Recibe y gestiona sugerencias de cambios en un panel lateral
- **Temas Personalizables**: Modo claro, oscuro, y crea tus propios presets de colores
- **Exportación Múltiple**: Exporta tu libro a EPUB, PDF, ODT y texto plano
- **Metadatos del Libro**: Configura autor, título, sinopsis y más para tus exportaciones
- **Todo Local**: Todos tus datos permanecen en tu computadora

## Instalación

### Requisitos Previos

- Python 3.9 o superior
- pip (gestor de paquetes de Python)

### Pasos de Instalación

1. **Clona o copia el proyecto** a tu carpeta deseada:
   ```bash
   git clone https://github.com/leoluna-writer/ll-writer.git
   cd ll-writer
   ```

2. **Crea un entorno virtual** (recomendado):
   ```bash
   python3 -m venv venv
   source venv/bin/activate  # En Windows: venv\Scripts\activate
   ```

3. **Instala las dependencias**:
   ```bash
   pip install -r requirements.txt
   ```

4. **Ejecuta la aplicación**:
   ```bash
   python app.py
   ```

5. **Abre tu navegador** en:
   ```
   http://localhost:5000
   ```

## Estructura de Datos

```
LL Writer/
├── app/
│   ├── core/              # Lógica de la aplicación
│   ├── static/            # Archivos CSS y JS
│   └── templates/         # Plantillas HTML
├── data/
│   ├── capitulos/         # Archivos de capítulos (.html)
│   ├── notas/
│   │   ├── capitulo/      # Notas vinculadas a capítulos
│   │   ├── texto/         # Notas vinculadas a texto específico
│   │   └── general/       # Notas generales del proyecto
│   ├── versiones/          # Historial de versiones
│   ├── estilos/           # Estilos personalizados guardados
│   └── sugerencias/       # Sugerencias de cambios
├── exports/               # Archivos exportados
└── app.py                 # Punto de entrada principal
```

## Sincronización con la Nube

Para sincronizar tu trabajo con servicios en la nube (Google Drive, Dropbox):

1. **Configura tu servicio de sincronización** para monitorear la carpeta `data/`
2. **O mueve la carpeta `data/`** a tu carpeta de Drive/Dropbox y crea un enlace simbólico:
   ```bash
   # En Linux/Mac
   ln -s /path/to/mi/noventa/data ./data
   ```

## Uso del Editor

### Atajos de Teclado

| Atajo | Acción |
|-------|--------|
| `Ctrl + S` | Guardar manualmente |
| `Ctrl + Z` | Deshacer |
| `Ctrl + Y` | Rehacer |
| `Ctrl + B` | Negrita |
| `Ctrl + I` | Cursiva |

### Crear Estilos Personalizados

1. Ve a **Configuración > Estilos**
2. Selecciona el tipo de elemento (título, párrafo, etc.)
3. Ajusta: fuente, tamaño, color, sangría, espaciado
4. Asigna un nombre y guarda

### Panel de Sugerencias

1. Selecciona texto en el editor
2. Haz clic derecho > "Añadir sugerencia"
3. Escribe tu comentario o corrección
4. Usa el panel lateral para aceptar/rechazar sugerencias

## Exportación

### Metadatos del Libro

Antes de exportar, configura los metadatos en **Configuración > Metadatos**:
- Título del libro
- Nombre del autor
- Sinopsis/Descripción
- Idioma
- Derechos de autor

### Formatos de Exportación

- **EPUB**: Para lectores de电子书 y dispositivos móviles
- **PDF**: Para impresión y distribución digital
- **ODT**: Para edición en procesadores de texto
- **TXT**: Texto plano sin formato

## Temas y Presets

### Temas Predefinidos

- **Claro**: Fondo claro, ideal para escritura diurna
- **Oscuro**: Fondo oscuro, reduce fatiga visual
- **Sepia**: Tono cálido, imita el color del papel antiguo

### Crear Presets Personalizados

1. Ve a **Configuración > Temas**
2. Ajusta los colores de la interfaz
3. Guarda como preset personalizado

## Solución de Problemas

### Error "Módulo no encontrado"
```bash
pip install -r requirements.txt
```

### La aplicación no inicia
Verifica que el puerto 5000 esté disponible:
```bash
python app.py --port 5001
```

### Problemas con la exportación PDF
Instala las dependencias del sistema para WeasyPrint:
```bash
# Ubuntu/Debian
sudo apt-get install libpango-1.0-0 libpangocairo-1.0-0 libgdk-pixbuf2.0-0 libffi-dev shared-mime-info

# macOS (con Homebrew)
brew install pango cairo gdk-pixbuf libffi
```

## Licencia

Este proyecto es de uso libre para escritores individuales.

---

**LL Writer** - Escribe tu historia, nosotros cuidamos el formato.
