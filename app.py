"""
LL Writer - Editor Literario
Aplicación Flask para escritura de libros y novelas
"""

import os
import json
import shutil
import time
import logging
import re
from datetime import datetime
from flask import Flask, render_template, request, jsonify, send_file
from flask_socketio import SocketIO, emit
from werkzeug.utils import secure_filename
from flask_sqlalchemy import SQLAlchemy

from project_config import (
    get_project_name,
    get_project_root,
    set_project_root,
    project_paths,
    ensure_project_layout,
    ensure_default_project_on_startup,
    FALLBACK_LIBRO_CSS,
    DEFAULT_PROJECT_DIR,
)

# Importar modelos de base de datos
from models import (db, Usuario, Nota, Comentario, Metadatos,
                   Configuracion, Capitulo, Backup, TemaPreset, Etiqueta, NotaEtiqueta, NotaCapitulo)

# Configuración de rutas
BASE_DIR = os.path.abspath(os.path.dirname(__file__))
EXPORTS_DIR = os.path.join(BASE_DIR, 'exports')

# Importar sistema de notas como archivos Markdown
NOTAS_MANAGER_AVAILABLE = False
try:
    # Intentar importar desde app.notas_manager
    from app.notas_manager import NotasStorage, NotasIndex, NotasWatcher
    NOTAS_MANAGER_AVAILABLE = True
except ImportError as e:
    print(f"Sistema de notas Markdown no disponible: {e}")


def P():
    """Rutas absolutas del proyecto activo (cambia al abrir otro proyecto)."""
    return project_paths()


# Configurar logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# Crear Flask app
app = Flask(__name__,
            template_folder=os.path.join(BASE_DIR, 'app', 'templates'),
            static_folder=os.path.join(BASE_DIR, 'app', 'static'))
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024  # 16MB max
app.config['SECRET_KEY'] = 'll-writer-secret-key-change-in-production'

# Ruta explícita para servir fuentes
@app.route('/static/fonts/<path:filename>')
def serve_fonts(filename):
    from flask import send_from_directory
    fonts_dir = os.path.join(BASE_DIR, 'app', 'static', 'fonts')
    return send_from_directory(fonts_dir, filename)

# Configurar SocketIO
socketio = SocketIO(app, cors_allowed_origins="*", async_mode='threading')

# Configuración de SQLAlchemy - usa la base de datos del proyecto
def get_db_path():
    """Obtiene la ruta de la base de datos del proyecto actual"""
    return P()['database']

app.config['SQLALCHEMY_DATABASE_URI'] = f'sqlite:///{get_db_path()}'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

# Inicializar base de datos
db.init_app(app)

# Inicializar sistema de notas Markdown (si está disponible)
notas_storage = None
notas_index = None
notas_watcher = None

def inicializar_sistema_notas():
    """Inicializa el sistema de notas como archivos Markdown (lazy loading)."""
    global notas_storage, notas_index, notas_watcher
    
    if not NOTAS_MANAGER_AVAILABLE:
        logger.warning("NOTAS_MANAGER_AVAILABLE = False, sistema de archivos desactivado")
        return
    
    try:
        notas_dir = P().get('notas') or os.path.join(P()['root'], 'notas')
        os.makedirs(notas_dir, exist_ok=True)
        
        # Inicializar storage e index (sin cargar todavía)
        notas_storage = NotasStorage(notas_dir)
        notas_index = NotasIndex(notas_storage, cache_dir=os.path.join(P()['root'], '.llwriter'))
        
        # La carga del índice se hará lazy en la primera petición
        # para no bloquear el arranque del servidor
        
        # Iniciar file watcher (también lo dejamos para después)
        notas_watcher = NotasWatcher(notas_dir, notas_index, socketio)
        # El watcher se inicia después de cargar el índice
        
        logger.info(f"Sistema de notas Markdown inicializado (lazy): {notas_dir}")
        logger.info(f"  El índice se cargará en la primera petición")
        
    except Exception as e:
        logger.error(f"Error inicializando sistema de notas: {e}")
        import traceback
        logger.error(traceback.format_exc())

# Inicializar al arrancar
with app.app_context():
    inicializar_sistema_notas()

# ==================== FUNCIONES HELPER PARA SISTEMA HÍBRIDO DE NOTAS ====================

def usar_sistema_archivos_notas():
    """Determina si se debe usar el sistema de archivos para notas.
    Carga el índice lazy en la primera petición."""
    global notas_watcher
    
    logger.info(f"usar_sistema_archivos_notas() llamado")
    logger.info(f"  NOTAS_MANAGER_AVAILABLE={NOTAS_MANAGER_AVAILABLE}")
    logger.info(f"  notas_index={notas_index}")
    logger.info(f"  notas_storage={notas_storage}")
    
    disponible = NOTAS_MANAGER_AVAILABLE and notas_index is not None
    if not disponible:
        logger.warning(f"Sistema de archivos NO disponible: NOTAS_MANAGER_AVAILABLE={NOTAS_MANAGER_AVAILABLE}, notas_index={notas_index is not None}")
        return False
    
    # Cargar índice si aún no está cargado (lazy loading)
    logger.info(f"  notas_index._cargado={notas_index._cargado}")
    if not notas_index._cargado:
        logger.info("Cargando índice de notas (lazy)...")
        try:
            notas_index.cargar()
            logger.info(f"Índice cargado: {len(notas_index.listar_todas())} notas")
            # Iniciar watcher después de la primera carga
            if notas_watcher:
                notas_watcher.iniciar()
                logger.info("File watcher iniciado")
        except Exception as e:
            logger.error(f"Error cargando índice: {e}")
            import traceback
            logger.error(traceback.format_exc())
            return False
    
    logger.info("Usando sistema de archivos Markdown")
    return True

def _nota_to_dict(nota_index, incluir_contenido=False, convertir_wikilinks=True):
    """Convierte una nota del índice a formato dict compatible con el frontend."""
    try:
        # Leer contenido del archivo siempre (para lista y edición)
        # convertir_wikilinks=True para visualizar imágenes y links de Obsidian
        datos = notas_storage.leer_nota(nota_index['ruta'], convertir_wikilinks=convertir_wikilinks)
        
        # Manejar caso cuando leer_nota devuelve None
        if datos is None:
            logger.warning(f'[_nota_to_dict] leer_nota devolvió None para {nota_index["ruta"]}')
            datos = {'contenido': ''}
        
        contenido_completo = datos.get('contenido', '') if datos else ''
        
        # Para lista: truncar a un snippet; para edición: enviar completo
        if incluir_contenido:
            contenido = contenido_completo
        else:
            # Snippet para preview en lista (primeras 200 chars)
            contenido = contenido_completo[:200]
            if len(contenido_completo) > 200:
                contenido += '...'
        
        result = {
            'id': nota_index['id'],
            'titulo': nota_index.get('titulo', ''),
            'contenido': contenido,
            'etiquetas': [{'nombre': t} for t in nota_index.get('tags', [])],
            'etiquetas_nombres': nota_index.get('tags', []),
            'capitulos_ids': nota_index.get('capitulos', []),
            'creada_en': nota_index.get('creada_en'),
            'actualizada_en': nota_index.get('actualizada_en'),
            'ruta': nota_index.get('ruta', '')
        }
        logger.info(f'[_nota_to_dict] nota_id={nota_index["id"]}, capitulos_ids={result["capitulos_ids"]}')
        
        return result
        
    except Exception as e:
        logger.error(f'[_nota_to_dict] Error procesando nota {nota_index.get("id", "unknown")}: {str(e)}')
        # Devolver una nota básica en caso de error
        return {
            'id': nota_index.get('id', 0),
            'titulo': nota_index.get('titulo', 'Error al cargar nota'),
            'contenido': 'Error al cargar el contenido de esta nota.',
            'etiquetas': [],
            'etiquetas_nombres': [],
            'capitulos_ids': [],
            'creada_en': nota_index.get('creada_en'),
            'actualizada_en': nota_index.get('actualizada_en'),
            'ruta': nota_index.get('ruta', '')
        }

def listar_notas_archivos(etiquetas=None, capitulo_id=None):
    """Lista notas usando el sistema de archivos."""
    logger.info(f"[DEBUG listar_notas_archivos] Iniciando con etiquetas={etiquetas}, capitulo_id={capitulo_id}")
    
    if not usar_sistema_archivos_notas():
        logger.warning("[DEBUG listar_notas_archivos] Sistema de archivos no disponible")
        return None
    
    try:
        notas_index.cargar()  # Cargar desde caché si no está cargado
        logger.info("[DEBUG listar_notas_archivos] Índice cargado")
        
        # Health check automático: verifica integridad y auto-repara si es necesario
        # Esto garantiza que archivos nuevos/carpetas excluidas se manejen correctamente
        logger.info("[DEBUG listar_notas_archivos] Ejecutando health check...")
        estado = notas_index.health_check(auto_reparar=True)
        logger.info(f"[DEBUG listar_notas_archivos] Health check completado: {estado}")
        
        # Si se reparó el índice, loguear para debugging
        if estado and estado.get('reparado'):
            logger.info(f"Índice auto-reparado: {estado['archivos_sin_indexar']} archivos nuevos indexados, "
                       f"{estado['notas_fantasmas']} notas fantasmas eliminadas")
        
        if etiquetas:
            logger.info(f"[DEBUG listar_notas_archivos] Filtrando por etiquetas: {etiquetas}")
            # Filtrar por etiquetas
            if 'Este capitulo' in etiquetas:
                logger.info("[DEBUG listar_notas_archivos] Caso especial: Este capitulo")
                # Caso especial: Este capitulo
                otras_etiquetas = [e for e in etiquetas if e != 'Este capitulo']
                logger.info(f"[DEBUG listar_notas_archivos] Otras etiquetas: {otras_etiquetas}")
                
                if capitulo_id is not None:
                    logger.info(f"[DEBUG listar_notas_archivos] Buscando por capítulo {capitulo_id}")
                    # Buscar por capítulo + otras etiquetas
                    notas_capitulo = notas_index.buscar_por_capitulo(capitulo_id)
                    logger.info(f"[DEBUG listar_notas_archivos] Notas del capítulo: {len(notas_capitulo) if notas_capitulo else 'None'}")
                    
                    if notas_capitulo is None:
                        logger.error("[DEBUG listar_notas_archivos] buscar_por_capitulo devolvió None!")
                        notas_capitulo = []
                    
                    if otras_etiquetas:
                        logger.info("[DEBUG listar_notas_archivos] Filtrando por otras etiquetas también")
                        # Filtrar por otras etiquetas también
                        notas_filtradas = []
                        for nota in notas_capitulo:
                            if nota is None:
                                logger.error("[DEBUG listar_notas_archivos] Encontré nota None en notas_capitulo!")
                                continue
                            tags_nota = set(nota.get('tags', []))
                            if all(tag in tags_nota for tag in otras_etiquetas):
                                notas_filtradas.append(nota)
                        notas = notas_filtradas
                    else:
                        notas = notas_capitulo
                else:
                    notas = notas_capitulo
            else:
                # Otras etiquetas (no "Este capitulo")
                logger.info("[DEBUG listar_notas_archivos] Filtrando por etiquetas específicas")
                todas = notas_index.listar_todas()
                notas = []
                for nota in todas:
                    if nota is None:
                        logger.error("[DEBUG listar_notas_archivos] Encontré nota None en todas!")
                        continue
                    tags_nota = set(nota.get('tags', []))
                    logger.info(f"[DEBUG listar_notas_archivos] Nota {nota.get('id', 'N/A')}: tags={list(tags_nota)}, buscando={etiquetas}")
                    if all(tag in tags_nota for tag in etiquetas):
                        logger.info(f"[DEBUG listar_notas_archivos] ✓ Nota coincide: {nota.get('titulo', 'N/A')}")
                        notas.append(nota)
                    else:
                        logger.info(f"[DEBUG listar_notas_archivos] ✗ Nota no coincide: {nota.get('titulo', 'N/A')}")
        else:
            logger.info("[DEBUG listar_notas_archivos] Listando todas las notas")
            # Todas las notas
            notas = notas_index.listar_todas()
            logger.info(f"[DEBUG listar_notas_archivos] Encontradas {len(notas) if notas else 'None'} notas")
        
        logger.info(f"[DEBUG listar_notas_archivos] Procesando {len(notas) if notas else 'None'} notas para conversión")
        return [_nota_to_dict(n) for n in notas] if notas else []
        
    except Exception as e:
        logger.error(f"[DEBUG listar_notas_archivos] Excepción: {str(e)}")
        import traceback
        logger.error(f"[DEBUG listar_notas_archivos] Traceback: {traceback.format_exc()}")
        return []

def obtener_nota_archivo(nota_id, incluir_contenido=False):
    """Obtiene una nota específica del sistema de archivos."""
    if not usar_sistema_archivos_notas():
        return None
    
    nota = notas_index.obtener(nota_id)
    if nota:
        return _nota_to_dict(nota, incluir_contenido=incluir_contenido)
    return None

def crear_nota_archivo(data):
    """Crea una nota en el sistema de archivos."""
    logger.info(f"[DEBUG crear_nota_archivo] Iniciando con data: {data}")
    
    if not usar_sistema_archivos_notas():
        logger.warning("[DEBUG crear_nota_archivo] Sistema de archivos no disponible")
        return None
    
    try:
        import time
        nota_id = int(time.time() * 1000)  # ID basado en timestamp
        
        nota_data = {
            'id': nota_id,
            'titulo': data.get('titulo', 'Nueva Nota'),
            'contenido': data.get('contenido', ''),
            'etiquetas': data.get('etiquetas', []),
            'capitulos_ids': data.get('capitulos_ids', [])
        }
        
        logger.info(f"[DEBUG crear_nota_archivo] nota_data preparado: {nota_data}")
        
        resultado = notas_storage.guardar_nota(nota_data)
        
        logger.info(f"[DEBUG crear_nota_archivo] resultado storage: {resultado}")
        
        if resultado and resultado.get('exito'):
            # Actualizar índice
            index_data = {
                'id': nota_id,
                'ruta': resultado['ruta'],
                'titulo': nota_data['titulo'],
                'contenido': nota_data['contenido'],
                'etiquetas': nota_data['etiquetas'],
                'capitulos_ids': nota_data['capitulos_ids']
            }
            
            logger.info(f"[DEBUG crear_nota_archivo] actualizando índice con: {index_data}")
            
            notas_index.agregar_o_actualizar(index_data)
            
            return {
                'id': nota_id,
                'ruta': resultado['ruta'],
                'titulo': nota_data['titulo'],
                'contenido': nota_data['contenido'],
                'etiquetas': nota_data['etiquetas'],
                'capitulos_ids': nota_data['capitulos_ids']
            }
        else:
            logger.error(f"[DEBUG crear_nota_archivo] Error al guardar: {resultado}")
            return None
            
    except Exception as e:
        logger.error(f"[DEBUG crear_nota_archivo] Excepción: {str(e)}")
        import traceback
        logger.error(f"[DEBUG crear_nota_archivo] Traceback: {traceback.format_exc()}")
        return None

def guardar_nota_archivo(nota_id, data):
    """Guarda/actualiza una nota en el sistema de archivos."""
    if not usar_sistema_archivos_notas():
        return None
    
    # Convertir nota_id a string para buscar en el índice (las claves son strings)
    nota_id_str = str(nota_id)
    
    # Obtener nota existente si existe (buscar con string porque las claves son strings)
    nota_existente = notas_index.obtener(nota_id_str)
    logger.info(f'[DEBUG guardar_nota_archivo] nota_id={nota_id}, nota_id_str={nota_id_str}, nota_existente={nota_existente is not None}')
    logger.info(f'[DEBUG guardar_nota_archivo] notas_index.notas keys={list(notas_index.notas.keys())[:10]}')
    
    # Revertir URLs de vuelta a wikilinks para mantener compatibilidad con Obsidian
    contenido_recibido = data.get('contenido', '')
    contenido_original = notas_storage.revertir_wikilinks(contenido_recibido)
    
    nota_data = {
        'id': nota_id,
        'titulo': data.get('titulo', nota_existente['titulo'] if nota_existente else 'Sin título'),
        'contenido': contenido_original,
        'etiquetas': data.get('etiquetas', nota_existente.get('tags', []) if nota_existente else []),
        'capitulos_ids': data.get('capitulos_ids', nota_existente.get('capitulos', []) if nota_existente else [])
    }
    
    resultado = notas_storage.guardar_nota(nota_data)
    logger.info(f'[DEBUG guardar_nota_archivo] resultado={resultado}')
    
    if resultado and resultado.get('exito'):
        # Actualizar índice
        notas_index.agregar_o_actualizar({
            'id': nota_id,
            'ruta': resultado['ruta'],
            **nota_data
        })
        
        return {
            'id': nota_id,
            'ruta': resultado['ruta'],
            **nota_data
        }
    
    logger.info(f'[DEBUG guardar_nota_archivo] Error al guardar, resultado={resultado}')
    return None

def eliminar_nota_archivo(nota_id):
    """Elimina una nota del sistema de archivos."""
    nota = notas_index.obtener(nota_id)
    if nota:
        exito = notas_storage.eliminar_nota(nota['ruta'])
        if exito:
            notas_index.eliminar(nota_id)
        return exito
    
    return False

def obtener_tags_disponibles_archivos():
    """Obtiene todas las etiquetas del sistema de archivos."""
    if not usar_sistema_archivos_notas():
        return None
    
    return notas_index.obtener_tags_disponibles()

