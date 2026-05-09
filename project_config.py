# -*- coding: utf-8 -*-
"""
Rutas del proyecto de novela. Todo (capítulos, notas, versiones, estilos, imagenes, backups,
libro-base.css, metadata) vive bajo un directorio de proyecto configurable.
El último proyecto abierto se guarda en .llwriter/estado.json junto a app.py.
"""

import json
import os
import shutil

# Directorio de la app (carpeta donde está app.py)
APP_ROOT = os.path.abspath(os.path.dirname(__file__))

# Reserva: carpeta "data" clásica = primer proyecto por defecto (compatibilidad)
DEFAULT_PROJECT_DIR = os.path.join(APP_ROOT, "data")
STATE_DIR = os.path.join(APP_ROOT, ".llwriter")
STATE_FILE = os.path.join(STATE_DIR, "estado.json")

# Estilo de libro de respaldo (estático) si el proyecto aún no tiene libro-base.css
FALLBACK_LIBRO_CSS = os.path.join(APP_ROOT, "app", "static", "css", "libro-base.css")


def _read_state():
    if not os.path.isfile(STATE_FILE):
        return {}
    with open(STATE_FILE, "r", encoding="utf-8") as f:
        return json.load(f)


def _write_state(data):
    os.makedirs(STATE_DIR, exist_ok=True)
    with open(STATE_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def get_project_root():
    """
    Ruta absoluta del proyecto activo. Por defecto: .../data (comportamiento anterior).
    """
    st = _read_state()
    raw = (st.get("proyecto") or "").strip()
    if not raw:
        return os.path.abspath(DEFAULT_PROJECT_DIR)
    path = os.path.abspath(os.path.normpath(raw))
    if os.path.isdir(path):
        return path
    return os.path.abspath(DEFAULT_PROJECT_DIR)


def set_project_root(path):
    """
    Fija el proyecto activo. Crea el directorio si no existe. path debe ser absoluta o
    relativa al cwd (se normaliza a absoluta).
    """
    path = os.path.abspath(os.path.normpath(path))
    os.makedirs(path, exist_ok=True)
    _write_state({"proyecto": path})
    ensure_project_layout(path)
    return path


def get_project_name():
    return os.path.basename(get_project_root().rstrip(os.sep)) or "proyecto"


def project_paths(root=None):
    """
    Diccionario de rutas absolutas para el proyecto dado.
    """
    root = os.path.abspath(root or get_project_root())
    return {
        "root": root,
        "capitulos": os.path.join(root, "capitulos"),
        "notas_capitulo": os.path.join(root, "notas", "capitulo"),
        "notas_texto": os.path.join(root, "notas", "texto"),
        "notas_general": os.path.join(root, "notas", "general"),
        "versiones": os.path.join(root, "versiones"),
        "estilos": os.path.join(root, "estilos"),
        "sugerencias": os.path.join(root, "sugerencias"),
        "imagenes": os.path.join(root, "imagenes"),
        "backups": os.path.join(root, "backups"),
        "metadata": os.path.join(root, "metadata.json"),
        "settings": os.path.join(root, "settings.json"),
        "libro_css": os.path.join(root, "libro-base.css"),
        "database": os.path.join(root, "database.sqlite"),
    }


def ensure_project_layout(root):
    """
    Crea subcarpetas y archivos mínimos del proyecto.
    """
    p = project_paths(root)
    for key in (
        "capitulos",
        "notas_capitulo",
        "notas_texto",
        "notas_general",
        "versiones",
        "estilos",
        "sugerencias",
        "imagenes",
        "backups",
    ):
        os.makedirs(p[key], exist_ok=True)

    if not os.path.exists(p["metadata"]):
        with open(p["metadata"], "w", encoding="utf-8") as f:
            json.dump(
                {
                    "titulo": "Mi Novela",
                    "autor": "",
                    "sinopsis": "",
                    "idioma": "es",
                    "derechos": "",
                },
                f,
                ensure_ascii=False,
                indent=2,
            )
    if not os.path.exists(p["settings"]):
        with open(p["settings"], "w", encoding="utf-8") as f:
            json.dump(
                {
                    "tema": "claro",
                    "customTheme": {},
                    "presets": {
                        "claro": {
                            "bg": "#ffffff",
                            "text": "#2c2c2c",
                            "accent": "#4a90a4",
                            "border": "#d8d8d0",
                            "sidebar": "#f5f5f0",
                        },
                        "oscuro": {
                            "bg": "#1e1e1e",
                            "text": "#d4d4d4",
                            "accent": "#569cd6",
                            "border": "#3c3c3c",
                            "sidebar": "#252526",
                        },
                        "natura": {
                            "bg": "#f5f8f5",
                            "text": "#3d4a3d",
                            "accent": "#6b8e6b",
                            "border": "#c8d8c8",
                            "sidebar": "#e8f0e8",
                        },
                    },
                    "autoSaveInterval": 30,
                    "maxVersions": 10,
                },
                f,
                ensure_ascii=False,
                indent=2,
            )
    if not os.path.exists(p["libro_css"]) and os.path.isfile(FALLBACK_LIBRO_CSS):
        shutil.copy2(FALLBACK_LIBRO_CSS, p["libro_css"])


def ensure_default_project_on_startup():
    """
    Asegura que el proyecto por defecto (data) exista con la estructura correcta
    (primera ejecución o migración suave).
    """
    ensure_project_layout(DEFAULT_PROJECT_DIR)
    if not os.path.isfile(STATE_FILE):
        _write_state({"proyecto": os.path.abspath(DEFAULT_PROJECT_DIR)})
