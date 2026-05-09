import sqlite3
import json
from contextlib import contextmanager
from project_config import project_paths

DATABASE_PATH = project_paths()['database']

def init_database():
    """Inicializa la base de datos con todas las tablas necesarias"""
    conn = sqlite3.connect(DATABASE_PATH)
    cursor = conn.cursor()
    
    # Tabla de configuración
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS configuracion (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            clave TEXT UNIQUE NOT NULL,
            valor TEXT NOT NULL,
            actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    
    # Tabla de metadatos del libro
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS metadatos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            titulo TEXT,
            autor TEXT,
            sinopsis TEXT,
            idioma TEXT DEFAULT 'es',
            derechos TEXT,
            actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    
    # Tabla de capítulos
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS capitulos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            orden INTEGER NOT NULL,
            titulo TEXT NOT NULL,
            contenido TEXT,
            estado TEXT DEFAULT 'borrador',
            creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(orden)
        )
    ''')
    
    # Tabla de sugerencias
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS sugerencias (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            capitulo_id INTEGER NOT NULL,
            texto_original TEXT NOT NULL,
            sugerencia TEXT NOT NULL,
            estado TEXT DEFAULT 'pendiente',
            creada_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            actualizada_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (capitulo_id) REFERENCES capitulos(id) ON DELETE CASCADE
        )
    ''')
    
    # Tabla de notas
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS notas (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            capitulo_id INTEGER,
            titulo TEXT NOT NULL,
            contenido TEXT,
            creada_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            actualizada_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (capitulo_id) REFERENCES capitulos(id) ON DELETE SET NULL
        )
    ''')
    
    # Tabla de backups
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS backups (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            capitulo_id INTEGER NOT NULL,
            contenido TEXT NOT NULL,
            version INTEGER NOT NULL,
            creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (capitulo_id) REFERENCES capitulos(id) ON DELETE CASCADE
        )
    ''')
    
    # Tabla de presets de temas
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS tema_presets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nombre TEXT UNIQUE NOT NULL,
            colores TEXT NOT NULL,
            creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    
    conn.commit()
    conn.close()

@contextmanager
def get_db_connection():
    """Context manager para conexiones a la base de datos"""
    conn = sqlite3.connect(DATABASE_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

def get_config_value(clave, default=None):
    """Obtiene un valor de configuración"""
    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute('SELECT valor FROM configuracion WHERE clave = ?', (clave,))
        row = cursor.fetchone()
        if row:
            try:
                return json.loads(row['valor'])
            except:
                return row['valor']
        return default

def set_config_value(clave, valor):
    """Establece un valor de configuración"""
    with get_db_connection() as conn:
        cursor = conn.cursor()
        valor_json = json.dumps(valor) if isinstance(valor, (dict, list)) else valor
        cursor.execute('''
            INSERT OR REPLACE INTO configuracion (clave, valor, actualizado_en)
            VALUES (?, ?, CURRENT_TIMESTAMP)
        ''', (clave, valor_json))
