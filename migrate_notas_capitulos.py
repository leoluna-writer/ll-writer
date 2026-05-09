#!/usr/bin/env python3
"""
Migración para agregar soporte de múltiples capítulos por nota

Cambios:
1. Agregar columna 'protegida' a tabla 'etiquetas'
2. Crear tabla 'nota_capitulos' (many-to-many entre notas y capítulos)
3. Migrar datos existentes de nota.capitulo_id a tabla intermedia
"""

import sqlite3
import os
import sys

def migrate_database(db_path):
    """Ejecuta la migración en la base de datos especificada"""
    
    if not os.path.exists(db_path):
        print(f"Error: La base de datos no existe: {db_path}")
        return False
    
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()
    
    try:
        print(f"Iniciando migración de: {db_path}")
        
        # 1. Agregar columna 'protegida' a 'etiquetas' si no existe
        cursor.execute("PRAGMA table_info(etiquetas)")
        columns = [col[1] for col in cursor.fetchall()]
        
        if 'protegida' not in columns:
            print("  - Agregando columna 'protegida' a 'etiquetas'")
            cursor.execute("ALTER TABLE etiquetas ADD COLUMN protegida BOOLEAN DEFAULT 0")
            
            # Marcar etiquetas por defecto como protegidas
            etiquetas_default = ['Generales', 'Este capitulo', 'Personajes', 'Objetos', 
                               'Lugares', 'Religion', 'Magia', 'Razas', 'Otros']
            for nombre in etiquetas_default:
                cursor.execute("UPDATE etiquetas SET protegida = 1 WHERE nombre = ?", (nombre,))
            print("  - Etiquetas por defecto marcadas como protegidas")
        else:
            print("  - Columna 'protegida' ya existe en 'etiquetas'")
        
        # 2. Crear tabla 'nota_capitulos' si no existe
        cursor.execute("""
            SELECT name FROM sqlite_master 
            WHERE type='table' AND name='nota_capitulos'
        """)
        
        if not cursor.fetchone():
            print("  - Creando tabla 'nota_capitulos'")
            cursor.execute("""
                CREATE TABLE nota_capitulos (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    nota_id INTEGER NOT NULL,
                    capitulo_id INTEGER NOT NULL,
                    FOREIGN KEY (nota_id) REFERENCES notas(id) ON DELETE CASCADE,
                    FOREIGN KEY (capitulo_id) REFERENCES capitulos(id) ON DELETE CASCADE
                )
            """)
            
            # Crear índice para mejor rendimiento
            cursor.execute("""
                CREATE INDEX idx_nota_capitulos_nota_id 
                ON nota_capitulos(nota_id)
            """)
            cursor.execute("""
                CREATE INDEX idx_nota_capitulos_capitulo_id 
                ON nota_capitulos(capitulo_id)
            """)
            print("  - Índices creados")
        else:
            print("  - Tabla 'nota_capitulos' ya existe")
        
        # 3. Migrar datos existentes de nota.capitulo_id a nota_capitulos
        print("  - Migrando datos existentes de nota.capitulo_id a nota_capitulos")
        
        # Buscar notas con capitulo_id que no tienen relación en nota_capitulos
        cursor.execute("""
            SELECT id, capitulo_id FROM notas 
            WHERE capitulo_id IS NOT NULL 
            AND id NOT IN (SELECT DISTINCT nota_id FROM nota_capitulos)
        """)
        
        notas_migrar = cursor.fetchall()
        
        if notas_migrar:
            for nota_id, capitulo_id in notas_migrar:
                cursor.execute("""
                    INSERT INTO nota_capitulos (nota_id, capitulo_id)
                    VALUES (?, ?)
                """, (nota_id, capitulo_id))
            print(f"  - {len(notas_migrar)} notas migradas")
        else:
            print("  - No hay notas para migrar")
        
        conn.commit()
        print("✓ Migración completada exitosamente")
        return True
        
    except Exception as e:
        conn.rollback()
        print(f"✗ Error durante la migración: {e}")
        return False
    finally:
        conn.close()

def main():
    """Función principal para ejecutar la migración"""
    
    # Obtener ruta de la base de datos del proyecto actual
    from project_config import get_project_root, project_paths
    
    project_root = get_project_root()
    paths = project_paths(project_root)
    db_path = paths['database']
    
    print(f"Proyecto: {project_root}")
    print(f"Base de datos: {db_path}")
    print()
    
    if migrate_database(db_path):
        sys.exit(0)
    else:
        sys.exit(1)

if __name__ == '__main__':
    main()
