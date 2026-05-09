#!/usr/bin/env python3
"""
Script de migración: Convierte notas de SQLite a archivos Markdown.

Uso:
    source venv/bin/activate
    python migrate_notas_a_archivos.py

Esto migrará todas las notas de la base de datos a archivos .md en la carpeta notas/.
Las notas originales en la base de datos NO se eliminan (modo de solo lectura para backup).
"""

import os
import sys
import yaml
from datetime import datetime
from pathlib import Path

# Asegurar que el directorio raíz está en el path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

def slugify(texto):
    """Convierte texto a nombre de archivo seguro."""
    import re
    texto = re.sub(r'[^\w\s-]', '', texto).strip()
    texto = re.sub(r'[-\s]+', '_', texto)
    return texto or 'nota_sin_titulo'

def generar_nombre_archivo(titulo, nota_id):
    """Genera nombre único de archivo."""
    slug = slugify(titulo)
    return f"{slug}_{nota_id}.md"

def migrar_notas():
    """Migra todas las notas de la base de datos a archivos Markdown."""
    
    print("=" * 60)
    print("Migración de Notas: SQLite → Archivos Markdown")
    print("=" * 60)
    
    # Importar desde el directorio raíz (app.py es un módulo standalone)
    import importlib.util
    spec = importlib.util.spec_from_file_location("app_module", "app.py")
    app_module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(app_module)
    
    app = app_module.app
    P = app_module.P
    
    from models import db, Nota, NotaEtiqueta, NotaCapitulo
    
    # Crear directorio de notas si no existe
    notas_dir = Path(P().get('notas', os.path.join(P()['root'], 'notas')))
    notas_dir.mkdir(exist_ok=True)
    
    print(f"\nDirectorio destino: {notas_dir}")
    print("\nLeyendo notas de la base de datos...")
    
    with app.app_context():
        notas = Nota.query.all()
        print(f"Total de notas encontradas: {len(notas)}")
        
        if not notas:
            print("No hay notas para migrar.")
            return
        
        print("\nMigrando notas...")
        exitosos = 0
        errores = 0
        
        for nota in notas:
            try:
                # Obtener etiquetas
                etiquetas = [ne.etiqueta.nombre for ne in nota.etiquetas]
                
                # Obtener capítulos vinculados
                capitulos_ids = [nc.capitulo_id for nc in nota.capitulos]
                
                # Construir frontmatter
                frontmatter = {
                    'llwriter_meta': {
                        'id': nota.id,
                        'titulo': nota.titulo,
                        'created': nota.creada_en.isoformat() if nota.creada_en else datetime.now().isoformat(),
                        'updated': nota.actualizada_en.isoformat() if nota.actualizada_en else datetime.now().isoformat(),
                        'tags': etiquetas,
                        'capitulos': capitulos_ids,
                        'usuario_id': nota.usuario_id
                    }
                }
                
                # Generar YAML
                yaml_content = yaml.dump(frontmatter, allow_unicode=True, sort_keys=False, default_flow_style=False)
                
                # Construir contenido Markdown
                titulo_md = f"# {nota.titulo}\n\n" if nota.titulo else ""
                contenido = nota.contenido or ""
                
                markdown = f"""---
{yaml_content}---

{titulo_md}{contenido}
"""
                
                # Guardar archivo
                nombre_archivo = generar_nombre_archivo(nota.titulo or 'Sin titulo', nota.id)
                ruta_archivo = notas_dir / nombre_archivo
                
                # Si ya existe, no sobrescribir (evitar duplicados)
                if ruta_archivo.exists():
                    print(f"  ⚠️  Ya existe: {nombre_archivo} (saltando)")
                    continue
                
                with open(ruta_archivo, 'w', encoding='utf-8') as f:
                    f.write(markdown)
                
                print(f"  ✅ {nombre_archivo} (ID: {nota.id}, Etiquetas: {len(etiquetas)}, Capítulos: {len(capitulos_ids)})")
                exitosos += 1
                
            except Exception as e:
                print(f"  ❌ Error migrando nota {nota.id}: {e}")
                errores += 1
        
        print(f"\n{'=' * 60}")
        print(f"Migración completada:")
        print(f"  Exitosos: {exitosos}")
        print(f"  Errores: {errores}")
        print(f"  Total: {exitosos + errores}")
        print(f"\nLas notas originales en la base de datos se mantienen intactas.")
        print(f"Los archivos .md están en: {notas_dir}")
        print("=" * 60)

if __name__ == '__main__':
    try:
        migrar_notas()
    except Exception as e:
        print(f"\n❌ Error fatal: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)