def crear_etiquetas_default():
    """Crea las etiquetas predefinidas si no existen"""
    etiquetas_default = [
        {'nombre': 'Generales', 'color': '#6366f1', 'protegida': True},
        {'nombre': 'Este capitulo', 'color': '#8b5cf6', 'protegida': True},
        {'nombre': 'Personajes', 'color': '#ec4899', 'protegida': True},
        {'nombre': 'Objetos', 'color': '#f59e0b', 'protegida': True},
        {'nombre': 'Lugares', 'color': '#10b981', 'protegida': True},
        {'nombre': 'Religion', 'color': '#3b82f6', 'protegida': True},
        {'nombre': 'Magia', 'color': '#8b5cf6', 'protegida': True},
        {'nombre': 'Razas', 'color': '#ef4444', 'protegida': True},
        {'nombre': 'Otros', 'color': '#6b7280', 'protegida': True}
    ]

    for etiqueta_data in etiquetas_default:
        etiqueta_existente = Etiqueta.query.filter_by(nombre=etiqueta_data['nombre']).first()
        if not etiqueta_existente:
            nueva_etiqueta = Etiqueta(
                nombre=etiqueta_data['nombre'],
                color=etiqueta_data['color'],
                protegida=etiqueta_data['protegida']
            )
            db.session.add(nueva_etiqueta)
        else:
            # Actualizar protegida si ya existe
            etiqueta_existente.protegida = etiqueta_data['protegida']

    db.session.commit()

# Crear tablas si no existen
with app.app_context():
    try:
        db.create_all()
        logger.info("Tablas de base de datos creadas/verificadas")

        # Crear etiquetas por defecto
        crear_etiquetas_default()
        logger.info("Etiquetas por defecto creadas/verificadas")

        # Agregar columnas faltantes para usuarios
        from sqlalchemy import inspect
        inspector = inspect(db.engine)

        # Verificar y agregar usuario_id a notas
        notas_columns = [col['name'] for col in inspector.get_columns('notas')]
        if 'usuario_id' not in notas_columns:
            with db.engine.connect() as conn:
                conn.execute(db.text('ALTER TABLE notas ADD COLUMN usuario_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL'))
                conn.commit()
            logger.info("Columna usuario_id agregada a notas")

        # Verificar y agregar usuario_id a sugerencias
        sugerencias_columns = [col['name'] for col in inspector.get_columns('sugerencias')]
        if 'usuario_id' not in sugerencias_columns:
            with db.engine.connect() as conn:
                conn.execute(db.text('ALTER TABLE sugerencias ADD COLUMN usuario_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL'))
                conn.commit()
            logger.info("Columna usuario_id agregada a sugerencias")

        # Verificar y agregar posicion_inicio a sugerencias
        if 'posicion_inicio' not in sugerencias_columns:
            with db.engine.connect() as conn:
                conn.execute(db.text('ALTER TABLE sugerencias ADD COLUMN posicion_inicio INTEGER DEFAULT 0'))
                conn.commit()
            logger.info("Columna posicion_inicio agregada a sugerencias")

        # Verificar y agregar posicion_fin a sugerencias
        if 'posicion_fin' not in sugerencias_columns:
            with db.engine.connect() as conn:
                conn.execute(db.text('ALTER TABLE sugerencias ADD COLUMN posicion_fin INTEGER DEFAULT 0'))
                conn.commit()
            logger.info("Columna posicion_fin agregada a sugerencias")

        # Verificar y agregar marcador_id a sugerencias
        if 'marcador_id' not in sugerencias_columns:
            with db.engine.connect() as conn:
                conn.execute(db.text('ALTER TABLE sugerencias ADD COLUMN marcador_id VARCHAR(100)'))
                conn.commit()
            logger.info("Columna marcador_id agregada a sugerencias")

        # Verificar y agregar usuario_id a comentarios
        comentarios_columns = [col['name'] for col in inspector.get_columns('comentarios')]
        if 'usuario_id' not in comentarios_columns:
            with db.engine.connect() as conn:
                conn.execute(db.text('ALTER TABLE comentarios ADD COLUMN usuario_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL'))
                conn.commit()
            logger.info("Columna usuario_id agregada a comentarios")

    except Exception as e:
        logger.error(f"Error al crear tablas: {e}")

os.makedirs(EXPORTS_DIR, exist_ok=True)
ensure_default_project_on_startup()

# ==================== RUTAS PRINCIPALES ====================

@app.route('/')
def index():
    """Página principal del editor"""
    return render_template('index.html', time=time)

# ==================== CAPÍTULOS ====================

@app.route('/api/capitulos/listar', defaults={'subpath': ''})
@app.route('/api/capitulos/listar/<path:subpath>')
def listar_capitulos(subpath):
    """Lista archivos y carpetas de capítulos en estructura de árbol"""
    target_path = os.path.join(P()['capitulos'], subpath) if subpath else P()['capitulos']

    if not os.path.exists(target_path):
        return jsonify({'status': 'error', 'message': 'Ruta no encontrada'}), 404

    # Cargar orden personalizado si existe
    orden_personalizado = []
    orden_file = os.path.join(P()['root'], 'capitulos_orden.json')
    if os.path.exists(orden_file):
        try:
            with open(orden_file, 'r', encoding='utf-8') as f:
                orden_data = json.load(f)
                orden_personalizado = orden_data.get('orden', [])
        except:
            pass

    items = []
    print(f"DEBUG: Listando contenido de {target_path}")
    for name in os.listdir(target_path):
        full_path = os.path.join(target_path, name)
        is_dir = os.path.isdir(full_path)
        
        print(f"DEBUG: Encontrado {name} - {'DIR' if is_dir else 'FILE'}")

        # Solo incluir carpetas o archivos .html
        if is_dir or name.endswith('.html'):
            print(f"DEBUG: Incluyendo {name} en la lista")
            # Determinar la ruta relativa
            if subpath:
                relative_path = os.path.join(subpath, name)
            else:
                relative_path = name

            # Verificar si tiene subcarpetas
            has_children = False
            if is_dir:
                sub_items = os.listdir(full_path)
                has_children = any(os.path.isdir(os.path.join(full_path, i)) or i.endswith('.html') for i in sub_items)

            items.append({
                'nombre': name,
                'nombre_display': name.replace('.html', '') if not is_dir else name,
                'es_carpeta': is_dir,
                'ruta': relative_path.replace(os.sep, '/'),
                'fecha_modificacion': datetime.fromtimestamp(
                    os.path.getmtime(full_path)
                ).strftime('%Y-%m-%d %H:%M'),
                'has_children': has_children
            })

    # Aplicar orden personalizado para TODOS los elementos (archivos y carpetas)
    if orden_personalizado and not subpath:
        # Ordenar todos los elementos según el orden personalizado
        items_ordenados = []
        for ruta in orden_personalizado:
            item = next((i for i in items if i['ruta'] == ruta), None)
            if item:
                items_ordenados.append(item)
        
        # Agregar elementos que no están en el orden personalizado
        for item in items:
            if item not in items_ordenados:
                items_ordenados.append(item)
        
        items = items_ordenados
    else:
        # Si no hay orden personalizado o estamos en subcarpeta, no ordenar alfabéticamente
        # Mantener el orden del sistema de archivos
        pass

    return jsonify({'status': 'success', 'items': items, 'ruta_actual': subpath})

