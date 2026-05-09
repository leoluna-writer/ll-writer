#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Script de migración de archivos JSON a SQLite
Migra metadatos, configuración, capítulos, sugerencias, notas y backups
"""

import json
import os
import sqlite3
from datetime import datetime
from project_config import project_paths, ensure_project_layout

def migrate_metadata(conn, metadata_path):
    """Migra metadatos del libro"""
    if not os.path.exists(metadata_path):
        print("⚠️  No se encontró metadata.json, usando valores por defecto")
        return
    
    with open(metadata_path, 'r', encoding='utf-8') as f:
        data = json.load(f)
    
    cursor = conn.cursor()
    cursor.execute('''
        INSERT INTO metadatos (titulo, autor, sinopsis, idioma, derechos)
        VALUES (?, ?, ?, ?, ?)
    ''', (
        data.get('titulo', 'Mi Novela'),
        data.get('autor', ''),
        data.get('sinopsis', ''),
        data.get('idioma', 'es'),
        data.get('derechos', '')
    ))
    print("✅ Metadatos migrados")

def migrate_settings(conn, settings_path):
    """Migra configuración y presets de temas"""
    if not os.path.exists(settings_path):
        print("⚠️  No se encontró settings.json, usando valores por defecto")
        return
    
    with open(settings_path, 'r', encoding='utf-8') as f:
        data = json.load(f)
    
    cursor = conn.cursor()
    
    # Migrar configuración general
    cursor.execute('INSERT OR REPLACE INTO configuracion (clave, valor) VALUES (?, ?)',
                   ('tema', data.get('tema', 'claro')))
    cursor.execute('INSERT OR REPLACE INTO configuracion (clave, valor) VALUES (?, ?)',
                   ('autoSaveInterval', data.get('autoSaveInterval', 30)))
    cursor.execute('INSERT OR REPLACE INTO configuracion (clave, valor) VALUES (?, ?)',
                   ('maxVersions', data.get('maxVersions', 10)))
    
    # Migrar customTheme si existe
    if 'customTheme' in data and data['customTheme']:
        cursor.execute('INSERT OR REPLACE INTO configuracion (clave, valor) VALUES (?, ?)',
                       ('customTheme', json.dumps(data['customTheme'])))
    
    # Migrar presets de temas
    presets = data.get('presets', {})
    for nombre, colores in presets.items():
        cursor.execute('''
            INSERT OR REPLACE INTO tema_presets (nombre, colores)
            VALUES (?, ?)
        ''', (nombre, json.dumps(colores)))
    
    print("✅ Configuración y presets migrados")

def migrate_chapters(conn, chapters_path):
    """Migra capítulos del libro"""
    if not os.path.exists(chapters_path):
        print("⚠️  No se encontró directorio de capítulos")
        return
    
    cursor = conn.cursor()
    chapter_files = sorted([f for f in os.listdir(chapters_path) if f.endswith('.json')],
                          key=lambda x: int(x.split('-')[0]) if x.split('-')[0].isdigit() else 0)
    
    for filename in chapter_files:
        filepath = os.path.join(chapters_path, filename)
        with open(filepath, 'r', encoding='utf-8') as f:
            data = json.load(f)
        
        # Extraer orden del nombre de archivo
        try:
            orden = int(filename.split('-')[0])
        except:
            orden = 0
        
        cursor.execute('''
            INSERT INTO capitulos (orden, titulo, contenido, estado)
            VALUES (?, ?, ?, ?)
        ''', (orden, data.get('titulo', ''), data.get('contenido', ''), 
              data.get('estado', 'borrador')))
    
    print(f"✅ {len(chapter_files)} capítulos migrados")

def migrate_suggestions(conn, suggestions_path):
    """Migra sugerencias"""
    if not os.path.exists(suggestions_path):
        print("⚠️  No se encontró directorio de sugerencias")
        return
    
    cursor = conn.cursor()
    suggestion_files = [f for f in os.listdir(suggestions_path) if f.endswith('.json')]
    
    for filename in suggestion_files:
        filepath = os.path.join(suggestions_path, filename)
        with open(filepath, 'r', encoding='utf-8') as f:
            data = json.load(f)
        
        # Buscar capítulo_id basado en el nombre del archivo
        capitulo_id = None
        try:
            cap_num = int(filename.split('-')[0])
            cursor.execute('SELECT id FROM capitulos WHERE orden = ?', (cap_num,))
            row = cursor.fetchone()
            if row:
                capitulo_id = row[0]
        except:
            pass
        
        if capitulo_id:
            cursor.execute('''
                INSERT INTO sugerencias (capitulo_id, texto_original, sugerencia, estado)
                VALUES (?, ?, ?, ?)
            ''', (capitulo_id, data.get('texto_original', ''), 
                  data.get('sugerencia', ''), data.get('estado', 'pendiente')))
    
    print(f"✅ {len(suggestion_files)} sugerencias migradas")

def migrate_notes(conn, notes_paths):
    """Migra notas (capítulo, texto, general)"""
    cursor = conn.cursor()
    total_notes = 0
    
    for note_type, path in notes_paths.items():
        if not os.path.exists(path):
            continue
        
        note_files = [f for f in os.listdir(path) if f.endswith('.json')]
        
        for filename in note_files:
            filepath = os.path.join(path, filename)
            with open(filepath, 'r', encoding='utf-8') as f:
                data = json.load(f)
            
            capitulo_id = None
            if note_type in ['notas_capitulo', 'notas_texto']:
                try:
                    cap_num = int(filename.split('-')[0])
                    cursor.execute('SELECT id FROM capitulos WHERE orden = ?', (cap_num,))
                    row = cursor.fetchone()
                    if row:
                        capitulo_id = row[0]
                except:
                    pass
            
            cursor.execute('''
                INSERT INTO notas (capitulo_id, titulo, contenido)
                VALUES (?, ?, ?)
            ''', (capitulo_id, data.get('titulo', ''), data.get('contenido', '')))
            total_notes += 1
    
    print(f"✅ {total_notes} notas migradas")

def migrate_backups(conn, backups_path):
    """Migra backups de capítulos"""
    if not os.path.exists(backups_path):
        print("⚠️  No se encontró directorio de backups")
        return
    
    cursor = conn.cursor()
    total_backups = 0
    
    for filename in os.listdir(backups_path):
        if not filename.endswith('.json'):
            continue
        
        filepath = os.path.join(backups_path, filename)
        with open(filepath, 'r', encoding='utf-8') as f:
            data = json.load(f)
        
        # Buscar capítulo_id
        capitulo_id = None
        try:
            cap_num = int(filename.split('-')[0])
            cursor.execute('SELECT id FROM capitulos WHERE orden = ?', (cap_num,))
            row = cursor.fetchone()
            if row:
                capitulo_id = row[0]
        except:
            pass
        
        if capitulo_id and 'contenido' in data:
            version = data.get('version', 1)
            cursor.execute('''
                INSERT INTO backups (capitulo_id, contenido, version)
                VALUES (?, ?, ?)
            ''', (capitulo_id, data['contenido'], version))
            total_backups += 1
    
    print(f"✅ {total_backups} backups migrados")

def main():
    print("🚀 Iniciando migración a SQLite...")
    print("=" * 50)
    
    # Asegurar layout del proyecto
    ensure_project_layout(None)
    p = project_paths()
    
    # Inicializar base de datos
    from database import init_database
    init_database()
    
    # Conectar a la base de datos
    conn = sqlite3.connect(p['database'])
    
    try:
        # Migrar datos
        migrate_metadata(conn, p['metadata'])
        migrate_settings(conn, p['settings'])
        migrate_chapters(conn, p['capitulos'])
        migrate_suggestions(conn, p['sugerencias'])
        migrate_notes(conn, {
            'notas_capitulo': p['notas_capitulo'],
            'notas_texto': p['notas_texto'],
            'notas_general': p['notas_general']
        })
        migrate_backups(conn, p['backups'])
        
        conn.commit()
        print("=" * 50)
        print("✅ Migración completada exitosamente!")
        print(f"📁 Base de datos creada en: {p['database']}")
        print("\n⚠️  Los archivos JSON originales se conservan como respaldo.")
        print("   Puedes eliminarlos manualmente después de verificar que todo funciona.")
        
    except Exception as e:
        conn.rollback()
        print(f"❌ Error durante la migración: {e}")
        raise
    finally:
        conn.close()

if __name__ == '__main__':
    main()
