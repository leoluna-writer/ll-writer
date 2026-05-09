#!/usr/bin/env python3
"""
Migración: Agregar campo 'ruta' a la tabla 'capitulos'
"""

import sqlite3
import os

db_path = os.path.join(os.path.dirname(__file__), 'data', 'database.sqlite')

print(f"Conectando a: {db_path}")
conn = sqlite3.connect(db_path)
cursor = conn.cursor()

try:
    # Verificar si la columna 'ruta' ya existe
    cursor.execute("PRAGMA table_info(capitulos)")
    columnas = [col[1] for col in cursor.fetchall()]
    
    if 'ruta' in columnas:
        print("La columna 'ruta' ya existe en la tabla 'capitulos'")
    else:
        # Agregar la columna 'ruta'
        cursor.execute("ALTER TABLE capitulos ADD COLUMN ruta VARCHAR(500)")
        print("Columna 'ruta' agregada exitosamente")
        
        # Actualizar registros existentes con la ruta basada en el orden
        cursor.execute("SELECT id, orden FROM capitulos")
        capitulos = cursor.fetchall()
        
        for cap_id, orden in capitulos:
            ruta = f"{orden}.html"
            cursor.execute("UPDATE capitulos SET ruta = ? WHERE id = ?", (ruta, cap_id))
        
        print(f"Actualizados {len(capitulos)} registros con sus rutas")
    
    conn.commit()
    print("Migración completada exitosamente")
    
except Exception as e:
    conn.rollback()
    print(f"Error durante la migración: {e}")
    raise
finally:
    conn.close()