@app.route('/api/capitulos/orden', methods=['POST'])
def guardar_orden_capitulos():
    """Guarda el orden personalizado de capítulos"""
    try:
        data = request.json
        orden = data.get('orden', [])
        
        if not isinstance(orden, list):
            return jsonify({'status': 'error', 'message': 'Orden debe ser una lista'}), 400
        
        orden_file = os.path.join(P()['root'], 'capitulos_orden.json')
        with open(orden_file, 'w', encoding='utf-8') as f:
            json.dump({'orden': orden}, f, indent=2, ensure_ascii=False)
        
        return jsonify({'status': 'success'})
    except Exception as e:
        logger.error(f"Error al guardar orden: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/capitulos/crear', methods=['POST'])
def crear_capitulo():
    """Crea un nuevo capítulo"""
    data = request.json
    nombre = data.get('nombre', '')
    ubicacion = data.get('ubicacion', '')

    if not nombre:
        return jsonify({'status': 'error', 'message': 'Nombre requerido'}), 400

    # Añadir extensión .html si no tiene
    if not nombre.endswith('.html'):
        nombre += '.html'

    target_dir = P()['capitulos'] if not ubicacion else os.path.join(P()['capitulos'], ubicacion)
    os.makedirs(target_dir, exist_ok=True)
    file_path = os.path.join(target_dir, secure_filename(nombre))

    if os.path.exists(file_path):
        return jsonify({'status': 'error', 'message': 'El archivo ya existe'}), 400

    # Contenido inicial con estilos predefinidos
    contenido_inicial = f"""<h1>{nombre.replace('.html', '')}</h1>
<p class="p1">Comienza a escribir aquí...</p>"""

    with open(file_path, 'w', encoding='utf-8') as f:
        f.write(contenido_inicial)

    return jsonify({
        'status': 'success',
        'ruta': os.path.relpath(file_path, P()['capitulos']).replace(os.sep, '/')
    })

@app.route('/api/capitulos/carpeta/crear', methods=['POST'])
def crear_carpeta_capitulos():
    """Crea una nueva carpeta para capítulos"""
    data = request.json
    nombre = data.get('nombre', '')
    ubicacion = data.get('ubicacion', '')

    if not nombre:
        return jsonify({'status': 'error', 'message': 'Nombre requerido'}), 400

    target_dir = P()['capitulos'] if not ubicacion else os.path.join(P()['capitulos'], ubicacion)
    folder_path = os.path.join(target_dir, secure_filename(nombre))

    if os.path.exists(folder_path):
        return jsonify({'status': 'error', 'message': 'La carpeta ya existe'}), 400

    os.makedirs(folder_path)
    return jsonify({'status': 'success'})

@app.route('/api/capitulos/cargar/<path:nombre>')
def cargar_capitulo(nombre):
    """Carga el contenido de un capítulo"""
    file_path = os.path.join(P()['capitulos'], nombre)

    if not os.path.exists(file_path):
        return jsonify({'status': 'error', 'message': 'Archivo no encontrado'}), 404

    with open(file_path, 'r', encoding='utf-8') as f:
        contenido = f.read()

    # Buscar el capítulo en la base de datos por ruta para obtener el ID correcto
    capitulo_id = None
    try:
        logger.debug(f"Cargando capítulo - ruta: {nombre}")
        # Primero buscar por ruta exacta
        capitulo = Capitulo.query.filter_by(ruta=nombre).first()
        
        # Si no se encuentra, buscar por título (sin extensión)
        if not capitulo:
            titulo_buscar = nombre.replace('.html', '').replace('.html', '')
            capitulo = Capitulo.query.filter_by(titulo=titulo_buscar).first()
            logger.debug(f"Buscando por título: {titulo_buscar}")
        
        capitulo_id = capitulo.id if capitulo else None
        logger.debug(f"capitulo_id encontrado: {capitulo_id}")
    except (ValueError, AttributeError) as e:
        logger.debug(f"Error al buscar capítulo: {e}")
        pass

    logger.debug(f"Respuesta final - capitulo_id: {capitulo_id}")

    return jsonify({
        'status': 'success',
        'contenido': contenido,
        'nombre': os.path.basename(nombre),
        'capitulo_id': capitulo_id
    })

@app.route('/api/capitulos/guardar', methods=['POST'])
def guardar_capitulo():
    """Guarda el contenido de un capítulo"""
    data = request.json
    nombre = data.get('nombre', '')
    contenido = data.get('contenido', '')
    crear_version = data.get('crearVersion', False)
    emitir_evento = data.get('emitir_evento', False)

    if not nombre:
        return jsonify({'status': 'error', 'message': 'Nombre requerido'}), 400

    file_path = os.path.join(P()['capitulos'], nombre)
    os.makedirs(os.path.dirname(file_path), exist_ok=True)

    # Crear versión antes de sobrescribir si es necesario
    if crear_version and os.path.exists(file_path):
        crear_backup_version(nombre)

    with open(file_path, 'w', encoding='utf-8') as f:
        f.write(contenido)

    # Crear o actualizar el registro del capítulo en la base de datos
    nombre_base = os.path.basename(nombre)
    titulo_sin_ext = os.path.splitext(nombre_base)[0]
    orden = None

    # Intentar extraer el orden del nombre del archivo
    if nombre_base.split('.')[0].isdigit():
        orden = int(nombre_base.split('.')[0])

    # Buscar si ya existe el capítulo
    capitulo = None
    if orden is not None:
        capitulo = Capitulo.query.filter_by(orden=orden).first()
    if not capitulo:
        capitulo = Capitulo.query.filter_by(titulo=titulo_sin_ext).first()

    if capitulo:
        # Actualizar capítulo existente
        capitulo.contenido = contenido
        capitulo.actualizado_en = datetime.utcnow()
    else:
        # Crear nuevo capítulo
        if orden is None:
            # Si no tiene orden numérico, asignar el siguiente disponible
            max_orden = db.session.query(db.func.max(Capitulo.orden)).scalar()
            orden = (max_orden or 0) + 1

        capitulo = Capitulo(
            orden=orden,
            titulo=titulo_sin_ext,
            contenido=contenido,
            estado='borrador'
        )
        db.session.add(capitulo)

    db.session.commit()

    # Emitir evento WebSocket si se solicita explícitamente
    if emitir_evento:
        socketio.emit('capitulo_guardado', {
            'nombre': nombre,
            'usuario_nombre': data.get('usuario_nombre')
        })
    return jsonify({'status': 'success', 'capitulo_id': capitulo.id})

@app.route('/api/capitulos/renombrar', methods=['POST'])
def renombrar_capitulo():
    """Renombra un capítulo o carpeta (sin crear copias)"""
    data = request.json
    viejo = data.get('viejo', '')
    nuevo = data.get('nuevo', '')

    if not viejo or not nuevo:
        return jsonify({'status': 'error', 'message': 'Parámetros incompletos'}), 400

    viejo_path = os.path.join(P()['capitulos'], viejo)
    nuevo_path = os.path.join(P()['capitulos'], nuevo)

    # Validar que origen existe
    if not os.path.exists(viejo_path):
        return jsonify({'status': 'error', 'message': 'Origen no encontrado'}), 404

    # Verificar si es una carpeta o archivo
    is_folder = os.path.isdir(viejo_path)

    # Si es archivo y el nuevo nombre no tiene extensión .html, añadirla
    if not is_folder and not nuevo.endswith('.html'):
        nuevo = nuevo + '.html'

    # Recrear nuevo_path con la extensión correcta
    nuevo_path = os.path.join(P()['capitulos'], nuevo)
    nuevo_path = os.path.normpath(nuevo_path)

    # Verificar que destino no existe (y no es el mismo archivo)
    if os.path.exists(nuevo_path) and viejo_path != nuevo_path:
        return jsonify({'status': 'error', 'message': 'El destino ya existe'}), 400

    # Hacer el rename
    try:
        shutil.move(viejo_path, nuevo_path)

        # Actualizar comentarios asociados al capítulo renombrado
        viejo_ruta_normalizada = viejo.replace(os.sep, '/')
        nueva_ruta_normalizada = nuevo.replace(os.sep, '/')

        comentarios = Comentario.query.filter_by(vinculo_capitulo=viejo_ruta_normalizada).all()
        for comentario in comentarios:
            comentario.vinculo_capitulo = nueva_ruta_normalizada

        db.session.commit()

        return jsonify({'status': 'success', 'nueva_ruta': nueva_ruta_normalizada})
    except Exception as e:
        db.session.rollback()
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/capitulos/eliminar', methods=['POST'])
def eliminar_capitulo():
    """Elimina un capítulo o carpeta (archivo y registro de DB)"""
    data = request.json
    ruta = data.get('ruta', '')

    if not ruta:
        return jsonify({'status': 'error', 'message': 'Ruta requerida'}), 400

    target_path = os.path.join(P()['capitulos'], ruta)

    if not os.path.exists(target_path):
        return jsonify({'status': 'error', 'message': 'No encontrado'}), 404

    try:
        # Si es un archivo .html, también eliminar el registro de la base de datos
        if not os.path.isdir(target_path) and ruta.endswith('.html'):
            # Buscar el capítulo por ruta en la base de datos
            capitulo = Capitulo.query.filter_by(ruta=ruta).first()
            if capitulo:
                # Eliminar relaciones con notas
                NotaCapitulo.query.filter_by(capitulo_id=capitulo.id).delete()
                # Eliminar el capítulo
                db.session.delete(capitulo)
                db.session.commit()
                logger.info(f"Registro de capítulo eliminado de DB: {ruta}")

        # Eliminar archivo o carpeta del sistema de archivos
        if os.path.isdir(target_path):
            shutil.rmtree(target_path)
        else:
            os.remove(target_path)

        return jsonify({'status': 'success'})
    except Exception as e:
        db.session.rollback()
        logger.error(f"Error al eliminar capítulo: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/capitulos/mover', methods=['POST'])
def mover_capitulo():
    """Mueve un archivo o carpeta a otra ubicación"""
    data = request.json
    origen = data.get('origen', '')
    destino = data.get('destino', '')  # Carpeta destino (vacío para raíz)
    
    print(f"DEBUG MOVER: origen='{origen}', destino='{destino}'")

    if not origen:
        print("DEBUG: Origen vacío, retornando error 400")
        return jsonify({'status': 'error', 'message': 'Origen requerido'}), 400

    origen_path = os.path.join(P()['capitulos'], origen)
    if not os.path.exists(origen_path):
        return jsonify({'status': 'error', 'message': 'Origen no encontrado'}), 404

    # Determinar destino
    if destino:
        destino_path = os.path.join(P()['capitulos'], destino)
    else:
        destino_path = P()['capitulos']

    os.makedirs(destino_path, exist_ok=True)

    # Nombre del archivo/carpeta
    nombre = os.path.basename(origen)
    nuevo_path = os.path.join(destino_path, nombre)

    # Verificar que no exista ya
    if os.path.exists(nuevo_path):
        return jsonify({
            'status': 'conflict', 
            'message': 'Ya existe un archivo con ese nombre en el destino',
            'conflict_type': 'name_exists',
            'origen': origen,
            'destino': destino,
            'nombre_conflictivo': nombre
        }), 409  # 409 Conflict es más apropiado

    try:
        shutil.move(origen_path, nuevo_path)
        return jsonify({'status': 'success'})
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/capitulos/mover-con-renombrar', methods=['POST'])
def mover_capitulo_con_renombrar():
    """Mueve un archivo o carpeta con renombrado automático si hay conflicto"""
    data = request.json
    origen = data.get('origen', '')
    destino = data.get('destino', '')
    
    if not origen:
        return jsonify({'status': 'error', 'message': 'Origen requerido'}), 400

    origen_path = os.path.join(P()['capitulos'], origen)
    if not os.path.exists(origen_path):
        return jsonify({'status': 'error', 'message': 'Origen no encontrado'}), 404

    # Determinar destino
    if destino:
        destino_path = os.path.join(P()['capitulos'], destino)
    else:
        destino_path = P()['capitulos']

    os.makedirs(destino_path, exist_ok=True)

    # Nombre base y extensión
    nombre = os.path.basename(origen)
    nombre_base, extension = os.path.splitext(nombre)
    
    # Buscar un nombre disponible
    contador = 1
    nuevo_nombre = nombre
    while True:
        nuevo_path = os.path.join(destino_path, nuevo_nombre)
        if not os.path.exists(nuevo_path):
            break
        nuevo_nombre = f"{nombre_base}_{contador}{extension}"
        contador += 1
        
        # Evitar bucles infinitos
        if contador > 1000:
            return jsonify({'status': 'error', 'message': 'No se pudo generar un nombre único'}), 500

    try:
        shutil.move(origen_path, nuevo_path)
        return jsonify({
            'status': 'success', 
            'message': f'Archivo renombrado a {nuevo_nombre}',
            'nuevo_nombre': nuevo_nombre
        })
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/capitulos/mover-sobrescribir', methods=['POST'])
def mover_capitulo_sobrescribir():
    """Mueve un archivo o carpeta sobrescribiendo si ya existe"""
    data = request.json
    origen = data.get('origen', '')
    destino = data.get('destino', '')
    
    if not origen:
        return jsonify({'status': 'error', 'message': 'Origen requerido'}), 400

    origen_path = os.path.join(P()['capitulos'], origen)
    if not os.path.exists(origen_path):
        return jsonify({'status': 'error', 'message': 'Origen no encontrado'}), 404

    # Determinar destino
    if destino:
        destino_path = os.path.join(P()['capitulos'], destino)
    else:
        destino_path = P()['capitulos']

    os.makedirs(destino_path, exist_ok=True)

    # Nombre del archivo/carpeta
    nombre = os.path.basename(origen)
    nuevo_path = os.path.join(destino_path, nombre)

    try:
        # Si existe, eliminarlo primero
        if os.path.exists(nuevo_path):
            if os.path.isfile(nuevo_path):
                os.remove(nuevo_path)
            else:
                shutil.rmtree(nuevo_path)
        
        shutil.move(origen_path, nuevo_path)
        return jsonify({
            'status': 'success', 
            'message': f'Archivo sobrescrito exitosamente'
        })
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500

# ==================== VERSIONES ====================

def crear_backup_version(capitulo_nombre):
    """Crea una copia de seguridad del capítulo"""
    file_path = os.path.join(P()['capitulos'], capitulo_nombre)

    if not os.path.exists(file_path):
        return

    # Carpeta de versiones: misma jerarquía relativa que el .html, sin extensión
    rel = (capitulo_nombre or '').replace('\\', '/').strip('/')
    clave = rel[:-5] if rel.lower().endswith('.html') else rel
    version_dir = os.path.join(P()['versiones'], clave)
    os.makedirs(version_dir, exist_ok=True)

    # Nombre con timestamp
    timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
    version_file = os.path.join(version_dir, f'version_{timestamp}.html')

    shutil.copy2(file_path, version_file)

    # Limpiar versiones antiguas manteniendo el límite
    limpiar_versiones_antiguas(clave)

def limpiar_versiones_antiguas(capitulo_nombre):
    """Mantiene solo las últimas N versiones"""
    version_dir = os.path.join(P()['versiones'], capitulo_nombre)

    if not os.path.exists(version_dir):
        return

    settings = obtener_settings()
    max_versions = settings.get('maxVersions', 10)

    versiones = sorted([
        f for f in os.listdir(version_dir) if f.startswith('version_') and f.endswith('.html')
    ], reverse=True)

    # Eliminar versiones excedentes
    for version in versiones[max_versions:]:
        os.remove(os.path.join(version_dir, version))

def obtener_settings():
    """Obtiene la configuración actual"""
    with open(P()['settings'], 'r', encoding='utf-8') as f:
        return json.load(f)

@app.route('/api/versiones/listar/<path:capitulo>')
def listar_versiones(capitulo):
    """Lista las versiones de un capítulo (incluye subcarpetas, ej. Parte_1/Capitulo_1)."""
    if '..' in capitulo:
        return jsonify({'status': 'error', 'message': 'Ruta inválida'}), 400
    capitulo_norm = capitulo.replace('\\', '/').strip('/')
    capitulo_limpio = capitulo_norm[:-5] if capitulo_norm.lower().endswith('.html') else capitulo_norm
    version_dir = os.path.join(P()['versiones'], capitulo_limpio)

    if not os.path.exists(version_dir):
        return jsonify({'status': 'success', 'versiones': []})

    versiones = []
    for f in sorted(os.listdir(version_dir), reverse=True):
        if f.startswith('version_') and f.endswith('.html'):
            full_path = os.path.join(version_dir, f)
            versiones.append({
                'nombre': f,
                'fecha': datetime.fromtimestamp(os.path.getmtime(full_path)).strftime('%Y-%m-%d %H:%M'),
                'tamano': os.path.getsize(full_path)
            })

    return jsonify({'status': 'success', 'versiones': versiones})

@app.route('/api/versiones/cargar/<path:slug>')
def cargar_version(slug):
    """Carga una versión: URL .../cargar/<ruta_capítulo>/<archivo_version> (capítulo puede llevar subcarpetas)."""
    if '..' in slug or slug.startswith(('/', '\\')):
        return jsonify({'status': 'error', 'message': 'Ruta inválida'}), 400
    slug = slug.replace('\\', '/')
    version = os.path.basename(slug)
    capitulo_limpio = os.path.dirname(slug).replace('\\', '/')
    if not capitulo_limpio or not version.startswith('version_') or not version.endswith('.html'):
        return jsonify({'status': 'error', 'message': 'Versión no encontrada'}), 404
    version_file = os.path.join(P()['versiones'], capitulo_limpio, version)

    if not os.path.exists(version_file):
        return jsonify({'status': 'error', 'message': 'Versión no encontrada'}), 404

    with open(version_file, 'r', encoding='utf-8') as f:
        contenido = f.read()

    return jsonify({'status': 'success', 'contenido': contenido})

@app.route('/api/versiones/restaurar', methods=['POST'])
def restaurar_version():
    """Restaura una versión como la versión actual"""
    data = request.json
    capitulo = data.get('capitulo', '')
    version = data.get('version', '')

    if not capitulo or not version:
        return jsonify({'status': 'error', 'message': 'Parámetros incompletos'}), 400

    capitulo_norm = (capitulo or '').replace('\\', '/').strip('/')
    capitulo_limpio = capitulo_norm[:-5] if capitulo_norm.lower().endswith('.html') else capitulo_norm
    if '..' in capitulo_limpio or '..' in (version or ''):
        return jsonify({'status': 'error', 'message': 'Ruta inválida'}), 400
    if not version.startswith('version_') or not version.endswith('.html'):
        return jsonify({'status': 'error', 'message': 'Versión inválida'}), 400
    version_file = os.path.join(P()['versiones'], capitulo_limpio, version)

    if not os.path.exists(version_file):
        return jsonify({'status': 'error', 'message': 'Versión no encontrada'}), 404

    # Crear backup de la versión actual antes de restaurar
    crear_backup_version(capitulo)

    # Copiar la versión seleccionada como actual
    destino = os.path.join(P()['capitulos'], capitulo)
    shutil.copy2(version_file, destino)

    return jsonify({'status': 'success'})

# ==================== BACKUPS COMPLETOS ====================

@app.route('/api/backups/crear', methods=['POST'])
def crear_backup_completo():
    """Crea un backup completo del proyecto"""
    try:
        # Obtener nombre del proyecto
        nombre_proyecto = get_project_name()
        if not nombre_proyecto:
            nombre_proyecto = 'proyecto'
        
        # Crear nombre del backup con timestamp
        timestamp = datetime.now().strftime('%Y-%m-%d-%H-%M-%S')
        nombre_backup = f"{nombre_proyecto}_backup_{timestamp}"
        
        # Rutas
        project_root = get_project_root()
        carpeta_backups = os.path.join(project_root, 'backups')
        ruta_backup = os.path.join(carpeta_backups, nombre_backup)
        
        # Crear carpeta backups si no existe
        os.makedirs(carpeta_backups, exist_ok=True)
        os.makedirs(ruta_backup, exist_ok=True)
        
        # Copiar carpeta capitulos
        carpeta_capitulos = P()['capitulos']
        if os.path.exists(carpeta_capitulos):
            shutil.copytree(carpeta_capitulos, os.path.join(ruta_backup, 'capitulos'))
        
        # Copiar base de datos
        db_path = P()['database']
        if os.path.exists(db_path):
            shutil.copy2(db_path, os.path.join(ruta_backup, 'database.db'))
        
        # Copiar carpeta estilos
        carpeta_estilos = P()['estilos']
        if os.path.exists(carpeta_estilos):
            shutil.copytree(carpeta_estilos, os.path.join(ruta_backup, 'estilos'))
        
        # Copiar carpeta imagenes
        carpeta_imagenes = P()['imagenes']
        if os.path.exists(carpeta_imagenes):
            shutil.copytree(carpeta_imagenes, os.path.join(ruta_backup, 'imagenes'))
        
        # Copiar carpeta versiones
        carpeta_versiones = P()['versiones']
        if os.path.exists(carpeta_versiones):
            shutil.copytree(carpeta_versiones, os.path.join(ruta_backup, 'versiones'))
        
        # Copiar capitulos_orden.json si existe
        orden_file = os.path.join(project_root, 'capitulos_orden.json')
        if os.path.exists(orden_file):
            shutil.copy2(orden_file, os.path.join(ruta_backup, 'capitulos_orden.json'))
        
        # Copiar libro-base.css si existe
        libro_base = os.path.join(project_root, 'libro-base.css')
        if os.path.exists(libro_base):
            shutil.copy2(libro_base, os.path.join(ruta_backup, 'libro-base.css'))
        
        return jsonify({
            'status': 'success',
            'nombre': nombre_backup,
            'fecha': timestamp
        })
    except Exception as e:
        logger.error(f"Error al crear backup: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/backups/listar')
def listar_backups():
    """Lista todos los backups disponibles"""
    try:
        carpeta_backups = os.path.join(get_project_root(), 'backups')
        
        if not os.path.exists(carpeta_backups):
            return jsonify({'status': 'success', 'backups': []})
        
        backups = []
        for nombre in sorted(os.listdir(carpeta_backups), reverse=True):
            ruta_backup = os.path.join(carpeta_backups, nombre)
            if os.path.isdir(ruta_backup):
                # Obtener información del backup
                stat = os.stat(ruta_backup)
                fecha = datetime.fromtimestamp(stat.st_mtime).strftime('%Y-%m-%d %H:%M:%S')
                tamano = sum(os.path.getsize(os.path.join(dirpath, filename)) 
                            for dirpath, dirnames, filenames in os.walk(ruta_backup) 
                            for filename in filenames)
                
                backups.append({
                    'nombre': nombre,
                    'fecha': fecha,
                    'tamano': tamano
                })
        
        return jsonify({'status': 'success', 'backups': backups})
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/backups/restaurar', methods=['POST'])
def restaurar_backup():
    """Restaura un backup completo del proyecto"""
    try:
        data = request.json
        nombre_backup = data.get('nombre', '')
        
        if not nombre_backup:
            return jsonify({'status': 'error', 'message': 'Nombre de backup requerido'}), 400
        
        # Rutas
        project_root = get_project_root()
        carpeta_backups = os.path.join(project_root, 'backups')
        ruta_backup = os.path.join(carpeta_backups, nombre_backup)
        
        if not os.path.exists(ruta_backup):
            return jsonify({'status': 'error', 'message': 'Backup no encontrado'}), 404
        
        # Crear backup de seguridad antes de restaurar
        timestamp = datetime.now().strftime('%Y-%m-%d-%H-%M-%S')
        nombre_proyecto = get_project_name() or 'proyecto'
        nombre_seguridad = f"{nombre_proyecto}_backup_pre_restore_{timestamp}"
        ruta_seguridad = os.path.join(carpeta_backups, nombre_seguridad)
        os.makedirs(ruta_seguridad, exist_ok=True)
        
        # Backup de seguridad de capitulos
        carpeta_capitulos = P()['capitulos']
        if os.path.exists(carpeta_capitulos):
            shutil.copytree(carpeta_capitulos, os.path.join(ruta_seguridad, 'capitulos'))
        
        # Backup de seguridad de base de datos
        db_path = P()['database']
        if os.path.exists(db_path):
            shutil.copy2(db_path, os.path.join(ruta_seguridad, 'database.db'))
        
        # Backup de seguridad de estilos
        carpeta_estilos = P()['estilos']
        if os.path.exists(carpeta_estilos):
            shutil.copytree(carpeta_estilos, os.path.join(ruta_seguridad, 'estilos'))
        
        # Backup de seguridad de imagenes
        carpeta_imagenes = P()['imagenes']
        if os.path.exists(carpeta_imagenes):
            shutil.copytree(carpeta_imagenes, os.path.join(ruta_seguridad, 'imagenes'))
        
        # Backup de seguridad de versiones
        carpeta_versiones = P()['versiones']
        if os.path.exists(carpeta_versiones):
            shutil.copytree(carpeta_versiones, os.path.join(ruta_seguridad, 'versiones'))
        
        # Backup de seguridad de capitulos_orden.json
        orden_file = os.path.join(project_root, 'capitulos_orden.json')
        if os.path.exists(orden_file):
            shutil.copy2(orden_file, os.path.join(ruta_seguridad, 'capitulos_orden.json'))
        
        # Backup de seguridad de libro-base.css
        libro_base = os.path.join(project_root, 'libro-base.css')
        if os.path.exists(libro_base):
            shutil.copy2(libro_base, os.path.join(ruta_seguridad, 'libro-base.css'))
        
        # Restaurar capitulos
        backup_capitulos = os.path.join(ruta_backup, 'capitulos')
        if os.path.exists(backup_capitulos):
            if os.path.exists(carpeta_capitulos):
                shutil.rmtree(carpeta_capitulos)
            shutil.copytree(backup_capitulos, carpeta_capitulos)
        
        # Restaurar base de datos
        backup_db = os.path.join(ruta_backup, 'database.db')
        if os.path.exists(backup_db):
            if os.path.exists(db_path):
                os.remove(db_path)
            shutil.copy2(backup_db, db_path)
        
        # Restaurar estilos
        backup_estilos = os.path.join(ruta_backup, 'estilos')
        if os.path.exists(backup_estilos):
            if os.path.exists(carpeta_estilos):
                shutil.rmtree(carpeta_estilos)
            shutil.copytree(backup_estilos, carpeta_estilos)
        
        # Restaurar imagenes
        backup_imagenes = os.path.join(ruta_backup, 'imagenes')
        if os.path.exists(backup_imagenes):
            if os.path.exists(carpeta_imagenes):
                shutil.rmtree(carpeta_imagenes)
            shutil.copytree(backup_imagenes, carpeta_imagenes)
        
        # Restaurar versiones
        backup_versiones = os.path.join(ruta_backup, 'versiones')
        if os.path.exists(backup_versiones):
            if os.path.exists(carpeta_versiones):
                shutil.rmtree(carpeta_versiones)
            shutil.copytree(backup_versiones, carpeta_versiones)
        
        # Restaurar capitulos_orden.json
        backup_orden = os.path.join(ruta_backup, 'capitulos_orden.json')
        if os.path.exists(backup_orden):
            shutil.copy2(backup_orden, orden_file)
        elif os.path.exists(orden_file):
            os.remove(orden_file)
        
        # Restaurar libro-base.css
        backup_libro_base = os.path.join(ruta_backup, 'libro-base.css')
        if os.path.exists(backup_libro_base):
            shutil.copy2(backup_libro_base, libro_base)
        elif os.path.exists(libro_base):
            os.remove(libro_base)
        
        return jsonify({
            'status': 'success',
            'message': 'Backup restaurado correctamente',
            'backup_seguridad': nombre_seguridad
        })
    except Exception as e:
        logger.error(f"Error al restaurar backup: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/backups/eliminar', methods=['POST'])
def eliminar_backup():
    """Elimina un backup específico"""
    try:
        data = request.json
        nombre_backup = data.get('nombre', '')
        
        if not nombre_backup:
            return jsonify({'status': 'error', 'message': 'Nombre de backup requerido'}), 400
        
        carpeta_backups = os.path.join(get_project_root(), 'backups')
        ruta_backup = os.path.join(carpeta_backups, nombre_backup)
        
        if not os.path.exists(ruta_backup):
            return jsonify({'status': 'error', 'message': 'Backup no encontrado'}), 404
        
        shutil.rmtree(ruta_backup)
        
        return jsonify({'status': 'success', 'message': 'Backup eliminado'})
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500

# ==================== USUARIOS ====================

@app.route('/api/usuarios/crear', methods=['POST'])
def crear_usuario():
    """Crea un nuevo usuario si no existe"""
    try:
        data = request.json
        nombre = data.get('nombre', '').strip()

        if not nombre:
            return jsonify({'status': 'error', 'message': 'El nombre de usuario es requerido'}), 400

        # Verificar si el usuario ya existe
        usuario_existente = Usuario.query.filter_by(nombre=nombre).first()
        if usuario_existente:
            return jsonify({'status': 'success', 'usuario': usuario_existente.to_dict(), 'mensaje': 'Usuario existente'})

        # Crear nuevo usuario
        nuevo_usuario = Usuario(nombre=nombre)
        db.session.add(nuevo_usuario)
        db.session.commit()

        return jsonify({'status': 'success', 'usuario': nuevo_usuario.to_dict(), 'mensaje': 'Usuario creado'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/usuarios/obtener/<nombre>')
def obtener_usuario(nombre):
    """Obtiene un usuario por nombre"""
    try:
        usuario = Usuario.query.filter_by(nombre=nombre).first()
        if usuario:
            return jsonify({'status': 'success', 'usuario': usuario.to_dict()})
        else:
            return jsonify({'status': 'error', 'message': 'Usuario no encontrado'}), 404
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500

# ==================== NOTAS ====================

@app.route('/api/notas/listar-archivos', methods=['GET'])
def listar_notas_archivos_endpoint():
    """
    Endpoint de prueba: Lista notas desde el sistema de archivos Markdown.
    Usa los mismos parámetros que /api/notas/listar para facilitar comparación.
    """
    try:
        etiquetas_param = request.args.get('etiquetas')
        capitulo_id = request.args.get('capitulo_id', type=int)
        
        # Parsear etiquetas
        if etiquetas_param:
            try:
                etiquetas = json.loads(etiquetas_param)
            except json.JSONDecodeError:
                etiquetas = [etiquetas_param] if etiquetas_param else []
        else:
            etiquetas = []
        
        # Usar sistema de archivos
        notas = listar_notas_archivos(etiquetas=etiquetas, capitulo_id=capitulo_id)
        
        if notas is None:
            return jsonify({
                'status': 'error', 
                'message': 'Sistema de archivos de notas no disponible'
            }), 503
        
        return jsonify({
            'status': 'success',
            'notas': notas,
            'total': len(notas),
            'sistema': 'archivos_markdown'
        })
        
    except Exception as e:
        logger.error(f"Error listando notas desde archivos: {e}")
        return jsonify({'status': 'error', 'message': str(e)}), 500


@app.route('/api/notas/assets/<path:filename>')
def notas_assets(filename):
    """Sirve archivos adjuntos (imágenes) desde el directorio de notas.
    
    Soporta imágenes pegadas en Obsidian que se guardan junto a las notas.
    Ejemplo: /api/notas/assets/968b3840436481a288a398faf3735128.png
    """
    try:
        from flask import send_from_directory
        # Decodificar URL encoding para nombres con espacios
        from urllib.parse import unquote
        decoded_filename = unquote(filename)
        
        # Usar el directorio de notas del storage global
        global notas_storage
        if notas_storage:
            notas_dir = str(notas_storage.notas_dir)
        else:
            # Fallback si no está inicializado
            notas_dir = os.path.join(P()['root'], 'notas')
        
        return send_from_directory(notas_dir, decoded_filename)
    except Exception as e:
        logger.error(f"Error sirviendo asset {filename}: {e}")
        import traceback
        logger.error(traceback.format_exc())
        return jsonify({'status': 'error', 'message': 'Archivo no encontrado'}), 404

@app.route('/api/notas/listar', methods=['GET'])
def listar_notas():
    """Lista todas las notas con filtros opcionales por etiquetas y capítulo"""
    try:
        page = request.args.get('page', 1, type=int)
        per_page = request.args.get('per_page', 50, type=int)
        etiquetas_param = request.args.get('etiquetas')
        capitulo_id = request.args.get('capitulo_id', type=int)
        tipo = request.args.get('tipo')

        # === SISTEMA DE ARCHIVOS MARKDOWN (nuevo) ===
        logger.info(f"Verificando sistema de archivos...")
        usa_archivos = usar_sistema_archivos_notas()
        logger.info(f"usa_archivos = {usa_archivos}")
        
        if usa_archivos:
            logger.info("Usando sistema de archivos Markdown para listar notas")
            # Parsear etiquetas
            if etiquetas_param:
                try:
                    etiquetas_nombres = json.loads(etiquetas_param)
                except json.JSONDecodeError:
                    etiquetas_nombres = [etiquetas_param] if etiquetas_param else []
            else:
                etiquetas_nombres = []
            
            notas = listar_notas_archivos(
                etiquetas=etiquetas_nombres if etiquetas_nombres else None,
                capitulo_id=capitulo_id
            )
            
            return jsonify({
                'status': 'success',
                'notas': notas,
                'total': len(notas),
                'pages': 1,
                'current_page': 1,
                'sistema': 'archivos_markdown'
            })
        else:
            logger.info("Usando sistema de base de datos (fallback) para listar notas")
        
        # === SISTEMA LEGADO (base de datos) ===
        from sqlalchemy import exists

        # Parsear etiquetas si se proporcionan como array JSON
        if etiquetas_param:
            try:
                etiquetas_nombres = json.loads(etiquetas_param)
            except json.JSONDecodeError:
                etiquetas_nombres = [etiquetas_param] if etiquetas_param else []
        else:
            etiquetas_nombres = []

        query = Nota.query

        # Nuevo sistema de filtrado
        if isinstance(etiquetas_nombres, list) and len(etiquetas_nombres) > 0:
            logger.info(f"Filtrando por etiquetas: {etiquetas_nombres}")

            # Caso especial: si "Este capitulo" está en las etiquetas
            if 'Este capitulo' in etiquetas_nombres:
                # Remover "Este capitulo" de la lista
                otras_etiquetas = [e for e in etiquetas_nombres if e != 'Este capitulo']

                # Filtrar por capítulo_id específico usando tabla intermedia NotaCapitulo
                if capitulo_id is not None:
                    query = query.filter(
                        exists().where(
                            (NotaCapitulo.nota_id == Nota.id) &
                            (NotaCapitulo.capitulo_id == capitulo_id)
                        )
                    )
                else:
                    # Si no se proporcionó capitulo_id, notas sin capítulos
                    query = query.filter(~exists().where(
                        NotaCapitulo.nota_id == Nota.id
                    ))

                # Si hay otras etiquetas, aplicar filtro AND con etiquetas
                if len(otras_etiquetas) > 0:
                    etiquetas = Etiqueta.query.filter(Etiqueta.nombre.in_(otras_etiquetas)).all()
                    etiquetas_ids = [e.id for e in etiquetas]

                    # Usar EXISTS para cada etiqueta requerida
                    for etiqueta_id in etiquetas_ids:
                        # La nota debe tener esta etiqueta específica
                        query = query.filter(
                            exists().where(
                                (NotaEtiqueta.nota_id == Nota.id) &
                                (NotaEtiqueta.etiqueta_id == etiqueta_id)
                            )
                        )

                query = query.order_by(Nota.actualizada_en.desc())
            else:
                # Filtrar por múltiples etiquetas (AND logic - nota debe tener todas las etiquetas)
                etiquetas = Etiqueta.query.filter(Etiqueta.nombre.in_(etiquetas_nombres)).all()
                etiquetas_ids = [e.id for e in etiquetas]

                # Usar EXISTS para cada etiqueta requerida
                for etiqueta_id in etiquetas_ids:
                    # La nota debe tener esta etiqueta específica
                    query = query.filter(
                        exists().where(
                            (NotaEtiqueta.nota_id == Nota.id) &
                            (NotaEtiqueta.etiqueta_id == etiqueta_id)
                        )
                    )
                
                # NOTA: Solo filtrar por capitulo_id si "Este capitulo" está en etiquetas
                # El frontend solo envía capitulo_id cuando "Este capitulo" está seleccionado
                # Si se envía capitulo_id aquí, es para filtrar por el capítulo actual
                if capitulo_id is not None:
                    query = query.filter(
                        exists().where(
                            (NotaCapitulo.nota_id == Nota.id) &
                            (NotaCapitulo.capitulo_id == capitulo_id)
                        )
                    )
                
                query = query.order_by(Nota.actualizada_en.desc())
        elif capitulo_id is not None:
            # Filtrar solo por capítulo_id sin etiquetas
            logger.info(f"Filtrando por capitulo_id: {capitulo_id}")
            query = query.filter_by(capitulo_id=capitulo_id).order_by(Nota.actualizada_en.desc())
        elif tipo:
            # Casos especiales antiguos para compatibilidad
            logger.info(f"Recibiendo filtro de notas con tipo: {tipo}")
            if tipo == 'general':
                query = query.order_by(Nota.actualizada_en.desc())
            elif tipo == 'capitulo':
                # Filtrar notas vinculadas al capítulo actual (sin capitulo_id específico)
                query = query.filter_by(capitulo_id=None).order_by(Nota.actualizada_en.desc())
            else:
                # Filtrar por etiqueta única si se proporciona un nombre de etiqueta
                etiqueta = Etiqueta.query.filter_by(nombre=tipo).first()
                if etiqueta:
                    query = query.join(NotaEtiqueta).filter(
                        NotaEtiqueta.etiqueta_id == etiqueta.id
                    ).order_by(Nota.actualizada_en.desc())
                else:
                    # Si no es una etiqueta, intentar filtrar por capitulo_id
                    try:
                        capitulo_id = int(tipo)
                        query = query.filter_by(capitulo_id=capitulo_id).order_by(Nota.actualizada_en.desc())
                    except ValueError:
                        query = query.order_by(Nota.actualizada_en.desc())
        else:
            # Sin filtros: devolver todas las notas
            logger.info("Sin filtros aplicados, devolviendo todas las notas")
            query = query.order_by(Nota.actualizada_en.desc())
        
        pagination = query.paginate(page=page, per_page=per_page, error_out=False)
        logger.info(f"Total de notas encontradas: {pagination.total}")
        
        return jsonify({
            'status': 'success',
            'notas': [nota.to_dict() for nota in pagination.items],
            'total': pagination.total,
            'pages': pagination.pages,
            'current_page': page
        })
    except Exception as e:
        logger.error(f"Error al listar notas: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/notas/<int:nota_id>', methods=['GET'])
def obtener_nota(nota_id):
    """Obtiene una nota específica por su ID"""
    global notas_storage, notas_index
    try:
        logger.info(f"[DEBUG obtener_nota] Buscando nota con ID: {nota_id}")
        
        # ESTÁNDAR: Todos los IDs se manejan como números en el sistema
        # nota_id ya viene como número gracias a la ruta <int:nota_id>
        
        # === SISTEMA DE ARCHIVOS MARKDOWN (nuevo) ===
        logger.info(f"Verificando sistema de archivos...")
        
        # Obtener el directorio de notas
        notas_dir = P().get('notas') or os.path.join(P()['root'], 'notas')
        
        # Verificar si existe el directorio de notas
        if not os.path.exists(notas_dir):
            logger.info("Directorio de notas no existe, usando sistema antiguo")
            # Sistema antiguo como fallback
            if notas_index:
                nota = notas_index.obtener(nota_id)
                if nota:
                    return jsonify(_nota_to_dict(nota))
            return jsonify({'status': 'error', 'message': 'Nota no encontrada'}), 404
        
        # Usar el nuevo sistema de archivos Markdown
        if not notas_storage or not notas_index:
            logger.info("Inicializando sistema de notas...")
            inicializar_sistema_notas()
        
        # Cargar el índice si no está cargado
        notas_index.cargar()
        
        # Obtener la nota del índice
        logger.info(f"[DEBUG obtener_nota] Buscando en índice con ID número: {nota_id}")
        nota = notas_index.obtener(nota_id)
        
        if not nota:
            logger.error(f"[DEBUG obtener_nota] Nota no encontrada en índice. IDs disponibles: {list(notas_index.notas.keys()) if notas_index and hasattr(notas_index, 'notas') else 'N/A'}")
            return jsonify({'status': 'error', 'message': 'Nota no encontrada'}), 404
        
        logger.info(f"[DEBUG obtener_nota] Nota encontrada: {nota.get('titulo', 'Sin título')}")
        
        # Convertir a formato completo
        nota_dict = _nota_to_dict(nota)
        
        return jsonify(nota_dict)
        
    except Exception as e:
        logger.error(f"Error al obtener nota: {str(e)}")
        import traceback
        logger.error(f"Traceback: {traceback.format_exc()}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/notas/crear', methods=['POST'])
def crear_nota():
    """Crea una nueva nota"""
    try:
        if not request.json:
            return jsonify({'status': 'error', 'message': 'Datos JSON requeridos'}), 400
        
        data = request.json
        titulo = data.get('titulo', 'Nueva Nota')
        contenido = data.get('contenido', '')
        capitulo_id = data.get('capitulo_id')
        capitulos_ids = data.get('capitulos_ids', [])
        usuario_id = data.get('usuario_id')
        etiquetas_nombres = data.get('etiquetas', [])

        # Validación básica
        if not isinstance(titulo, str) or len(titulo.strip()) == 0:
            return jsonify({'status': 'error', 'message': 'Título requerido'}), 400
        if not isinstance(contenido, str):
            return jsonify({'status': 'error', 'message': 'Contenido debe ser texto'}), 400
        if not isinstance(capitulos_ids, list):
            return jsonify({'status': 'error', 'message': 'capitulos_ids debe ser una lista'}), 400
        if not isinstance(etiquetas_nombres, list):
            return jsonify({'status': 'error', 'message': 'etiquetas debe ser una lista'}), 400

        # === SISTEMA DE ARCHIVOS MARKDOWN ===
        if usar_sistema_archivos_notas():
            logger.info("Creando nota en sistema de archivos Markdown")
            nota_data = {
                'titulo': titulo.strip(),
                'contenido': contenido,
                'etiquetas': etiquetas_nombres,
                'capitulos_ids': capitulos_ids if capitulos_ids else ([capitulo_id] if capitulo_id else [])
            }
            
            resultado = crear_nota_archivo(nota_data)
            if resultado:
                logger.info(f"Nota creada en archivo: {resultado.get('ruta')}")
                # Emitir evento WebSocket
                socketio.emit('nota_creada', resultado)
                return jsonify({'status': 'success', 'nota': resultado})
            else:
                return jsonify({'status': 'error', 'message': 'Error al crear nota en archivo'}), 500
        
        logger.info("Creando nota en sistema de base de datos (fallback)")
        # === SISTEMA LEGADO (base de datos) ===
        if capitulo_id is not None and not isinstance(capitulo_id, int):
            return jsonify({'status': 'error', 'message': 'capitulo_id debe ser entero'}), 400
        if usuario_id is not None and not isinstance(usuario_id, int):
            return jsonify({'status': 'error', 'message': 'usuario_id debe ser entero'}), 400

        nueva_nota = Nota(
            titulo=titulo,
            contenido=contenido,
            capitulo_id=capitulo_id if capitulo_id else None,
            usuario_id=usuario_id
        )
        db.session.add(nueva_nota)
        db.session.commit()

        # Agregar relaciones con capítulos (many-to-many)
        for cap_id in capitulos_ids:
            if isinstance(cap_id, int):
                nota_capitulo = NotaCapitulo(nota_id=nueva_nota.id, capitulo_id=cap_id)
                db.session.add(nota_capitulo)

        # Agregar etiquetas
        for nombre_etiqueta in etiquetas_nombres:
            etiqueta = Etiqueta.query.filter_by(nombre=nombre_etiqueta).first()
            if etiqueta:
                nota_etiqueta = NotaEtiqueta(nota_id=nueva_nota.id, etiqueta_id=etiqueta.id)
                db.session.add(nota_etiqueta)

        db.session.commit()

        socketio.emit('nota_creada', nueva_nota.to_dict())

        return jsonify({'status': 'success', 'nota': nueva_nota.to_dict()})
    except Exception as e:
        db.session.rollback()
        logger.error(f"Error al crear nota: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/notas/guardar', methods=['POST'])
def guardar_nota():
    """Guarda una nota existente"""
    try:
        if not request.json:
            return jsonify({'status': 'error', 'message': 'Datos JSON requeridos'}), 400

        data = request.json
        logger.info(f"[DEBUG guardar_nota] Datos recibidos: {data}")
        
        nota_id = data.get('id')
        titulo = data.get('titulo', '')
        contenido = data.get('contenido', '')
        etiquetas_nombres = data.get('etiquetas', [])
        capitulo_id = data.get('capitulo_id')
        capitulos_ids = data.get('capitulos_ids', [])

        logger.info(f"[DEBUG guardar_nota] Parseado - nota_id: {nota_id}, titulo: {titulo}, etiquetas: {etiquetas_nombres}, capitulos_ids: {capitulos_ids}")

        # Validación básica
        if nota_id is None or not isinstance(nota_id, int):
            return jsonify({'status': 'error', 'message': 'ID de nota requerido y debe ser entero'}), 400
        if not isinstance(titulo, str):
            return jsonify({'status': 'error', 'message': 'Título debe ser texto'}), 400
        if not isinstance(contenido, str):
            return jsonify({'status': 'error', 'message': 'Contenido debe ser texto'}), 400
        if not isinstance(etiquetas_nombres, list):
            return jsonify({'status': 'error', 'message': 'etiquetas debe ser una lista'}), 400
        if capitulo_id is not None and not isinstance(capitulo_id, int):
            return jsonify({'status': 'error', 'message': 'capitulo_id debe ser entero'}), 400
        if not isinstance(capitulos_ids, list):
            return jsonify({'status': 'error', 'message': 'capitulos_ids debe ser una lista'}), 400

        logger.info(f'[DEBUG guardar_nota] Validación exitosa - Guardando nota {nota_id}')

        # === SISTEMA DE ARCHIVOS MARKDOWN ===
        if usar_sistema_archivos_notas():
            nota_data = {
                'id': nota_id,
                'titulo': titulo.strip() if titulo else None,
                'contenido': contenido,
                'etiquetas': etiquetas_nombres,
                'capitulos_ids': capitulos_ids if capitulos_ids else ([capitulo_id] if capitulo_id else [])
            }
            
            resultado = guardar_nota_archivo(nota_id, nota_data)
            if resultado:
                socketio.emit('nota_actualizada', resultado)
                return jsonify({'status': 'success', 'nota': resultado})
            else:
                return jsonify({'status': 'error', 'message': 'Nota no encontrada o error al guardar'}), 404
        
        # === SISTEMA LEGADO (base de datos) ===
        nota = Nota.query.get(nota_id)
        if not nota:
            return jsonify({'status': 'error', 'message': 'Nota no encontrada'}), 404

        # Solo actualizar si el título no está vacío
        if titulo and titulo.strip():
            nota.titulo = titulo.strip()
        # Si el título está vacío, mantener el existente
        elif nota.titulo:
            logger.warning(f'Intento de guardar nota {nota_id} con título vacío, manteniendo título existente: {nota.titulo}')
        
        nota.contenido = contenido
        nota.capitulo_id = capitulo_id if capitulo_id else None

        # Eliminar relaciones con capítulos existentes
        NotaCapitulo.query.filter_by(nota_id=nota_id).delete()

        # Agregar nuevas relaciones con capítulos
        for cap_id in capitulos_ids:
            if isinstance(cap_id, int):
                nota_capitulo = NotaCapitulo(nota_id=nota_id, capitulo_id=cap_id)
                db.session.add(nota_capitulo)

        # Eliminar etiquetas existentes
        NotaEtiqueta.query.filter_by(nota_id=nota_id).delete()

        # Agregar nuevas etiquetas
        for nombre_etiqueta in etiquetas_nombres:
            etiqueta = Etiqueta.query.filter_by(nombre=nombre_etiqueta).first()
            if etiqueta:
                nota_etiqueta = NotaEtiqueta(nota_id=nota_id, etiqueta_id=etiqueta.id)
                db.session.add(nota_etiqueta)

        db.session.commit()

        socketio.emit('nota_actualizada', nota.to_dict())
        return jsonify({'status': 'success', 'nota': nota.to_dict()})
    except Exception as e:
        db.session.rollback()
        logger.error(f"Error al guardar nota: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/notas/eliminar', methods=['POST'])
def eliminar_nota():
    """Elimina una nota"""
    try:
        data = request.json
        nota_id = data.get('id')
        
        logger.info(f"[DEBUG eliminar_nota] Intentando eliminar nota ID: {nota_id} (tipo: {type(nota_id)})")
        
        # ESTÁNDAR: Todos los IDs se manejan como números en el sistema
        # Convertir a número si viene como string del frontend
        if isinstance(nota_id, str):
            try:
                nota_id = int(nota_id)
            except ValueError:
                return jsonify({'status': 'error', 'message': 'ID de nota inválido'}), 400

        # === SISTEMA DE ARCHIVOS MARKDOWN ===
        if usar_sistema_archivos_notas():
            nota = notas_index.obtener(nota_id)
            logger.info(f"[DEBUG eliminar_nota] Nota encontrada en índice: {nota is not None}")
            
            if not nota:
                # Nota no está en el índice, intentar eliminar del índice por si acaso
                logger.info(f"[DEBUG eliminar_nota] Eliminando del índice (no encontrada)")
                notas_index.eliminar(nota_id)
                # No emitir evento para evitar doble recarga en el cliente
                return jsonify({'status': 'success'})
            
            logger.info(f"[DEBUG eliminar_nota] Ruta de la nota: {nota.get('ruta')}")
            
            # Intentar eliminar el archivo
            exito = notas_storage.eliminar_nota(nota['ruta'])
            logger.info(f"[DEBUG eliminar_nota] Archivo eliminado: {exito}")
            
            # Siempre eliminar del índice, incluso si el archivo no existía
            notas_index.eliminar(nota_id)
            logger.info(f"[DEBUG eliminar_nota] Nota eliminada del índice")
            
            # No emitir evento para evitar doble recarga en el cliente
            return jsonify({'status': 'success'})
        
        # === SISTEMA LEGADO (base de datos) ===
        nota = Nota.query.get(nota_id)
        if not nota:
            return jsonify({'status': 'error', 'message': 'Nota no encontrada'}), 404

        # Guardar nombre del usuario antes de eliminar
        usuario_nombre = nota.usuario.nombre if nota.usuario else None

        # Eliminar relaciones de etiquetas
        NotaEtiqueta.query.filter_by(nota_id=nota_id).delete()

        # Eliminar nota
        db.session.delete(nota)
        db.session.commit()

        socketio.emit('nota_eliminada', {
            'id': nota_id,
            'usuario_nombre': usuario_nombre
        })
        return jsonify({'status': 'success'})
    except Exception as e:
        db.session.rollback()
        logger.error(f"Error al eliminar nota: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/notas/buscar')
def buscar_notas():
    """Busca notas por contenido"""
    try:
        query = request.args.get('q', '').lower()

        if not query:
            return jsonify({'status': 'success', 'resultados': []})

        resultados = Nota.query.filter(
            (Nota.titulo.ilike(f'%{query}%')) | (Nota.contenido.ilike(f'%{query}%'))
        ).order_by(Nota.actualizada_en.desc()).all()

        return jsonify({'status': 'success', 'resultados': [nota.to_dict() for nota in resultados]})
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500

# ==================== ETIQUETAS ====================

@app.route('/api/etiquetas/listar')
def listar_etiquetas():
    """Lista todas las etiquetas con contador de notas"""
    try:
        # Primero intentar usar sistema de archivos (nuevo sistema Markdown)
        if usar_sistema_archivos_notas():
            # Obtener etiquetas desde el índice de archivos
            notas_index.cargar()
            etiquetas_archivos = notas_index.obtener_todas_las_etiquetas(incluir_predeterminadas=True)
            
            # Formatear para compatibilidad con frontend
            etiquetas_con_contador = []
            for etiqueta in etiquetas_archivos:
                etiquetas_con_contador.append({
                    'id': etiqueta['nombre'],  # Usar nombre como ID para archivos
                    'nombre': etiqueta['nombre'],
                    'color': etiqueta.get('color', '#6366f1'),
                    'protegida': etiqueta.get('protegida', False),
                    'contador': etiqueta.get('contador', 0)
                })
            
            return jsonify({'status': 'success', 'etiquetas': etiquetas_con_contador})
        
        # Fallback: sistema legacy de base de datos
        etiquetas = Etiqueta.query.order_by(Etiqueta.nombre).all()
        etiquetas_con_contador = []
        for etiqueta in etiquetas:
            etiqueta_dict = etiqueta.to_dict()
            # Contar notas con esta etiqueta
            contador = NotaEtiqueta.query.filter_by(etiqueta_id=etiqueta.id).count()
            etiqueta_dict['contador'] = contador
            etiquetas_con_contador.append(etiqueta_dict)
        return jsonify({'status': 'success', 'etiquetas': etiquetas_con_contador})
    except Exception as e:
        logger.error(f"Error listando etiquetas: {e}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/etiquetas/crear', methods=['POST'])
def crear_etiqueta():
    """Crea una nueva etiqueta"""
    try:
        data = request.json
        nombre = data.get('nombre', '').strip()
        color = data.get('color', '#6366f1')

        if not nombre:
            return jsonify({'status': 'error', 'message': 'El nombre es requerido'}), 400

        # En sistema de archivos: las etiquetas son virtuales, se "crean" al usarlas
        if usar_sistema_archivos_notas():
            # Verificar si ya existe en las etiquetas predeterminadas o en el índice
            notas_index.cargar()
            etiquetas_existentes = notas_index.obtener_todas_las_etiquetas(incluir_predeterminadas=True)
            nombres_existentes = [e['nombre'].lower() for e in etiquetas_existentes]
            
            if nombre.lower() in nombres_existentes:
                return jsonify({'status': 'error', 'message': 'La etiqueta ya existe'}), 400
            
            # Persistir la etiqueta en el índice (aunque no tenga notas)
            notas_index.agregar_etiqueta(nombre, color, False)
            
            # En sistema de archivos, la etiqueta se crea virtualmente
            # Se volverá real cuando se asigne a una nota
            etiqueta_virtual = {
                'id': nombre,
                'nombre': nombre,
                'color': color,
                'protegida': False,
                'contador': 0
            }
            
            socketio.emit('etiqueta_creada', etiqueta_virtual)
            return jsonify({'status': 'success', 'etiqueta': etiqueta_virtual})

        # Verificar si ya existe (sistema legacy)
        if Etiqueta.query.filter_by(nombre=nombre).first():
            return jsonify({'status': 'error', 'message': 'La etiqueta ya existe'}), 400

        nueva_etiqueta = Etiqueta(nombre=nombre, color=color)
        db.session.add(nueva_etiqueta)
        db.session.commit()

        socketio.emit('etiqueta_creada', nueva_etiqueta.to_dict())
        return jsonify({'status': 'success', 'etiqueta': nueva_etiqueta.to_dict()})
    except Exception as e:
        db.session.rollback()
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/etiquetas/guardar', methods=['POST'])
def guardar_etiqueta():
    """Guarda una etiqueta existente"""
    try:
        data = request.json
        etiqueta_id = data.get('id')
        nombre = data.get('nombre', '').strip()
        color = data.get('color', '#6366f1')

        # En sistema de archivos: las etiquetas son virtuales, solo se puede cambiar el color
        if usar_sistema_archivos_notas():
            # En archivos, el nombre ES el ID, no se puede cambiar
            # Solo actualizamos el color en la respuesta virtual
            etiqueta_virtual = {
                'id': etiqueta_id,
                'nombre': etiqueta_id,  # Nombre no cambia en sistema de archivos
                'color': color,
                'protegida': False,
                'contador': 0  # Se actualizará en el próximo listado
            }
            
            socketio.emit('etiqueta_actualizada', etiqueta_virtual)
            return jsonify({'status': 'success', 'etiqueta': etiqueta_virtual})

        etiqueta = Etiqueta.query.get(etiqueta_id)
        if not etiqueta:
            return jsonify({'status': 'error', 'message': 'Etiqueta no encontrada'}), 404

        # Prevenir edición de etiquetas protegidas
        if etiqueta.protegida:
            return jsonify({'status': 'error', 'message': 'No se puede editar una etiqueta protegida'}), 403

        etiqueta.nombre = nombre
        etiqueta.color = color
        db.session.commit()

        socketio.emit('etiqueta_actualizada', etiqueta.to_dict())
        return jsonify({'status': 'success', 'etiqueta': etiqueta.to_dict()})
    except Exception as e:
        db.session.rollback()
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/etiquetas/eliminar', methods=['POST'])
def eliminar_etiqueta():
    """Elimina una etiqueta"""
    try:
        data = request.json
        etiqueta_id = data.get('id')

        # En sistema de archivos: las etiquetas se "eliminan" cuando ninguna nota las usa
        # Aquí solo emitimos el evento, el reindexado real se hace automáticamente
        if usar_sistema_archivos_notas():
            # Verificar si es una etiqueta protegida (case-insensitive)
            ETIQUETAS_PROTEGIDAS = ['Generales', 'Este capitulo']
            nombre_check = etiqueta_id.strip().lower().capitalize()
            if nombre_check in ETIQUETAS_PROTEGIDAS:
                return jsonify({'status': 'error', 'message': 'No se puede eliminar una etiqueta protegida'}), 400
            
            # Cargar índice y eliminar de etiquetas vacías si existe
            notas_index.cargar()
            nombre_normalizado = etiqueta_id.strip().lower().capitalize()
            if nombre_normalizado in notas_index.etiquetas_vacias:
                del notas_index.etiquetas_vacias[nombre_normalizado]
                notas_index._guardar_cache()
            
            socketio.emit('etiqueta_eliminada', {'id': etiqueta_id})
            return jsonify({'status': 'success'})

        etiqueta = Etiqueta.query.get(etiqueta_id)
        if not etiqueta:
            return jsonify({'status': 'error', 'message': 'Etiqueta no encontrada'}), 404

        # Prevenir eliminación de etiquetas protegidas
        if etiqueta.protegida:
            return jsonify({'status': 'error', 'message': 'No se puede eliminar una etiqueta protegida'}), 403

        db.session.delete(etiqueta)
        db.session.commit()

        socketio.emit('etiqueta_eliminada', {'id': etiqueta_id})
        return jsonify({'status': 'success'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'status': 'error', 'message': str(e)}), 500

# ==================== ESTILOS CSS PRESETS ====================

def get_presets_file():
    """Ruta al archivo de configuración de presets"""
    return os.path.join(P()['estilos'], '_presets.json')

def ensure_presets_config():
    """Asegura que exista el archivo de configuración de presets"""
    presets_file = get_presets_file()
    if not os.path.exists(presets_file):
        default_config = {
            "presets": [
                {
                    "id": "default",
                    "nombre": "Estilo Predeterminado",
                    "descripcion": "Estilos básicos para novelas",
                    "activo": True
                }
            ],
            "preset_activo": "default"
        }
        with open(presets_file, 'w', encoding='utf-8') as f:
            json.dump(default_config, f, ensure_ascii=False, indent=2)
    return presets_file

@app.route('/api/estilos/presets')
def listar_presets():
    """Lista todos los presets disponibles"""
    ensure_presets_config()
    presets_file = get_presets_file()
    
    with open(presets_file, 'r', encoding='utf-8') as f:
        config = json.load(f)
    
    return jsonify({'status': 'success', 'presets': config['presets'], 'activo': config.get('preset_activo')})

@app.route('/api/estilos/preset/<preset_id>/estilos')
def listar_estilos_preset(preset_id):
    """Lista todos los estilos CSS de un preset"""
    preset_dir = os.path.join(P()['estilos'], preset_id)
    
    if not os.path.exists(preset_dir):
        return jsonify({'status': 'error', 'message': 'Preset no encontrado'}), 404
    
    estilos = []
    for f in sorted(os.listdir(preset_dir)):
        if f.endswith('.css'):
            css_path = os.path.join(preset_dir, f)
            with open(css_path, 'r', encoding='utf-8') as file:
                content = file.read()
                # Extraer el nombre de la clase del selector CSS
                import re
                match = re.search(r'\.([a-zA-Z0-9_-]+)\s*\{', content)
                clase = match.group(1) if match else f[:-4]
                # Extraer comentario como descripción
                desc_match = re.search(r'/\*\s*(.*?)\s*\*/', content)
                descripcion = desc_match.group(1) if desc_match else f[:-4]
                
                estilos.append({
                    'archivo': f,
                    'clase': clase,
                    'descripcion': descripcion,
                    'contenido': content
                })
    
    return jsonify({'status': 'success', 'estilos': estilos, 'preset_id': preset_id})

@app.route('/api/estilos/preset/<preset_id>/css')
def obtener_css_preset(preset_id):
    """Obtiene todo el CSS combinado de un preset (para exportación)"""
    preset_dir = os.path.join(P()['estilos'], preset_id)
    
    if not os.path.exists(preset_dir):
        return jsonify({'status': 'error', 'message': 'Preset no encontrado'}), 404
    
    css_content = ""
    for filename in sorted(os.listdir(preset_dir)):
        if filename.endswith('.css'):
            filepath = os.path.join(preset_dir, filename)
            try:
                with open(filepath, 'r', encoding='utf-8') as f:
                    css_content += f.read() + "\n"
            except Exception as e:
                print(f"Error al leer {filename}: {e}")
    
    return jsonify({'status': 'success', 'css': css_content})

@app.route('/api/estilos/preset/<preset_id>/estilo/<archivo>')
def obtener_estilo_individual(preset_id, archivo):
    """Obtiene el contenido de un archivo CSS individual de un preset"""
    preset_dir = os.path.join(P()['estilos'], preset_id)
    
    if not os.path.exists(preset_dir):
        return jsonify({'status': 'error', 'message': 'Preset no encontrado'}), 404
    
    # Asegurar que el archivo tenga extensión .css
    if not archivo.endswith('.css'):
        archivo += '.css'
    
    filepath = os.path.join(preset_dir, archivo)
    
    if not os.path.exists(filepath):
        return jsonify({'status': 'error', 'message': 'Archivo de estilo no encontrado'}), 404
    
    try:
        with open(filepath, 'r', encoding='utf-8') as f:
            contenido = f.read()
        
        return jsonify({'status': 'success', 'contenido': contenido})
    except Exception as e:
        return jsonify({'status': 'error', 'message': f'Error al leer archivo: {str(e)}'}), 500

@app.route('/api/estilos/preset/activar', methods=['POST'])
def activar_preset():
    """Activa un preset específico"""
    data = request.json
    preset_id = data.get('preset_id')
    
    if not preset_id:
        return jsonify({'status': 'error', 'message': 'preset_id requerido'}), 400
    
    presets_file = ensure_presets_config()
    with open(presets_file, 'r', encoding='utf-8') as f:
        config = json.load(f)
    
    # Verificar que el preset existe
    preset_exists = any(p['id'] == preset_id for p in config['presets'])
    if not preset_exists:
        return jsonify({'status': 'error', 'message': 'Preset no encontrado'}), 404
    
    config['preset_activo'] = preset_id
    
    with open(presets_file, 'w', encoding='utf-8') as f:
        json.dump(config, f, ensure_ascii=False, indent=2)
    
    return jsonify({'status': 'success', 'preset_activo': preset_id})

@app.route('/api/estilos/preset/crear', methods=['POST'])
def crear_preset():
    """Crea un nuevo preset"""
    data = request.json
    nombre = data.get('nombre', 'Nuevo Preset')
    descripcion = data.get('descripcion', '')
    
    preset_id = nombre.lower().replace(' ', '-').replace('á', 'a').replace('é', 'e').replace('í', 'i').replace('ó', 'o').replace('ú', 'u')
    preset_id = re.sub(r'[^a-z0-9-]', '', preset_id)
    
    presets_file = ensure_presets_config()
    with open(presets_file, 'r', encoding='utf-8') as f:
        config = json.load(f)
    
    # Verificar que no exista
    if any(p['id'] == preset_id for p in config['presets']):
        return jsonify({'status': 'error', 'message': 'Ya existe un preset con ese ID'}), 400
    
    # Crear carpeta del preset
    preset_dir = os.path.join(P()['estilos'], preset_id)
    os.makedirs(preset_dir, exist_ok=True)
    
    # Agregar a la configuración
    config['presets'].append({
        'id': preset_id,
        'nombre': nombre,
        'descripcion': descripcion,
        'activo': False
    })
    
    with open(presets_file, 'w', encoding='utf-8') as f:
        json.dump(config, f, ensure_ascii=False, indent=2)
    
    return jsonify({'status': 'success', 'preset_id': preset_id})

@app.route('/api/estilos/preset/eliminar', methods=['POST'])
def eliminar_preset():
    """Elimina un preset (no el default)"""
    data = request.json
    preset_id = data.get('preset_id')
    
    if not preset_id:
        return jsonify({'status': 'error', 'message': 'preset_id requerido'}), 400
    
    if preset_id == 'default':
        return jsonify({'status': 'error', 'message': 'No se puede eliminar el preset default'}), 400
    
    presets_file = ensure_presets_config()
    with open(presets_file, 'r', encoding='utf-8') as f:
        config = json.load(f)
    
    # Eliminar de la configuración
    config['presets'] = [p for p in config['presets'] if p['id'] != preset_id]
    
    # Si era el activo, cambiar a default
    if config.get('preset_activo') == preset_id:
        config['preset_activo'] = 'default'
    
    with open(presets_file, 'w', encoding='utf-8') as f:
        json.dump(config, f, ensure_ascii=False, indent=2)
    
    # Eliminar carpeta
    preset_dir = os.path.join(P()['estilos'], preset_id)
    if os.path.exists(preset_dir):
        shutil.rmtree(preset_dir)
    
    return jsonify({'status': 'success'})

@app.route('/api/estilos/preset/<preset_id>/estilo/crear', methods=['POST'])
def crear_estilo_css(preset_id):
    """Crea un nuevo archivo CSS en un preset"""
    data = request.json
    archivo = data.get('archivo')
    clase = data.get('clase')
    contenido = data.get('contenido')
    
    if not archivo or not clase or not contenido:
        return jsonify({'status': 'error', 'message': 'archivo, clase y contenido requeridos'}), 400
    
    if not archivo.endswith('.css'):
        archivo += '.css'
    
    preset_dir = os.path.join(P()['estilos'], preset_id)
    if not os.path.exists(preset_dir):
        return jsonify({'status': 'error', 'message': 'Preset no encontrado'}), 404
    
    css_path = os.path.join(preset_dir, archivo)
    
    # Verificar si el archivo ya existe
    if os.path.exists(css_path):
        return jsonify({'status': 'error', 'message': 'El estilo ya existe'}), 409
    
    # Crear el archivo CSS
    with open(css_path, 'w', encoding='utf-8') as f:
        f.write(contenido)
    
    # También crear el archivo JSON de metadatos si no existe
    json_path = os.path.join(preset_dir, archivo.replace('.css', '.json'))
    if not os.path.exists(json_path):
        metadata = {
            'clase': clase,
            'descripcion': clase.replace('-', ' ').title(),
            'archivo': archivo
        }
        with open(json_path, 'w', encoding='utf-8') as f:
            json.dump(metadata, f, ensure_ascii=False, indent=2)
    
    return jsonify({'status': 'success', 'archivo': archivo, 'clase': clase})

@app.route('/api/estilos/preset/<preset_id>/estilo/guardar', methods=['POST'])
def guardar_estilo_css(preset_id):
    """Guarda o actualiza un archivo CSS en un preset"""
    data = request.json
    archivo = data.get('archivo')
    contenido = data.get('contenido')
    
    if not archivo or not contenido:
        return jsonify({'status': 'error', 'message': 'archivo y contenido requeridos'}), 400
    
    if not archivo.endswith('.css'):
        archivo += '.css'
    
    preset_dir = os.path.join(P()['estilos'], preset_id)
    if not os.path.exists(preset_dir):
        return jsonify({'status': 'error', 'message': 'Preset no encontrado'}), 404
    
    css_path = os.path.join(preset_dir, archivo)
    with open(css_path, 'w', encoding='utf-8') as f:
        f.write(contenido)
    
    return jsonify({'status': 'success'})

@app.route('/api/estilos/preset/<preset_id>/estilo/eliminar', methods=['POST'])
def eliminar_estilo_css(preset_id):
    """Elimina un archivo CSS de un preset"""
    data = request.json
    archivo = data.get('archivo')
    
    if not archivo:
        return jsonify({'status': 'error', 'message': 'archivo requerido'}), 400
    
    preset_dir = os.path.join(P()['estilos'], preset_id)
    if not os.path.exists(preset_dir):
        return jsonify({'status': 'error', 'message': 'Preset no encontrado'}), 404
    
    css_path = os.path.join(preset_dir, archivo)
    if os.path.exists(css_path):
        os.remove(css_path)
    
    return jsonify({'status': 'success'})

# ==================== COMENTARIOS ====================

@app.route('/api/comentarios/listar/<path:capitulo_ruta>')
def listar_comentarios(capitulo_ruta):
    """Lista todos los comentarios de un capítulo con paginación"""
    try:
        page = request.args.get('page', 1, type=int)
        per_page = request.args.get('per_page', 50, type=int)
        
        query = Comentario.query.filter_by(vinculo_capitulo=capitulo_ruta).order_by(Comentario.posicion_inicio.asc())
        pagination = query.paginate(page=page, per_page=per_page, error_out=False)
        
        return jsonify({
            'status': 'success',
            'comentarios': [comentario.to_dict() for comentario in pagination.items],
            'total': pagination.total,
            'pages': pagination.pages,
            'current_page': page
        })
    except Exception as e:
        logger.error(f"Error al listar comentarios: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/comentarios/crear', methods=['POST'])
def crear_comentario():
    """Crea un nuevo comentario"""
    try:
        data = request.json
        texto_original = data.get('texto_original', data.get('textoOriginal', ''))
        comentario = data.get('comentario', '')
        posicion_inicio = data.get('posicion_inicio', data.get('posicionInicio', 0))
        posicion_fin = data.get('posicion_fin', data.get('posicionFin', 0))
        vinculo_capitulo = data.get('vinculo_capitulo', data.get('vinculoCapitulo', ''))
        autor = data.get('autor', 'Usuario')
        usuario_id = data.get('usuario_id')
        marcador_id = data.get('marcador_id', data.get('marcadorId', None))

        nuevo_comentario = Comentario(
            texto_original=texto_original,
            comentario=comentario,
            posicion_inicio=posicion_inicio,
            posicion_fin=posicion_fin,
            vinculo_capitulo=vinculo_capitulo,
            autor=autor,
            usuario_id=usuario_id,
            marcador_id=marcador_id
        )
        db.session.add(nuevo_comentario)
        db.session.commit()

        socketio.emit('comentario_creado', nuevo_comentario.to_dict())
        return jsonify({'status': 'success', 'id': nuevo_comentario.id})
    except Exception as e:
        db.session.rollback()
        logger.error(f"Error al crear comentario: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/comentarios/actualizar', methods=['POST'])
def actualizar_comentario():
    """Actualiza un comentario existente"""
    try:
        data = request.json
        id = data.get('id')
        comentario = data.get('comentario')
        estado = data.get('estado')

        comentario_obj = Comentario.query.get(id)
        if not comentario_obj:
            return jsonify({'status': 'error', 'message': 'Comentario no encontrado'}), 404

        if comentario:
            comentario_obj.comentario = comentario

        if estado:
            comentario_obj.estado = estado

        db.session.commit()

        socketio.emit('comentario_actualizado', comentario_obj.to_dict())
        return jsonify({'status': 'success'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/comentarios/eliminar', methods=['POST'])
def eliminar_comentario():
    """Elimina un comentario"""
    try:
        data = request.json
        id = data.get('id')

        comentario_obj = Comentario.query.get(id)
        if not comentario_obj:
            return jsonify({'status': 'error', 'message': 'Comentario no encontrado'}), 404

        # Capturar datos antes de eliminar
        vinculo_capitulo = comentario_obj.vinculo_capitulo
        usuario_nombre = None
        try:
            usuario_nombre = comentario_obj.usuario.nombre if comentario_obj.usuario else None
        except:
            pass

        db.session.delete(comentario_obj)
        db.session.commit()

        socketio.emit('comentario_eliminado', {
            'id': id,
            'vinculo_capitulo': vinculo_capitulo,
            'usuario_nombre': usuario_nombre
        })
        return jsonify({'status': 'success'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'status': 'error', 'message': str(e)}), 500

# ==================== METADATOS Y CONFIGURACIÓN ====================

@app.route('/api/metadata/obtener')
def obtener_metadata():
    """Obtiene los metadatos del libro"""
    try:
        metadata = Metadatos.query.first()
        if metadata:
            return jsonify({'status': 'success', 'metadata': metadata.to_dict()})
        else:
            # Crear metadatos por defecto si no existen
            nuevo_metadata = Metadatos(
                titulo='Mi Novela',
                autor='',
                sinopsis='',
                idioma='es',
                derechos=''
            )
            db.session.add(nuevo_metadata)
            db.session.commit()
            return jsonify({'status': 'success', 'metadata': nuevo_metadata.to_dict()})
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/metadata/guardar', methods=['POST'])
def guardar_metadata():
    """Guarda los metadatos del libro"""
    try:
        data = request.json
        metadata = Metadatos.query.first()
        
        if metadata:
            metadata.titulo = data.get('titulo', '')
            metadata.autor = data.get('autor', '')
            metadata.sinopsis = data.get('sinopsis', '')
            metadata.idioma = data.get('idioma', 'es')
            metadata.derechos = data.get('derechos', '')
        else:
            metadata = Metadatos(
                titulo=data.get('titulo', 'Mi Novela'),
                autor=data.get('autor', ''),
                sinopsis=data.get('sinopsis', ''),
                idioma=data.get('idioma', 'es'),
                derechos=data.get('derechos', '')
            )
            db.session.add(metadata)
        
        db.session.commit()
        socketio.emit('metadata_actualizada', data)
        return jsonify({'status': 'success'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/configuracion/obtener')
def obtener_configuracion():
    """Obtiene la configuración de la aplicación"""
    try:
        # Obtener configuración desde la base de datos
        configs = Configuracion.query.all()
        settings = {}
        
        for config in configs:
            try:
                settings[config.clave] = json.loads(config.valor)
            except:
                settings[config.clave] = config.valor
        
        # Obtener presets de temas
        presets = {}
        tema_presets = TemaPreset.query.all()
        for preset in tema_presets:
            try:
                presets[preset.nombre] = json.loads(preset.colores)
            except:
                pass
        
        # Si no hay presets, crear los por defecto
        if not presets:
            default_presets = {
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
            }
            for nombre, colores in default_presets.items():
                nuevo_preset = TemaPreset(nombre=nombre, colores=json.dumps(colores))
                db.session.add(nuevo_preset)
            db.session.commit()
            presets = default_presets
        
        settings['presets'] = presets
        
        # Valores por defecto si no existen
        if 'tema' not in settings:
            settings['tema'] = 'claro'
        if 'customTheme' not in settings:
            settings['customTheme'] = {}
        if 'autoSaveInterval' not in settings:
            settings['autoSaveInterval'] = 30
        if 'maxVersions' not in settings:
            settings['maxVersions'] = 10
        
        return jsonify({'status': 'success', 'configuracion': settings})
    except Exception as e:
        logger.error(f"Error al obtener configuración: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/configuracion/guardar', methods=['POST'])
def guardar_configuracion():
    """Guarda la configuración de la aplicación"""
    try:
        data = request.json
        
        # Guardar configuración general
        for clave, valor in data.items():
            if clave == 'presets':
                continue  # Los presets se manejan por separado
            
            config = Configuracion.query.filter_by(clave=clave).first()
            valor_json = json.dumps(valor) if isinstance(valor, (dict, list)) else valor
            
            if config:
                config.valor = valor_json
            else:
                config = Configuracion(clave=clave, valor=valor_json)
                db.session.add(config)
        
        db.session.commit()
        socketio.emit('configuracion_actualizada', data)
        return jsonify({'status': 'success'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/configuracion/tema/guardar', methods=['POST'])
def guardar_tema():
    """Guarda un tema personalizado"""
    try:
        data = request.json
        nombre = data.get('nombre', 'Mi Tema')
        colores = data.get('colores', {})

        # Guardar como preset
        preset = TemaPreset.query.filter_by(nombre=nombre).first()
        colores_json = json.dumps(colores)
        
        if preset:
            preset.colores = colores_json
        else:
            preset = TemaPreset(nombre=nombre, colores=colores_json)
            db.session.add(preset)
        
        # Actualizar customTheme
        config = Configuracion.query.filter_by(clave='customTheme').first()
        if config:
            config.valor = colores_json
        else:
            config = Configuracion(clave='customTheme', valor=colores_json)
            db.session.add(config)
        
        db.session.commit()
        socketio.emit('tema_actualizado', {'nombre': nombre, 'colores': colores})
        return jsonify({'status': 'success'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/configuracion/tema/eliminar', methods=['POST'])
def eliminar_tema():
    """Elimina un tema personalizado"""
    try:
        data = request.json
        print(f"🔍 Datos recibidos en eliminar_tema: {data}")
        nombre = data.get('nombre', '')
        print(f"🔍 Nombre del tema a eliminar: '{nombre}'")

        # Temas predefinidos que no se pueden eliminar
        temas_predefinidos = ['claro', 'oscuro']

        if not nombre:
            print("❌ Error: Nombre vacío")
            return jsonify({'status': 'error', 'message': 'Nombre del tema es requerido'}), 400

        if nombre in temas_predefinidos:
            print(f"❌ Error: Intento eliminar tema predefinido '{nombre}'")
            print(f"❌ Lista de temas predefinidos: {temas_predefinidos}")
            print(f"❌ ¿'{nombre}' está en lista? {nombre in temas_predefinidos}")
            print(f"❌ Tipo de nombre: {type(nombre)}, Longitud: {len(nombre)}")
            return jsonify({'status': 'error', 'message': 'No se pueden eliminar los temas predefinidos'}), 400

        preset = TemaPreset.query.filter_by(nombre=nombre).first()
        if preset:
            print(f"✅ Tema '{nombre}' encontrado, eliminando...")
            db.session.delete(preset)
            db.session.commit()
            socketio.emit('tema_eliminado', {'nombre': nombre})
            print(f"✅ Tema '{nombre}' eliminado exitosamente")
            return jsonify({'status': 'success'})
        else:
            print(f"❌ Error: Tema '{nombre}' no encontrado en base de datos")
            return jsonify({'status': 'error', 'message': f'El tema "{nombre}" no existe'}), 404
    except Exception as e:
        print(f"❌ Error excepción en eliminar_tema: {str(e)}")
        db.session.rollback()
        return jsonify({'status': 'error', 'message': str(e)}), 500

# ==================== EXPORTACIÓN ====================
# Nota: exportar capítulos en un solo volúmen (p. ej. un único HTML/PDF) es mejora prevista; por ahora se mantienen formatos actuales.

@app.route('/api/exportar/lista')
def listar_exports():
    """Lista los archivos exportados"""
    if not os.path.exists(EXPORTS_DIR):
        os.makedirs(EXPORTS_DIR)

    exports = []
    for f in sorted(os.listdir(EXPORTS_DIR), reverse=True):
        full_path = os.path.join(EXPORTS_DIR, f)
        exports.append({
            'nombre': f,
            'fecha': datetime.fromtimestamp(os.path.getmtime(full_path)).strftime('%Y-%m-%d %H:%M'),
            'tamano': os.path.getsize(full_path)
        })
    return jsonify({'status': 'success', 'exports': exports})

@app.route('/api/capitulos/todos')
def listar_todos_capitulos():
    """Lista todos los capítulos del proyecto para exportar"""
    capitulos = []

    for root, dirs, files in os.walk(P()['capitulos']):
        for file in sorted(files, key=str.lower):
            if file.endswith('.html'):
                full_path = os.path.join(root, file)
                relative_path = os.path.relpath(full_path, P()['capitulos']).replace(os.sep, '/')

                # Extraer nombre para mostrar
                name = file.replace('.html', '')

                capitulos.append({
                    'ruta': relative_path,
                    'nombre': name,
                    'fecha': datetime.fromtimestamp(os.path.getmtime(full_path)).strftime('%Y-%m-%d %H:%M')
                })

    return jsonify({'status': 'success', 'capitulos': capitulos})

@app.route('/api/capitulos/lista-db')
def listar_capitulos_db():
    """Lista todos los capítulos desde la base de datos con sus IDs (solo los que tienen archivo)"""
    try:
        capitulos = Capitulo.query.order_by(Capitulo.orden).all()
        capitulos_validos = []

        for cap in capitulos:
            # Verificar si el archivo existe en el sistema de archivos
            ruta_archivo = os.path.join(P()['capitulos'], cap.ruta) if cap.ruta else None
            if ruta_archivo and os.path.exists(ruta_archivo):
                capitulos_validos.append({
                    'id': cap.id,
                    'orden': cap.orden,
                    'titulo': cap.titulo,
                    'ruta': cap.ruta
                })

        return jsonify({
            'status': 'success',
            'capitulos': capitulos_validos
        })
    except Exception as e:
        logger.error(f"Error al listar capítulos de DB: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/capitulos/sincronizar', methods=['POST'])
def sincronizar_capitulos():
    """Sincroniza capítulos de la DB con el sistema de archivos"""
    try:
        capitulos = Capitulo.query.order_by(Capitulo.orden).all()
        capitulos_creados = 0

        for capitulo in capitulos:
            # Generar nombre de archivo basado en el orden
            nombre_archivo = f"{capitulo.orden}.html"
            ruta_archivo = os.path.join(P()['capitulos'], nombre_archivo)

            # Verificar si el archivo ya existe
            if not os.path.exists(ruta_archivo):
                # Crear archivo HTML básico
                contenido_html = f"""<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{capitulo.titulo}</title>
</head>
<body>
    <h1>{capitulo.titulo}</h1>
    <p>Contenido del capítulo...</p>
</body>
</html>"""
                with open(ruta_archivo, 'w', encoding='utf-8') as f:
                    f.write(contenido_html)
                capitulos_creados += 1
                logger.info(f"Archivo creado: {nombre_archivo}")

        return jsonify({
            'status': 'success',
            'message': f'{capitulos_creados} capítulo(s) sincronizado(s)',
            'creados': capitulos_creados
        })
    except Exception as e:
        logger.error(f"Error al sincronizar capítulos: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/capitulos/limpiar-huerfanos', methods=['POST'])
def limpiar_capitulos_huerfanos():
    """Elimina registros de capítulos en la DB que no tienen archivo correspondiente"""
    try:
        capitulos = Capitulo.query.all()
        eliminados = 0

        for capitulo in capitulos:
            # Verificar si el archivo existe
            ruta_archivo = os.path.join(P()['capitulos'], capitulo.ruta) if capitulo.ruta else None
            if not ruta_archivo or not os.path.exists(ruta_archivo):
                # Eliminar relaciones con notas
                NotaCapitulo.query.filter_by(capitulo_id=capitulo.id).delete()
                # Eliminar el capítulo
                db.session.delete(capitulo)
                eliminados += 1
                logger.info(f"Registro huérfano eliminado: {capitulo.ruta}")

        db.session.commit()

        return jsonify({
            'status': 'success',
            'message': f'{eliminados} registro(s) huérfano(s) eliminado(s)',
            'eliminados': eliminados
        })
    except Exception as e:
        db.session.rollback()
        logger.error(f"Error al limpiar capítulos huérfanos: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/capitulos/contar-palabras-total')
def contar_palabras_total():
    """Cuenta el total de palabras en todos los capítulos"""
    try:
        total_palabras = 0
        capitulos_dir = P()['capitulos']
        
        # Recorrer todos los archivos HTML en el directorio de capítulos
        for root, dirs, files in os.walk(capitulos_dir):
            for file in files:
                if file.endswith('.html'):
                    file_path = os.path.join(root, file)
                    try:
                        with open(file_path, 'r', encoding='utf-8') as f:
                            content = f.read()
                            # Extraer el contenido del body si existe, si no usar todo el contenido
                            import re
                            body_content = re.search(r'<body[^>]*>(.*?)</body>', content, re.DOTALL | re.IGNORECASE)
                            if body_content:
                                text_content = body_content.group(1)
                            else:
                                # Si no hay body, usar todo el contenido (HTML parcial)
                                text_content = content
                            
                            # Eliminar etiquetas HTML
                            text_content = re.sub(r'<[^>]+>', ' ', text_content)
                            text_content = re.sub(r'\s+', ' ', text_content).strip()
                            
                            # Contar palabras (separadas por espacios)
                            if text_content:
                                words = text_content.split()
                                total_palabras += len(words)
                    except Exception as e:
                        logger.warning(f"No se pudo procesar archivo {file_path}: {str(e)}")
                        continue
        
        return jsonify({'status': 'success', 'total_palabras': total_palabras})
        
    except Exception as e:
        logger.error(f"Error al contar palabras totales: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/capitulos/crear-desde-archivo', methods=['POST'])
def crear_capitulo_desde_archivo():
    """Crea un registro de capítulo en la DB basado en un archivo HTML existente"""
    try:
        data = request.json
        ruta = data.get('ruta', '')

        if not ruta:
            return jsonify({'status': 'error', 'message': 'Ruta requerida'}), 400

        # Verificar si el archivo existe
        ruta_archivo = os.path.join(P()['capitulos'], ruta)
        if not os.path.exists(ruta_archivo):
            return jsonify({'status': 'error', 'message': 'Archivo no encontrado'}), 404

        # Verificar si ya existe un registro con esta ruta
        capitulo_existente = Capitulo.query.filter_by(ruta=ruta).first()
        if capitulo_existente:
            return jsonify({
                'status': 'success',
                'capitulo_id': capitulo_existente.id,
                'message': 'Capítulo ya existe'
            })

        # Extraer el título del nombre del archivo
        nombre_archivo = os.path.basename(ruta)
        titulo = nombre_archivo.replace('.html', '')

        # Obtener el siguiente orden disponible
        ultimo_orden = db.session.query(db.func.max(Capitulo.orden)).scalar()
        nuevo_orden = (ultimo_orden or 0) + 1

        # Crear el capítulo
        nuevo_capitulo = Capitulo(
            orden=nuevo_orden,
            titulo=titulo,
            ruta=ruta,
            estado='borrador'
        )
        db.session.add(nuevo_capitulo)
        db.session.commit()

        logger.info(f"Capítulo creado desde archivo: {ruta} (ID: {nuevo_capitulo.id})")

        return jsonify({
            'status': 'success',
            'capitulo_id': nuevo_capitulo.id,
            'message': 'Capítulo creado exitosamente'
        })
    except Exception as e:
        db.session.rollback()
        logger.error(f"Error al crear capítulo desde archivo: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/exportar/<formato>', methods=['POST'])
def exportar_libro(formato):
    """Exporta el libro en el formato especificado"""
    data = request.json
    capitulos_orden = data.get('ordenCapitulos', [])
    portada_base64 = data.get('portada', '')

    # Obtener metadatos
    with open(P()['metadata'], 'r', encoding='utf-8') as f:
        metadata = json.load(f)

    # Exportar según formato
    if formato == 'txt':
        return exportar_txt(metadata, capitulos_orden)
    elif formato == 'epub':
        return exportar_epub(metadata, capitulos_orden, portada_base64)
    elif formato == 'pdf':
        return exportar_pdf(metadata, capitulos_orden, portada_base64)
    elif formato == 'odt':
        return exportar_odt(metadata, capitulos_orden)
    else:
        return jsonify({'status': 'error', 'message': 'Formato no soportado'}), 400

def exportar_txt(metadata, capitulos_orden):
    """Exporta a texto plano"""
    try:
        from html2text import HTML2Text
    except ImportError:
        return jsonify({'status': 'error', 'message': 'Librería html2text no instalada'}), 500

    h = HTML2Text()
    h.ignore_links = True
    h.ignore_images = True

    texto = f"{metadata.get('titulo', 'Sin Título')}\n"
    texto += f"{'=' * len(metadata.get('titulo', 'Sin Título'))}\n\n"
    texto += f"Por: {metadata.get('autor', 'Anónimo')}\n\n"

    if metadata.get('sinopsis'):
        texto += f"SINOPSIS:\n{metadata.get('sinopsis')}\n\n"
        texto += "-" * 50 + "\n\n"

    for capitulo_path in capitulos_orden:
        full_path = os.path.join(P()['capitulos'], capitulo_path)
        if os.path.exists(full_path):
            with open(full_path, 'r', encoding='utf-8') as f:
                texto += h.handle(f.read())
                texto += "\n\n"

    filename = f"{metadata.get('titulo', 'libro').replace(' ', '_')}.txt"
    filepath = os.path.join(EXPORTS_DIR, filename)

    with open(filepath, 'w', encoding='utf-8') as f:
        f.write(texto)

    return send_file(filepath, as_attachment=True, download_name=filename)

def exportar_epub(metadata, capitulos_orden, portada_base64=None):
    """Exporta a EPUB"""
    try:
        from ebooklib import epub
        from bs4 import BeautifulSoup
    except ImportError:
        return jsonify({'status': 'error', 'message': 'Librerías no instaladas (ebooklib, bs4)'}), 500

    book = epub.EpubBook()

    # Metadatos del libro
    book.set_identifier(f"llw_{datetime.now().strftime('%Y%m%d%H%M%S')}")
    book.set_title(metadata.get('titulo', 'Sin Título'))
    book.set_language(metadata.get('idioma', 'es'))
    book.add_author(metadata.get('autor', 'Anónimo'))

    if metadata.get('sinopsis'):
        book.add_metadata('DC', 'description', metadata.get('sinopsis'))
    if metadata.get('derechos'):
        book.add_metadata('DC', 'rights', metadata.get('derechos'))

    # Agregar portada si existe
    if portada_base64 and portada_base64.startswith('data:image'):
        try:
            import base64
            from io import BytesIO
            from PIL import Image

            # Extraer datos de la imagen
            img_data = portada_base64.split(',')[1]
            img_bytes = base64.b64decode(img_data)
            img = Image.open(BytesIO(img_bytes))

            # Guardar temporalmente
            cover_path = os.path.join(EXPORTS_DIR, 'cover_temp.jpg')
            img.save(cover_path, 'JPEG')

            with open(cover_path, 'rb') as cover_file:
                book.set_cover('cover.jpg', cover_file.read())

            os.remove(cover_path)
        except Exception as e:
            logger.error(f"Error al agregar portada: {e}")

    # Crear capítulos EPUB
    capitulos_epub = []
    libro_items = []

    # Agregar CSS para estilos desde el preset activo
    css_content = ''
    presets_file = get_presets_file()
    if os.path.exists(presets_file):
        with open(presets_file, 'r', encoding='utf-8') as f:
            config = json.load(f)
        preset_activo = config.get('preset_activo', 'default')
        preset_dir = os.path.join(P()['estilos'], preset_activo)
        if os.path.exists(preset_dir):
            for f in sorted(os.listdir(preset_dir)):
                if f.endswith('.css'):
                    css_path = os.path.join(preset_dir, f)
                    with open(css_path, 'r', encoding='utf-8') as file:
                        # Optimizar CSS para EPUB: eliminar !important y ajustar selectores
                        original_css = file.read()
                        # Eliminar !important para compatibilidad EPUB
                        optimized_css = original_css.replace('!important', '')
                        css_content += optimized_css + '\n\n'
    
    # Fallback CSS si no hay preset
    if not css_content:
        css_content = '''
        body {
            font-family: Georgia, serif;
            line-height: 1.6;
            text-align: justify;
            margin: 0;
            padding: 1em;
        }
        h1 {
            text-align: center;
            margin: 2em 0 1em 0;
            font-size: 1.8em;
        }
        h2 {
            margin-top: 1.5em;
            font-size: 1.4em;
        }
        h3 {
            margin-top: 1.2em;
            font-size: 1.2em;
        }
        p {
            text-indent: 1.5em;
            margin: 0;
            line-height: 1.6;
        }
        p:first-child {
            text-indent: 0;
        }
        .cita {
            font-style: italic;
            text-align: right;
            margin: 1em 2em;
        }
        /* Estilos base para compatibilidad */
        .portada, .p1, .p2, .p3, .p4, .h1, .h2, .h3 {
            display: block;
            width: 100%;
        }
        
        /* Estilos EPUB para centrado de página (transformación de blockquote) */
        .portada-centered-container {
            display: flex !important;
            flex-direction: column !important;
            justify-content: center !important;
            align-items: center !important;
            min-height: 100vh !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 2em 0 !important;
            page-break-inside: avoid !important;
            text-align: center !important;
        }
        
        .portada-centered-container p {
            text-align: center !important;
            margin: 0.5em 0 !important;
            page-break-inside: avoid !important;
        }
        
        /* Fallback para lectores EPUB antiguos sin soporte flexbox */
        @supports not (display: flex) {
            .portada-centered-container {
                display: block !important;
                text-align: center !important;
                margin: 3em auto !important;
                padding: 2em 0 !important;
                max-width: 800px !important;
                min-height: auto !important;
            }
        }
        '''
    css_epub = epub.EpubItem(uid='style', file_name='style.css', media_type='text/css', content=css_content)
    book.add_item(css_epub)
    libro_items.append(css_epub)

    for i, capitulo_path in enumerate(capitulos_orden):
        full_path = os.path.join(P()['capitulos'], capitulo_path)
        if os.path.exists(full_path):
            with open(full_path, 'r', encoding='utf-8') as f:
                html_content = f.read()

            # Procesar HTML manteniendo clases y estructura
            soup = BeautifulSoup(html_content, 'html.parser')
            
            # Transformar blockquote.portada-centered-container para EPUB
            # Mantener la estructura pero asegurar compatibilidad con lectores EPUB
            for blockquote in soup.find_all('blockquote', class_='portada-centered-container'):
                # Preservar el blockquote pero asegurar que tenga los atributos correctos
                blockquote['class'] = ['portada-centered-container']
                blockquote['data-preserve-blockquote'] = 'true'
                # Eliminar estilos inline que podrían interferir
                if 'style' in blockquote.attrs:
                    del blockquote['style']
            
            # Extraer título del capítulo
            titulo = os.path.basename(capitulo_path).replace('.html', '')
            
            # Procesar imágenes si existen
            imagenes_procesadas = []
            for img in soup.find_all('img'):
                if img.get('src'):
                    img_path = img['src']
                    # Si es ruta relativa, convertirla a absoluta
                    if not img_path.startswith(('http://', 'https://', '/')):
                        img_full_path = os.path.join(P()['proyecto_root'], img_path)
                        if os.path.exists(img_full_path):
                            # Agregar imagen al EPUB
                            with open(img_full_path, 'rb') as img_file:
                                img_data = img_file.read()
                                img_filename = f'images/{os.path.basename(img_path)}'
                                img_item = epub.EpubItem(
                                    uid=img_filename,
                                    file_name=img_filename,
                                    media_type='image/jpeg' if img_path.lower().endswith(('.jpg', '.jpeg')) else 'image/png',
                                    content=img_data
                                )
                                book.add_item(img_item)
                                libro_items.append(img_item)
                                # Actualizar src en HTML
                                img['src'] = img_filename
                                imagenes_procesadas.append(img_filename)
            
            # Mantener HTML completo con clases CSS
            body_content = soup.decode_contents()
            
            capitulo_file = epub.EpubHtml(
                title=titulo,
                file_name=f'capitulo_{i+1}.xhtml',
                lang=metadata.get('idioma', 'es')
            )
            capitulo_file.content = f'''<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
    <title>{titulo}</title>
    <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
    <h1>{titulo}</h1>
    {body_content}
</body>
</html>'''

            book.add_item(capitulo_file)
            capitulos_epub.append(capitulo_file)
            libro_items.append(capitulo_file)

    # Configurar la estructura del libro
    if capitulos_epub:
        book.toc = tuple(capitulos_epub)
        book.spine = ['nav'] + capitulos_epub
    else:
        # Crear capítulo vacío si no hay ninguno
        empty_chapter = epub.EpubHtml(title='Inicio', file_name='intro.xhtml')
        empty_chapter.content = '<html><body><h1>' + metadata.get('titulo', 'Sin Título') + '</h1><p>El libro aún no tiene contenido.</p></body></html>'
        book.add_item(empty_chapter)
        book.toc = (empty_chapter,)
        book.spine = ['nav', empty_chapter]

    book.add_item(epub.EpubNcx())
    book.add_item(epub.EpubNav())

    # Generar archivo EPUB
    filename = f"{metadata.get('titulo', 'libro').replace(' ', '_')}.epub"
    filepath = os.path.join(EXPORTS_DIR, filename)
    
    # Logging para depuración
    logger.info(f"Generando EPUB: {filename}")
    logger.info(f"CSS content length: {len(css_content)} chars")
    logger.info(f"CSS preview: {css_content[:200]}...")
    logger.info(f"Capítulos procesados: {len(capitulos_epub)}")
    logger.info(f"Ítems en libro: {len(libro_items)}")
    
    # Guardar CSS y HTML de muestra para depuración
    debug_dir = os.path.join(EXPORTS_DIR, 'debug')
    os.makedirs(debug_dir, exist_ok=True)
    
    # Guardar CSS para inspección
    css_debug_path = os.path.join(debug_dir, 'epub_styles.css')
    with open(css_debug_path, 'w', encoding='utf-8') as f:
        f.write(css_content)
    logger.info(f"CSS guardado para depuración: {css_debug_path}")
    
    # Guardar HTML del primer capítulo para inspección
    if capitulos_epub:
        html_debug_path = os.path.join(debug_dir, 'primer_capitulo.xhtml')
        with open(html_debug_path, 'w', encoding='utf-8') as f:
            f.write(capitulos_epub[0].content)
        logger.info(f"HTML del primer capítulo guardado: {html_debug_path}")
    
    # Guardar temporalmente para inspección
    try:
        epub.write_epub(filepath, book, {})
        logger.info(f"EPUB guardado en: {filepath}")
        
        # Verificar que el archivo existe
        if os.path.exists(filepath):
            file_size = os.path.getsize(filepath)
            logger.info(f"Tamaño del EPUB: {file_size} bytes")
        else:
            logger.error("El archivo EPUB no se creó")
            
    except Exception as e:
        logger.error(f"Error al generar EPUB: {e}")
        return jsonify({'status': 'error', 'message': f'Error al generar EPUB: {str(e)}'}), 500

    return send_file(filepath, as_attachment=True, download_name=filename)

def exportar_pdf(metadata, capitulos_orden, portada_base64=None):
    """Exporta a PDF usando WeasyPrint"""
    try:
        from weasyprint import HTML, CSS
    except ImportError:
        return jsonify({'status': 'error', 'message': 'Librería weasyprint no instalada'}), 500

    # Cargar CSS del preset activo
    css_content = ''
    presets_file = get_presets_file()
    if os.path.exists(presets_file):
        with open(presets_file, 'r', encoding='utf-8') as f:
            config = json.load(f)
        preset_activo = config.get('preset_activo', 'default')
        preset_dir = os.path.join(P()['estilos'], preset_activo)
        if os.path.exists(preset_dir):
            for f in sorted(os.listdir(preset_dir)):
                if f.endswith('.css'):
                    css_path = os.path.join(preset_dir, f)
                    with open(css_path, 'r', encoding='utf-8') as file:
                        css_content += file.read() + '\n\n'
    
    # Construir HTML completo del libro
    html_content = f'''<!DOCTYPE html>
<html lang="{metadata.get('idioma', 'es')}">
<head>
    <meta charset="UTF-8">
    <title>{metadata.get('titulo', 'Sin Título')}</title>
    <style>
        @page {{
            size: A4;
            margin: 2cm;
        }}
        body {{
            font-family: "Georgia", "Times New Roman", serif;
            font-size: 11pt;
            line-height: 1.6;
            text-align: justify;
        }}
        .portada {{
            text-align: center;
            padding-top: 40%;
            page-break-after: always;
        }}
        .portada-titulo {{
            font-size: 28pt;
            font-weight: bold;
            margin-bottom: 1em;
        }}
        .portada-autor {{
            font-size: 16pt;
        }}
        .creditos {{
            page-break-after: always;
            text-align: center;
            padding-top: 40%;
        }}
        .creditos-nombre {{
            font-size: 18pt;
            margin-bottom: 0.5em;
        }}
        .creditos-autor {{
            font-size: 14pt;
            color: #666;
        }}
        .sinopsis {{
            text-align: justify;
            margin: 2em;
            padding: 2em;
            page-break-after: always;
        }}
        .sinopsis-titulo {{
            text-align: center;
            font-size: 16pt;
            margin-bottom: 1em;
        }}
        /* Estilos del preset activo */
        {css_content}
    </style>
</head>
<body>
    <div class="portada">
        <div class="portada-titulo">{metadata.get('titulo', 'Sin Título')}</div>
        <div class="portada-autor">Por {metadata.get('autor', 'Anónimo')}</div>
    </div>
'''

    # Página de créditos
    html_content += f'''
    <div class="creditos">
        <div class="creditos-nombre">{metadata.get('titulo', 'Sin Título')}</div>
        <div class="creditos-autor">De {metadata.get('autor', 'Anónimo')}</div>
    </div>
'''

    if metadata.get('sinopsis'):
        html_content += f'''
    <div class="sinopsis">
        <div class="sinopsis-titulo">Sinopsis</div>
        <p>{metadata.get('sinopsis')}</p>
    </div>
'''

    # Capítulos
    for capitulo_path in capitulos_orden:
        full_path = os.path.join(P()['capitulos'], capitulo_path)
        if os.path.exists(full_path):
            with open(full_path, 'r', encoding='utf-8') as f:
                capitulo_html = f.read()

            from bs4 import BeautifulSoup
            soup = BeautifulSoup(capitulo_html, 'html.parser')

            # Extraer título del capítulo
            titulo = os.path.basename(capitulo_path).replace('.html', '')

            html_content += f'<h1>{titulo}</h1>'

            # Primer párrafo de cada capítulo sin sangría; tras un encabezado se reinicia
            first_para = True
            for element in soup.find_all(['p', 'h2', 'h3', 'div']):
                texto = element.get_text(strip=True)
                if texto:
                    clase = element.get('class', []) or []
                    if 'cita' in clase:
                        html_content += f'<div class="cita">{texto}</div>'
                    elif element.name in ('h2', 'h3'):
                        html_content += f'<{element.name}>{texto}</{element.name}>'
                        first_para = True
                    else:
                        first_class = 'first' if first_para else ''
                        first_para = False
                        html_content += f'<p class="{first_class}">{texto}</p>'

    html_content += '</body></html>'

    filename = f"{metadata.get('titulo', 'libro').replace(' ', '_')}.pdf"
    filepath = os.path.join(EXPORTS_DIR, filename)

    HTML(string=html_content).write_pdf(filepath)

    return send_file(filepath, as_attachment=True, download_name=filename)

def exportar_odt(metadata, capitulos_orden):
    """Exporta a ODT"""
    try:
        from odf.opendocument import OpenDocumentText
        from odf.text import P, H, Span
        from odf.style import Style, TextProperties, ParagraphProperties
        from odf import dc
        from bs4 import BeautifulSoup
    except ImportError:
        return jsonify({'status': 'error', 'message': 'Librería odfpy no instalada'}), 500

    # Crear documento ODT
    doc = OpenDocumentText()

    # Metadatos (no asignar doc.meta por completo: cada dc.* debe añadirse con addElement)
    title_el = dc.Title()
    title_el.addText(metadata.get('titulo', 'Sin Título'))
    doc.meta.addElement(title_el)
    creator_el = dc.Creator()
    creator_el.addText(metadata.get('autor', 'Anónimo'))
    doc.meta.addElement(creator_el)

    # Estilos
    h1_style = Style(name="Title1", family="paragraph")
    h1_style.addElement(TextProperties(fontsize="24pt", fontweight="bold", textalign="center"))
    h1_style.addElement(ParagraphProperties(margintop="2cm", marginbottom="1cm"))
    doc.styles.addElement(h1_style)

    h2_style = Style(name="Heading1", family="paragraph")
    h2_style.addElement(TextProperties(fontsize="18pt", fontweight="bold"))
    h2_style.addElement(ParagraphProperties(margintop="1cm", marginbottom="0.5cm"))
    doc.styles.addElement(h2_style)

    p_style = Style(name="TextBody", family="paragraph")
    p_style.addElement(ParagraphProperties(textindent="1cm"))
    doc.styles.addElement(p_style)

    # Título del libro
    h = H(outlinelevel=1, stylename=h1_style)
    h.addText(metadata.get('titulo', 'Sin Título'))
    doc.text.addElement(h)

    # Autor
    p = P()
    p.addText(f"Por {metadata.get('autor', 'Anónimo')}")
    doc.text.addElement(p)

    # Sinopsis
    if metadata.get('sinopsis'):
        h = H(outlinelevel=1, stylename=h2_style)
        h.addText("Sinopsis")
        doc.text.addElement(h)

        p = P()
        p.addText(metadata.get('sinopsis'))
        doc.text.addElement(p)

    # Capítulos
    for i, capitulo_path in enumerate(capitulos_orden):
        full_path = os.path.join(P()['capitulos'], capitulo_path)
        if os.path.exists(full_path):
            with open(full_path, 'r', encoding='utf-8') as f:
                capitulo_html = f.read()

            soup = BeautifulSoup(capitulo_html, 'html.parser')

            titulo = os.path.basename(capitulo_path).replace('.html', '')
            h = H(outlinelevel=1, stylename=h2_style)
            h.addText(titulo)
            doc.text.addElement(h)

            for element in soup.find_all(['p', 'h2', 'h3']):
                texto = element.get_text(strip=True)
                if texto:
                    p = P()
                    p.addText(texto)
                    doc.text.addElement(p)

    filename = f"{metadata.get('titulo', 'libro').replace(' ', '_')}.odt"
    filepath = os.path.join(EXPORTS_DIR, filename)
    doc.save(filepath)

    return send_file(filepath, as_attachment=True, download_name=filename)

# ==================== PROYECTO (carpeta de novela) ====================


@app.route('/api/proyecto/actual')
def proyecto_actual():
    """Ruta y nombre del proyecto activo."""
    root = get_project_root()
    ensure_project_layout(root)
    return jsonify({
        'status': 'success',
        'ruta': root,
        'nombre': get_project_name()
    })


@app.route('/api/proyecto/abrir', methods=['POST'])
def proyecto_abrir():
    """Fija otra carpeta como proyecto. Crea estructura si hace falta."""
    data = request.json or {}
    ruta = (data.get('ruta') or '').strip()
    if not ruta:
        return jsonify({'status': 'error', 'message': 'Ruta requerida'}), 400
    if ruta.startswith('~'):
        ruta = os.path.expanduser(ruta)
    ruta = os.path.abspath(os.path.normpath(ruta))
    set_project_root(ruta)
    return jsonify({
        'status': 'success',
        'ruta': ruta,
        'nombre': get_project_name()
    })


@app.route('/api/proyecto/crear', methods=['POST'])
def proyecto_crear():
    """Crea un directorio nuevo (vacío) y lo abre como proyecto."""
    data = request.json or {}
    nombre = (data.get('nombre') or '').strip()
    padre = (data.get('padre') or '').strip()
    if not nombre:
        return jsonify({'status': 'error', 'message': 'Nombre de proyecto requerido'}), 400
    seguro = secure_filename(nombre) or 'nuevo_proyecto'
    if not padre:
        padre = os.path.join(os.path.dirname(DEFAULT_PROJECT_DIR), 'proyectos')
    if padre.startswith('~'):
        padre = os.path.expanduser(padre)
    padre = os.path.abspath(os.path.normpath(padre))
    os.makedirs(padre, exist_ok=True)
    nuevo = os.path.join(padre, seguro)
    if os.path.exists(nuevo):
        return jsonify({'status': 'error', 'message': 'Ya existe una carpeta con ese nombre en esa ruta'}), 400
    set_project_root(nuevo)
    return jsonify({
        'status': 'success',
        'ruta': nuevo,
        'nombre': seguro
    })


@app.route('/api/proyecto/carpetas-destino')
def proyecto_carpetas_destino():
    """
    Subcarpetas bajo /capitulos/ para el diálogo «Mover a…».
    Cada ruta es relativa a capitulos/ ('' = raíz de capítulos).
    """
    cap = P()['capitulos']
    if not os.path.isdir(cap):
        return jsonify({'status': 'success', 'carpetas': []})

    carpetas = [{'ruta': '', 'etiqueta': 'Capítulos (raíz)'}]
    for root, dirs, _files in os.walk(cap):
        for d in sorted(dirs, key=str.lower):
            rel = os.path.relpath(os.path.join(root, d), cap).replace(os.sep, '/')
            carpetas.append({
                'ruta': rel,
                'etiqueta': rel.replace('/', ' › '),
            })
    return jsonify({'status': 'success', 'carpetas': carpetas})


@app.route('/api/proyecto/libro-base.css')
def proyecto_libro_base_css():
    """CSS de apariencia del libro en el editor (fichero en la raíz del proyecto)."""
    ruta = P()['libro_css']
    if os.path.isfile(ruta):
        return send_file(ruta, mimetype='text/css')
    if os.path.isfile(FALLBACK_LIBRO_CSS):
        return send_file(FALLBACK_LIBRO_CSS, mimetype='text/css')
    return ('', 404)



# ==================== SPELL CHECK ====================

try:
    import enchant
    ENCHANT_AVAILABLE = True
    logger.info("PyEnchant cargado correctamente")
except ImportError:
    ENCHANT_AVAILABLE = False
    logger.warning("PyEnchant no disponible")

# Diccionario español
spanish_dict = None

def load_spanish_dictionary():
    """Cargar el diccionario español"""
    global spanish_dict
    try:
        spanish_dict = enchant.Dict("es_ES")
        logger.info("Diccionario español cargado")
        return True
    except Exception as e:
        logger.error(f"Error cargando diccionario español: {str(e)}")
        return False

@app.route('/api/spell/check', methods=['POST'])
def check_spelling():
    """Verifica ortografía usando PyEnchant con HTMLChunker"""
    try:
        if not ENCHANT_AVAILABLE or not spanish_dict:
            return jsonify({
                'status': 'error', 
                'message': 'Spell checker no disponible'
            }), 503
        
        data = request.json
        text = data.get('text', '')
        
        if not text:
            return jsonify({'status': 'success', 'errors': []})
        
        # Debug: analizar el texto recibido
        logger.info(f"Texto recibido - length: {len(text)}")
        logger.info(f"Primeros 100 chars: {repr(text[:100])}")
        logger.info(f"Caracteres en posición 420-430: {repr(text[420:430])}")
        newline_char = '\n'
        logger.info(f"Saltos de línea en texto: {text.count(newline_char)}")
        
        # Analizar caracteres específicos alrededor de posición 420
        for i in range(415, min(430, len(text))):
            char = text[i]
            is_newline = char == '\n'
            char_repr = repr(char)
            logger.info(f"Pos {i}: {char_repr} (ord: {ord(char)}) {'[NEWLINE]' if is_newline else ''}")

        # Usar HTMLChunker para procesar HTML correctamente
        try:
            from enchant.tokenize import get_tokenizer, HTMLChunker
            logger.info("Intentando usar HTMLChunker")
            # Crear tokenizer con HTMLChunker para español
            tokenizer = get_tokenizer("es_ES", chunkers=[HTMLChunker])
            errors = []
            
            # Procesar el texto HTML con HTMLChunker
            logger.info(f"Procesando HTML con HTMLChunker, length: {len(text)}")
            for word, offset in tokenizer(text):
                logger.info(f"Tokenizer encontró: '{word}' en offset {offset}")
                if word and len(word) > 1:
                    # Verificar si está mal escrita
                    if not spanish_dict.check(word):
                        # Obtener sugerencias
                        suggestions = spanish_dict.suggest(word)
                        
                        # Agregar error con posición correcta
                        errors.append({
                            'word': word,
                            'offset': offset,
                            'length': len(word),
                            'message': f'Posible error en "{word}"',
                            'suggestions': suggestions[:5]  # Limitar a 5 sugerencias
                        })
            
            logger.info(f"HTMLChunker procesó {len(errors)} errores")
                        
        except Exception as e:
            # Fallback: usar método antiguo si HTMLChunker no está disponible
            logger.error(f"Error con HTMLChunker: {str(e)}")
            logger.warning("Usando método fallback sin HTMLChunker")
            words = text.split()
            errors = []
            
            logger.info(f"Split result - {len(words)} palabras")
            logger.info(f"Primeras 10 palabras: {words[:10]}")
            
            for i, word in enumerate(words):
                # Limpiar palabra (quitar puntuación)
                clean_word = word.strip('.,;:!?()[]{}"\'')
                if clean_word and len(clean_word) > 1:
                    # Verificar si está mal escrita
                    if not spanish_dict.check(clean_word):
                        # Obtener sugerencias
                        suggestions = spanish_dict.suggest(clean_word)
                        
                        # Encontrar posición en el texto
                        word_pos = text.find(word)
                        logger.info(f"Buscando '{word}' -> posición {word_pos}")
                        
                        if word_pos != -1:
                            errors.append({
                                'word': clean_word,
                                'offset': word_pos,
                                'length': len(word),
                                'message': f'Posible error en "{clean_word}"',
                                'suggestions': suggestions[:5]  # Limitar a 5 sugerencias
                            })
        
        return jsonify({
            'status': 'success',
            'errors': errors
        })
        
    except Exception as e:
        logger.error(f"Error en check_spelling: {str(e)}")
        return jsonify({
            'status': 'error', 
            'message': str(e)
        }), 500

# ==================== GRAMMAR CHECK (LanguageTool) ====================

import requests

LANGUAGETOOL_URL = 'http://localhost:5001/v2/check'

@app.route('/api/grammar/check', methods=['POST'])
def check_grammar():
    """Verifica gramática usando LanguageTool local"""
    try:
        data = request.get_json()
        text = data.get('text', '')
        language = data.get('language', 'es')

        if not text.strip():
            return jsonify({
                'status': 'success',
                'matches': []
            })

        # Conectar a LanguageTool local
        response = requests.post(
            LANGUAGETOOL_URL,
            data={
                'text': text,
                'language': language,
                'enabledCategories': 'TYPOS,GRAMMAR,PUNCTUATION,STYLE,MISC'
            },
            headers={
                'Content-Type': 'application/x-www-form-urlencoded'
            },
            timeout=30
        )

        if response.status_code == 200:
            result = response.json()
            matches = []

            for match in result.get('matches', []):
                # Extraer contexto
                context = match.get('context', {})
                context_text = context.get('text', '')
                offset = context.get('offset', 0)
                length = context.get('length', 0)

                # Obtener sugerencias
                replacements = []
                for repl in match.get('replacements', [])[:5]:
                    if isinstance(repl, dict):
                        replacements.append(repl.get('value', ''))
                    else:
                        replacements.append(str(repl))

                matches.append({
                    'message': match.get('message', ''),
                    'shortMessage': match.get('shortMessage', ''),
                    'offset': offset,
                    'length': length,
                    'context': {
                        'text': context_text,
                        'offset': offset,
                        'length': length
                    },
                    'replacements': replacements,
                    'rule': match.get('rule', {}),
                    'type': match.get('type', {})
                })

            return jsonify({
                'status': 'success',
                'matches': matches
            })
        else:
            logger.error(f"LanguageTool error: {response.status_code} - {response.text}")
            return jsonify({
                'status': 'error',
                'message': f'Error de LanguageTool: {response.status_code}'
            }), 500

    except requests.exceptions.ConnectionError:
        logger.error("LanguageTool no está ejecutándose en puerto 5001")
        return jsonify({
            'status': 'error',
            'message': 'LanguageTool no está disponible. Inícialo con: bash languagetool/start.sh'
        }), 503
    except Exception as e:
        logger.error(f"Error en check_grammar: {str(e)}")
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

# ==================== IMÁGENES DE FONDO ====================

@app.route('/api/images/listar')
def listar_imagenes_fondo():
    """Lista las imágenes disponibles en la carpeta static/images"""
    try:
        images_dir = os.path.join(BASE_DIR, 'app', 'static', 'images')
        if not os.path.exists(images_dir):
            return jsonify({'status': 'success', 'images': []})
        
        images = []
        for filename in os.listdir(images_dir):
            if filename.lower().endswith(('.png', '.jpg', '.jpeg', '.gif', '.webp')):
                images.append({
                    'name': os.path.splitext(filename)[0],
                    'filename': filename,
                    'extension': os.path.splitext(filename)[1][1:]
                })
        
        return jsonify({'status': 'success', 'images': images})
    except Exception as e:
        logger.error(f"Error al listar imágenes: {str(e)}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

# Cargar diccionario al iniciar
if ENCHANT_AVAILABLE:
    load_spanish_dictionary()

# ==================== INICIALIZACIÓN ====================

if __name__ == '__main__':
    # Asegurar que existan los estilos por defecto
    if not os.path.exists(P()['estilos']) or not os.listdir(P()['estilos']):
        crear_estilos_default()

    print("=" * 50)
    print("  LL Writer - Editor Literario")
    print("=" * 50)
    print(f"  Proyecto: {get_project_root()}")
    print(f"  Puerto: 5000")
    print("=" * 50)
    print("  Abre http://localhost:5000 en tu navegador")
    print("=" * 50)

    socketio.run(app, debug=True, host='0.0.0.0', port=5000)
