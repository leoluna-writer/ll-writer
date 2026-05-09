#!/usr/bin/env python3
"""
Migración para agregar el campo 'tipo' a la tabla sugerencias
"""

import sqlite3
import os

db_path = os.path.join(os.path.dirname(__file__), 'll_writer.db')

def migrate():
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()

    try:
        # Verificar si la columna ya existe
        cursor.execute("PRAGMA table_info(sugerencias)")
        columns = [column[1] for column in cursor.fetchall()]

        if 'tipo' not in columns:
            # Agregar la columna tipo
            cursor.execute("""
                ALTER TABLE sugerencias
                ADD COLUMN tipo VARCHAR(20) DEFAULT 'reemplazar'
            """)
            print("Columna 'tipo' agregada exitosamente")
        else:
            print("La columna 'tipo' ya existe")

        conn.commit()
        print("Migración completada exitosamente")
    except Exception as e:
        conn.rollback()
        print(f"Error durante la migración: {e}")
    finally:
        conn.close()

if __name__ == '__main__':
    migrate()
