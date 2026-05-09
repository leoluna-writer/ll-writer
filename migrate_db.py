#!/usr/bin/env python3
"""
Script de migración para agregar el campo marcador_id a la tabla comentarios
"""

import sqlite3
import os

db_path = os.path.join(os.path.dirname(__file__), 'll_writer.db')

def migrate():
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()
    
    try:
        # Verificar si la columna ya existe
        cursor.execute("PRAGMA table_info(comentarios)")
        columns = [column[1] for column in cursor.fetchall()]
        
        if 'marcador_id' not in columns:
            # Agregar la nueva columna
            cursor.execute("""
                ALTER TABLE comentarios 
                ADD COLUMN marcador_id VARCHAR(100)
            """)
            print("✓ Columna marcador_id agregada exitosamente")
        else:
            print("✓ La columna marcador_id ya existe")
        
        conn.commit()
        print("✓ Migración completada exitosamente")
        
    except Exception as e:
        conn.rollback()
        print(f"✗ Error durante la migración: {e}")
    finally:
        conn.close()

if __name__ == '__main__':
    migrate()
