#!/usr/bin/env python3
"""
Script de migración simplificado: Convierte notas de SQLite a archivos Markdown.
Lee directamente de la base de datos sin depender de app.py
"""

import os
import sys
import sqlite3
import json
import yaml
from datetime import datetime
from pathlib import Path

# Directorio de trabajo
BASE_DIR = Path(__file__).parent
NOTAS_DIR = BASE_DIR / 'notas'
NOTAS_DIR.mkdir(exist_ok=True)

print("=" * 60)
print("Migración de Notas: SQLite → Archivos Markdown")
print("=" * 60)

# Encontrar archivo de base de datos
proyectos_dir = BASE_DIR / 'proyectos'
db_path = None

if proyectos_dir.exists():
    # Buscar el proyecto más reciente
    proyectos = [p for p in proyectos_dir.iterdir() if p.is_dir()]
    if proyectos:
        # Buscar database.db en el primer proyecto
        for proyecto in proyectos:
            db_candidate = proyecto / 'database.db'
            if db_candidate.exists():
                db_path = db_candidate
                break

# Si no se encuentra en proyectos, buscar en directorio raíz
if not db_path:
    db_candidates = [
        BASE_DIR / 'database.db',
        BASE_DIR / 'll_writer.db'
    ]
    for candidate in db_candidates:
        if candidate.exists():
            db_path = candidate
            break

if not db_path or not db_path.exists():
    print(f"❌ No se encontró base de datos en: {BASE_DIR}")
    print("   Buscando database.db o ll_writer.db")
    sys.exit(1)

print(f"\nBase de datos: {db_path}")
print(f"Directorio destino: {NOTAS_DIR}")

# Conectar a la base de datos
conn = sqlite3.connect(str(db_path))
conn.row_factory = sqlite3.Row
cursor = conn.cursor()

# Verificar que existe la tabla notas
cursor.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='notas'")
if not cursor.fetchone():
    print("❌ No existe la tabla 'notas' en la base de datos")
    conn.close()
    sys.exit(1)

# Obtener todas las notas con sus etiquetas y capítulos
print("\nLeyendo notas...")

cursor.execute("""
    SELECT id, titulo, contenido, tipo, vinculo_capitulo, fecha_creacion, fecha_modificacion
    FROM notas
""")

notas_raw = cursor.fetchall()
print(f"Total de notas encontradas: {len(notas_raw)}")

def slugify(texto):
    import re
    if not texto:
        return 'sin_titulo'
    texto = re.sub(r'[^\w\s-]', '', texto).strip()
    texto = re.sub(r'[-\s]+', '_', texto)
    return texto or 'sin_titulo'

def obtener_capitulos(vinculo_capitulo):
    """Parsea el campo vinculo_capitulo para extraer IDs de capítulos."""
    if not vinculo_capitulo:
        return []
    
    # Si es formato JSON, parsearlo
    try:
        data = json.loads(vinculo_capitulo)
        if isinstance(data, list):
            return data
        if isinstance(data, dict) and 'capitulos' in data:
            return data['capitulos']
        if isinstance(data, int):
            return [data]
    except json.JSONDecodeError:
        pass
    
    # Si es un número simple
    try:
        return [int(vinculo_capitulo)]
    except ValueError:
        pass
    
    return []

exitosos = 0
errores = 0

for nota in notas_raw:
    try:
        nota_id = nota['id']
        titulo = nota['titulo'] or 'Sin título'
        contenido = nota['contenido'] or ''
        
        # Obtener capítulos del campo vinculo_capitulo
        capitulos = obtener_capitulos(nota['vinculo_capitulo'])
        
        # Construir frontmatter
        frontmatter = {
            'llwriter_meta': {
                'id': nota_id,
                'titulo': titulo,
                'created': nota['fecha_creacion'] or datetime.now().isoformat(),
                'modified': nota['fecha_modificacion'] or datetime.now().isoformat(),
                'capitulos': capitulos,
                'tipo': nota['tipo'] or 'general'
            }
        }
        
        # Generar YAML
        yaml_content = yaml.dump(frontmatter, allow_unicode=True, sort_keys=False, default_flow_style=False)
        
        # Construir Markdown
        titulo_md = f"# {titulo}\n\n" if titulo else ""
        markdown = f"""---
{yaml_content}---

{titulo_md}{contenido}
"""
        
        # Guardar archivo
        nombre_archivo = f"{slugify(titulo)}_{nota_id}.md"
        ruta_archivo = NOTAS_DIR / nombre_archivo
        
        # Si ya existe, no sobrescribir
        if ruta_archivo.exists():
            print(f"  ⚠️  Ya existe: {nombre_archivo} (saltando)")
            continue
        
        with open(ruta_archivo, 'w', encoding='utf-8') as f:
            f.write(markdown)
        
        print(f"  ✅ {nombre_archivo} (Caps: {len(capitulos)})")
        exitosos += 1
        
    except Exception as e:
        print(f"  ❌ Error nota: {e}")
        errores += 1

conn.close()

print(f"\n{'=' * 60}")
print(f"Migración completada:")
print(f"  Exitosos: {exitosos}")
print(f"  Errores: {errores}")
print(f"  Total procesados: {exitosos + errores}")
print(f"\nArchivos .md guardados en: {NOTAS_DIR}")
print(f"Las notas originales en la base de datos se mantienen intactas.")
print("=" * 60)
