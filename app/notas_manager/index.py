"""
Módulo de indexación de notas en memoria.
Mantiene índices para búsquedas rápidas por etiqueta, capítulo, etc.
"""

import json
import os
from pathlib import Path
from threading import Lock


class NotasIndex:
    """
    Index en memoria de todas las notas para búsquedas rápidas.
    Similar a cómo Obsidian maneja su vault.
    """
    
    def __init__(self, storage, cache_dir='.llwriter'):
        self.storage = storage
        self.cache_dir = Path(cache_dir)
        self.cache_dir.mkdir(exist_ok=True)
        self.cache_file = self.cache_dir / 'notas_index.json'
        
        # Estructuras de indexación
        self.notas = {}  # id -> datos
        self.por_ruta = {}  # ruta -> id
        self.por_tag = {}  # tag -> [ids]
        self.por_capitulo = {}  # capitulo_id -> [ids]
        
        # Timestamp de última modificación por archivo
        self.mtimes = {}
        
        # Etiquetas creadas sin notas (se persistirán)
        self.etiquetas_vacias = {}  # nombre -> {'color': str, 'protegida': bool}
        
        # Lock para thread safety
        self.lock = Lock()
        
        self._cargado = False
    
    def cargar(self, forzar=False):
        """
        Carga el índice desde caché o reconstruye desde archivos.
        
        Args:
            forzar: Si True, reconstruye desde archivos aunque exista caché
        """
        print(f"[Index] Iniciando cargar(), forzar={forzar}, _cargado={self._cargado}")
        with self.lock:
            print(f"[Index] Lock adquirido")
            if self._cargado and not forzar:
                print(f"[Index] Ya cargado, retornando")
                return
            
            # Intentar cargar desde caché
            if not forzar and self.cache_file.exists():
                print(f"[Index] Intentando cargar desde caché: {self.cache_file}")
                try:
                    with open(self.cache_file, 'r', encoding='utf-8') as f:
                        cache = json.load(f)
                    
                    # ESTÁNDAR: IDs como números en memoria, strings en JSON
                    # Convertir strings de vuelta a números al cargar
                    self.notas = {int(k): v for k, v in cache.get('notas', {}).items()}
                    self.por_ruta = cache.get('por_ruta', {})
                    self.por_tag = {k: [int(id_) for id_ in v] for k, v in cache.get('por_tag', {}).items()}
                    self.por_capitulo = {int(k): [int(id_) for id_ in v] for k, v in cache.get('por_capitulo', {}).items()}
                    self.mtimes = cache.get('mtimes', {})
                    self.etiquetas_vacias = cache.get('etiquetas_vacias', {})
                    
                    # Verificar si hay cambios en archivos
                    print(f"[Index] Sincronizando cambios...")
                    self._sincronizar_cambios()
                    
                    self._cargado = True
                    print(f"[Index] Índice cargado desde caché: {len(self.notas)} notas")
                    return
                    
                except Exception as e:
                    print(f"[Index] Error cargando caché: {e}, reconstruyendo...")
            
            # Reconstruir desde archivos
            print(f"[Index] Llamando a reconstruir()...")
            self.reconstruir()
            print(f"[Index] reconstruir() completado")
    
    def reconstruir(self):
        """Reconstruye el índice desde cero escaneando el sistema de archivos.
        NOTA: Este método debe ser llamado desde un contexto donde el lock ya está adquirido."""
        print("[Index] Llamando a reconstruir()...")
        print("[Index] Lock ya adquirido por el caller")
        self.notas.clear()
        self.por_ruta.clear()
        self.por_tag.clear()
        self.por_capitulo.clear()
        self.mtimes.clear()
        
        print("[Index] Buscando archivos .md (con exclusiones automáticas)...")
        # Usar el nuevo método que excluye automáticamente carpetas ocultas y de sistema
        archivos = self.storage.listar_archivos_notas()
        print(f"[Index] Archivos válidos encontrados: {len(archivos)}")
        
        for i, archivo in enumerate(archivos):
            try:
                print(f"[Index] Procesando archivo {i+1}/{len(archivos)}: {archivo}")
                stat = archivo.stat()
                with open(archivo, 'r', encoding='utf-8') as f:
                    contenido = f.read()
            
                datos = self.storage.parsear_markdown(contenido, archivo.name)
                llwriter_meta = datos.get('llwriter_meta', {})
                
                nota_id = llwriter_meta.get('id')
                if not nota_id:
                    # Generar ID si no existe
                    nota_id = self._generar_id_unico()
                    print(f"[Index] Nota sin ID asignado: {archivo.name} -> ID {nota_id}")
                else:
                    print(f"[Index] Nota con ID existente: {archivo.name} -> ID {nota_id}")
                
                ruta_str = str(archivo)
                
                # Guardar en índice principal
                self.notas[nota_id] = {
                    'id': nota_id,
                    'titulo': datos['titulo'],
                    'ruta': ruta_str,
                    'nombre_archivo': archivo.name,
                    'tags': llwriter_meta.get('tags', []),
                    'capitulos': llwriter_meta.get('capitulos', []),
                    'creada_en': llwriter_meta.get('created'),
                    'actualizada_en': llwriter_meta.get('updated'),
                    'mtime': stat.st_mtime
                }
                
                self.por_ruta[ruta_str] = nota_id
                self.mtimes[ruta_str] = stat.st_mtime
                
                # Indexar por tags
                for tag in llwriter_meta.get('tags', []):
                    if tag not in self.por_tag:
                        self.por_tag[tag] = []
                    if nota_id not in self.por_tag[tag]:
                        self.por_tag[tag].append(nota_id)
                
                # Indexar por capítulos
                for cap_id in llwriter_meta.get('capitulos', []):
                    cap_id_str = str(cap_id)
                    if cap_id_str not in self.por_capitulo:
                        self.por_capitulo[cap_id_str] = []
                    if nota_id not in self.por_capitulo[cap_id_str]:
                        self.por_capitulo[cap_id_str].append(nota_id)
            
            except Exception as e:
                print(f"[Index] Error indexando {archivo}: {e}")
                import traceback
                traceback.print_exc()
                continue
        
        self._cargado = True
        self._guardar_cache()
        print(f"[Index] Índice reconstruido: {len(self.notas)} notas")

    def _sincronizar_cambios(self, forzar=False):
        """
        Verifica archivos modificados y actualiza el índice.
        NOTA: Este método debe llamarse desde un contexto donde el lock YA está adquirido.
        
        Args:
            forzar: Si True, reconstruye completamente el índice
        """
        if forzar:
            print("[Index] Forzando sincronización completa...")
            # reconstruir() espera que el lock ya esté adquirido por el caller
            self.reconstruir()
            return
        
        cambios = []
        
        # Verificar archivos en mtimes
        for ruta_str, mtime_guardado in list(self.mtimes.items()):
            archivo = Path(ruta_str)
            if not archivo.exists():
                # Archivo eliminado
                cambios.append(('eliminado', ruta_str))
                continue
            
            # Verificar si el archivo aún es válido (no fue movido a excluido)
            from .storage import should_exclude
            ruta_relativa = archivo.relative_to(self.storage.notas_dir)
            if should_exclude(ruta_relativa):
                print(f"[Index] Archivo ahora en carpeta excluida: {ruta_str}")
                cambios.append(('eliminado', ruta_str))
                continue
            
            stat = archivo.stat()
            if stat.st_mtime > mtime_guardado:
                # Archivo modificado
                cambios.append(('modificado', ruta_str))
        
        # Verificar todas las notas en el índice para eliminar fantasmas
        for nota_id, nota_data in list(self.notas.items()):
            ruta_str = nota_data.get('ruta')
            if ruta_str and not Path(ruta_str).exists():
                print(f"[Index] Nota fantasma detectada: {nota_id} ({ruta_str})")
                cambios.append(('eliminado', ruta_str))
        
        # Buscar archivos nuevos (usando exclusiones automáticas)
        archivos_validos = self.storage.listar_archivos_notas()
        for archivo in archivos_validos:
            ruta_str = str(archivo)
            if ruta_str not in self.mtimes:
                cambios.append(('nuevo', ruta_str))
        
        # Aplicar cambios
        for tipo, ruta_str in cambios:
            if tipo == 'eliminado':
                self._eliminar_del_index(ruta_str)
            elif tipo in ('modificado', 'nuevo'):
                self._actualizar_en_index(ruta_str)
        
        if cambios:
            self._guardar_cache()
            print(f"[Index] Sincronizados {len(cambios)} cambios")
    
    def health_check(self, auto_reparar=True):
        """
        Verifica la integridad del índice comparando archivos en disco vs índice.
        
        Args:
            auto_reparar: Si True, reconstruye automáticamente si hay inconsistencias
        
        Returns:
            dict: Estado de salud del índice
        """
        print("[Index] Ejecutando health check...")
        
        with self.lock:
            # Contar archivos válidos en disco
            archivos_en_disco = set(str(a) for a in self.storage.listar_archivos_notas())
            
            # Contar notas en índice
            notas_en_indice = set()
            notas_invalidas = []
            
            for nota_id, nota_data in self.notas.items():
                ruta = nota_data.get('ruta')
                if ruta:
                    notas_en_indice.add(ruta)
                    # Verificar si la nota sigue siendo válida
                    if ruta not in archivos_en_disco:
                        notas_invalidas.append((nota_id, ruta))
            
            # Calcular diferencias
            archivos_sin_indexar = archivos_en_disco - notas_en_indice
            notas_fantasmas = notas_en_indice - archivos_en_disco
            
            estado = {
                'saludable': len(archivos_sin_indexar) == 0 and len(notas_fantasmas) == 0,
                'archivos_en_disco': len(archivos_en_disco),
                'notas_en_indice': len(notas_en_indice),
                'archivos_sin_indexar': len(archivos_sin_indexar),
                'notas_fantasmas': len(notas_fantasmas),
                'detalle_archivos_sin_indexar': list(archivos_sin_indexar)[:5],  # Primeros 5
                'detalle_notas_fantasmas': [(nid, r) for nid, r in notas_invalidas[:5]]
            }
            
            print(f"[Index] Health check: {estado['archivos_en_disco']} archivos en disco, "
                  f"{estado['notas_en_indice']} notas en índice")
            
            if not estado['saludable']:
                print(f"[Index] ⚠️  Inconsistencias detectadas:")
                print(f"  - Archivos sin indexar: {estado['archivos_sin_indexar']}")
                print(f"  - Notas fantasmas: {estado['notas_fantasmas']}")
    
    def agregar_o_actualizar(self, datos):
        """
        Agrega una nueva nota o actualiza una existente en el índice.
        
        Args:
            datos: dict con datos de la nota (debe incluir 'ruta')
        """
        ruta_str = datos.get('ruta')
        if not ruta_str:
            print(f"[Index] Error: datos sin ruta: {datos}")
            return
        
        print(f"[Index] DEBUG - agregando_o_actualizar:")
        print(f"  Ruta: {ruta_str}")
        print(f"  Datos recibidos: {datos}")
        
        try:
            # Leer archivo para obtener metadata actualizada
            with open(ruta_str, 'r', encoding='utf-8') as f:
                contenido_md = f.read()
            
            # Parsear para extraer metadata
            datos_parseados = self.storage.parsear_markdown(contenido_md, Path(ruta_str).name)
            llwriter_meta = datos_parseados.get('llwriter_meta', {})
            
            print(f"[Index] DEBUG - metadata del archivo:")
            print(f"  llwriter_meta: {llwriter_meta}")
            print(f"  tags: {llwriter_meta.get('tags', [])}")
            print(f"  capitulos: {llwriter_meta.get('capitulos', [])}")
            
            # Obtener stat del archivo
            stat = os.stat(ruta_str)
            
            # Obtener ID desde metadata o generar uno nuevo
            nota_id = llwriter_meta.get('id')
            if not nota_id:
                nota_id = self._generar_id_unico()
            
            # ESTÁNDAR: Todos los IDs se manejan como números en el sistema
            # Convertir a número si viene como string del metadata
            try:
                nota_id = int(nota_id)
            except (ValueError, TypeError):
                # Si no se puede convertir, generar uno nuevo
                nota_id = self._generar_id_unico()
            
            # Eliminar referencias antiguas si existía
            nota_id_anterior = self.por_ruta.get(ruta_str)
            if nota_id_anterior and nota_id_anterior != nota_id:
                self._eliminar_del_index(ruta_str)
            
            # Actualizar índice (usar nota_id como número)
            self.notas[nota_id] = {
                'id': nota_id,  # Guardar como número
                'titulo': datos['titulo'],
                'ruta': ruta_str,
                'nombre_archivo': Path(ruta_str).name,
                'tags': llwriter_meta.get('tags', []),
                'capitulos': llwriter_meta.get('capitulos', []),
                'creada_en': llwriter_meta.get('created'),
                'actualizada_en': llwriter_meta.get('updated'),
                'mtime': stat.st_mtime
            }
            
            self.por_ruta[ruta_str] = nota_id
            self.mtimes[ruta_str] = stat.st_mtime
            
            # Reconstruir índices de tags y capítulos para esta nota
            self._reconstruir_indices_relacionados(nota_id, llwriter_meta)
            
        except Exception as e:
            print(f"Error actualizando índice para {ruta_str}: {e}")
            import traceback
            traceback.print_exc()
    
    def _eliminar_del_index(self, ruta_str):
        """Elimina una nota del índice."""
        nota_id = self.por_ruta.get(ruta_str)
        if nota_id:
            # Eliminar de índices de tags
            for tag, ids in self.por_tag.items():
                if nota_id in ids:
                    ids.remove(nota_id)
            
            # Eliminar de índices de capítulos
            for cap_id, ids in self.por_capitulo.items():
                if nota_id in ids:
                    ids.remove(nota_id)
            
            # Eliminar del índice principal
            self.notas.pop(nota_id, None)
            self.por_ruta.pop(ruta_str, None)
            self.mtimes.pop(ruta_str, None)
    
    def _actualizar_en_index(self, ruta_str):
        """Actualiza una nota existente en el índice desde su archivo."""
        try:
            # Leer archivo para obtener metadata actualizada
            with open(ruta_str, 'r', encoding='utf-8') as f:
                contenido_md = f.read()
            
            # Parsear para extraer metadata
            datos_parseados = self.storage.parsear_markdown(contenido_md, Path(ruta_str).name)
            llwriter_meta = datos_parseados.get('llwriter_meta', {})
            
            # Obtener stat del archivo
            stat = os.stat(ruta_str)
            
            # Obtener ID desde metadata
            nota_id = llwriter_meta.get('id')
            if not nota_id:
                print(f"[Index] Error: nota sin ID en {ruta_str}")
                return
            
            # Convertir a número si viene como string
            try:
                nota_id = int(nota_id)
            except (ValueError, TypeError):
                print(f"[Index] Error: ID inválido {nota_id} en {ruta_str}")
                return
            
            # Actualizar índice
            self.notas[nota_id] = {
                'id': nota_id,
                'titulo': llwriter_meta.get('titulo', Path(ruta_str).stem),
                'ruta': ruta_str,
                'nombre_archivo': Path(ruta_str).name,
                'tags': llwriter_meta.get('tags', []),
                'capitulos': llwriter_meta.get('capitulos', []),
                'creada_en': llwriter_meta.get('created'),
                'actualizada_en': llwriter_meta.get('updated'),
                'mtime': stat.st_mtime
            }
            
            self.por_ruta[ruta_str] = nota_id
            self.mtimes[ruta_str] = stat.st_mtime
            
            # Reconstruir índices de tags y capítulos para esta nota
            self._reconstruir_indices_relacionados(nota_id, llwriter_meta)
            
            print(f"[Index] Nota actualizada: {nota_id} ({ruta_str})")
            
        except Exception as e:
            print(f"Error actualizando índice para {ruta_str}: {e}")
            import traceback
            traceback.print_exc()
    
    def _eliminar_por_id(self, nota_id):
        """Elimina una nota del índice por ID directamente."""
        nota = self.notas.get(nota_id)
        if nota:
            ruta = nota.get('ruta')
            
            # Eliminar de índices de tags
            for tag, ids in self.por_tag.items():
                if nota_id in ids:
                    ids.remove(nota_id)
            
            # Eliminar de índices de capítulos
            for cap_id, ids in self.por_capitulo.items():
                if nota_id in ids:
                    ids.remove(nota_id)
            
            # Eliminar del índice principal
            self.notas.pop(nota_id, None)
            if ruta:
                self.por_ruta.pop(ruta, None)
                self.mtimes.pop(ruta, None)
    
    def _reconstruir_indices_relacionados(self, nota_id, llwriter_meta):
        """Reconstruye índices de tags y capítulos para una nota."""
        # Limpiar referencias antiguas
        for tag, ids in self.por_tag.items():
            if nota_id in ids:
                ids.remove(nota_id)
        
        for cap_id, ids in self.por_capitulo.items():
            if nota_id in ids:
                ids.remove(nota_id)
        
        # Agregar nuevas referencias
        for tag in llwriter_meta.get('tags', []):
            if tag not in self.por_tag:
                self.por_tag[tag] = []
            if nota_id not in self.por_tag[tag]:
                self.por_tag[tag].append(nota_id)
        
        for cap_id in llwriter_meta.get('capitulos', []):
            cap_id_str = str(cap_id)
            if cap_id_str not in self.por_capitulo:
                self.por_capitulo[cap_id_str] = []
            if nota_id not in self.por_capitulo[cap_id_str]:
                self.por_capitulo[cap_id_str].append(nota_id)
    
    def _guardar_cache(self):
        """Guarda el índice actual en disco."""
        try:
            # ESTÁNDAR: IDs como números en memoria, strings en JSON
            # Convertir claves numéricas a strings para JSON (JSON no permite claves numéricas)
            cache = {
                'notas': {str(k): v for k, v in self.notas.items()},
                'por_ruta': self.por_ruta,
                'por_tag': {k: [str(id_) for id_ in v] for k, v in self.por_tag.items()},
                'por_capitulo': {str(k): [str(id_) for id_ in v] for k, v in self.por_capitulo.items()},
                'mtimes': self.mtimes,
                'etiquetas_vacias': self.etiquetas_vacias
            }
            
            with open(self.cache_file, 'w', encoding='utf-8') as f:
                json.dump(cache, f, indent=2, ensure_ascii=False)
                
        except Exception as e:
            print(f"Error guardando caché: {e}")
    
    def _generar_id_unico(self):
        """Genera un ID único para notas sin ID.
        Usa un contador interno para evitar duplicados durante reconstrucción."""
        import time
        # Buscar el máximo ID considerando tanto el índice existente como el contador
        max_existente = max(self.notas.keys()) if self.notas else 0
        # Generar timestamp-based ID para garantizar unicidad
        timestamp_id = int(time.time() * 1000) % 1000000000
        # Asegurar que sea mayor que cualquier ID existente
        return max(1000, max_existente + 1, timestamp_id)
    
    # Métodos públicos de consulta
    
    def obtener(self, nota_id):
        """Obtiene una nota por su ID."""
        with self.lock:
            return self.notas.get(nota_id)
    
    def obtener_por_ruta(self, ruta):
        """Obtiene una nota por su ruta de archivo."""
        with self.lock:
            nota_id = self.por_ruta.get(ruta)
            if nota_id:
                return self.notas.get(nota_id)
            return None
    
    def listar_todas(self):
        """Devuelve lista de todas las notas."""
        with self.lock:
            return list(self.notas.values())
    
    def buscar_por_tag(self, tag):
        """Busca notas por etiqueta (case-insensitive)."""
        with self.lock:
            # Buscar case-insensitive
            tag_lower = tag.lower()
            for key in self.por_tag.keys():
                if key.lower() == tag_lower:
                    ids = self.por_tag[key]
                    return [self.notas[i] for i in ids if i in self.notas]
            return []
    
    def buscar_por_tags(self, tags, operador='AND'):
        """
        Busca notas por múltiples etiquetas (case-insensitive).
        
        Args:
            tags: lista de etiquetas
            operador: 'AND' (todas) o 'OR' (cualquiera)
        """
        with self.lock:
            # Helper para buscar IDs de una etiqueta case-insensitive
            def get_ids_for_tag(tag):
                tag_lower = tag.lower()
                for key in self.por_tag.keys():
                    if key.lower() == tag_lower:
                        return set(self.por_tag[key])
                return set()
            
            if operador == 'AND':
                # Notas que tienen TODAS las etiquetas
                ids_sets = [get_ids_for_tag(tag) for tag in tags]
                if not ids_sets or any(not s for s in ids_sets):
                    return []
                ids_resultado = set.intersection(*ids_sets)
            else:
                # Notas que tienen CUALQUIERA de las etiquetas
                ids_resultado = set()
                for tag in tags:
                    ids_resultado.update(get_ids_for_tag(tag))
            
            return [self.notas[i] for i in ids_resultado if i in self.notas]
    
    def buscar_por_capitulo(self, capitulo_id):
        """Busca notas vinculadas a un capítulo."""
        # Normalizar capitulo_id a int para comparación
        capitulo_id_int = int(capitulo_id) if capitulo_id is not None else None
        
        notas = self.listar_todas()
        resultado = []
        for n in notas:
            # Los capítulos están guardados como propiedad directa 'capitulos' en la nota
            capitulos = n.get('capitulos', [])
            # Normalizar a lista de ints para comparación
            capitulos_int = [int(c) for c in capitulos] if capitulos else []
            if capitulo_id_int in capitulos_int:
                resultado.append(n)
        return resultado
    
    def buscar_texto(self, query):
        """
        Búsqueda de texto completo (simple, por ahora solo títulos).
        """
        with self.lock:
            query = query.lower()
            resultados = []
            
            for nota in self.notas.values():
                if query in nota['titulo'].lower():
                    resultados.append(nota)
            
            return resultados
    
    def obtener_tags_disponibles(self):
        """Devuelve lista de todas las etiquetas usadas."""
        with self.lock:
            return sorted(self.por_tag.keys())
    
    def obtener_tags_con_conteo(self):
        """
        Devuelve todas las etiquetas con su conteo de notas.
        Formato: [{'nombre': tag, 'contador': count}, ...]
        """
        with self.lock:
            tags_conteo = []
            for tag, ids in sorted(self.por_tag.items()):
                # Contar solo IDs que existen en self.notas (notas fantasmas ya eliminadas)
                count = sum(1 for nid in ids if nid in self.notas)
                if count > 0:  # Solo incluir etiquetas con notas
                    tags_conteo.append({
                        'nombre': tag,
                        'contador': count
                    })
            return tags_conteo
    
    def obtener_todas_las_etiquetas(self, incluir_predeterminadas=True):
        """
        Obtiene todas las etiquetas: las del índice + las predeterminadas.
        Normaliza nombres a capitalized case para evitar duplicados por casing.
        
        Args:
            incluir_predeterminadas: Si True, incluye etiquetas predeterminadas aunque no tengan notas
        
        Returns:
            list: Lista de dicts con 'nombre', 'contador', 'color', 'protegida'
        """
        # Etiquetas predeterminadas con colores (nombre canónico con mayúscula inicial)
        ETIQUETAS_PREDETERMINADAS = {
            'Generales': {'color': '#6366f1', 'protegida': True},
            'Este capitulo': {'color': '#8b5cf6', 'protegida': True},
            'Personajes': {'color': '#ec4899', 'protegida': False},
            'Objetos': {'color': '#f59e0b', 'protegida': False},
            'Lugares': {'color': '#10b981', 'protegida': False},
            'Religion': {'color': '#3b82f6', 'protegida': False},
            'Magia': {'color': '#8b5cf6', 'protegida': False},
            'Otros': {'color': '#6b7280', 'protegida': False}
        }
        
        # Helper para normalizar nombres de etiquetas
        def normalizar_nombre(tag):
            """Normaliza a formato capitalized (primera letra mayúscula, resto minúscula)."""
            return tag.strip().lower().capitalize()
        
        with self.lock:
            # Comenzar con etiquetas del índice (reales), normalizando nombres
            tags_resultado = {}
            
            for tag, ids in self.por_tag.items():
                nombre_normalizado = normalizar_nombre(tag)
                count = sum(1 for nid in ids if nid in self.notas)
                
                if nombre_normalizado in tags_resultado:
                    # Agregar conteo a etiqueta existente
                    tags_resultado[nombre_normalizado]['contador'] += count
                else:
                    tags_resultado[nombre_normalizado] = {
                        'nombre': nombre_normalizado,
                        'contador': count,
                        'color': '#6366f1',  # Default color
                        'protegida': False
                    }
            
            # Agregar/merge con predeterminadas
            if incluir_predeterminadas:
                for nombre, attrs in ETIQUETAS_PREDETERMINADAS.items():
                    if nombre in tags_resultado:
                        # Actualizar color y protección, preservar conteo
                        tags_resultado[nombre]['color'] = attrs['color']
                        tags_resultado[nombre]['protegida'] = attrs['protegida']
                    else:
                        # Agregar etiqueta predeterminada sin notas
                        tags_resultado[nombre] = {
                            'nombre': nombre,
                            'contador': 0,
                            'color': attrs['color'],
                            'protegida': attrs['protegida']
                        }
            
            # Agregar etiquetas vacías (creadas pero sin notas)
            for nombre, attrs in self.etiquetas_vacias.items():
                nombre_normalizado = normalizar_nombre(nombre)
                if nombre_normalizado not in tags_resultado:
                    tags_resultado[nombre_normalizado] = {
                        'nombre': nombre_normalizado,
                        'contador': 0,
                        'color': attrs.get('color', '#6366f1'),
                        'protegida': attrs.get('protegida', False)
                    }
            
            # Ordenar por nombre
            return sorted(tags_resultado.values(), key=lambda x: x['nombre'])
    
    # Métodos de modificación
    
    def notificar_cambio(self, ruta_str):
        """
        Notifica que un archivo cambió externamente.
        Llama al file watcher cuando detecta cambios.
        """
        print(f"[Index] notificar_cambio: {ruta_str}")
        with self.lock:
            if Path(ruta_str).exists():
                print(f"[Index] Archivo existe, actualizando")
                self._actualizar_en_index(ruta_str)
            else:
                print(f"[Index] Archivo NO existe, eliminando del índice")
                nota_id = self.por_ruta.get(ruta_str)
                print(f"[Index] nota_id para ruta {ruta_str}: {nota_id}")
                if nota_id:
                    self._eliminar_del_index(ruta_str)
                    print(f"[Index] Eliminado del índice: {nota_id}")
                else:
                    # Buscar en notas por ruta
                    for nid, ndata in self.notas.items():
                        if ndata.get('ruta') == ruta_str:
                            print(f"[Index] Encontrado en notas: {nid}")
                            self._eliminar_por_id(nid)
                            break
            self._guardar_cache()
            print(f"[Index] Caché guardado. Total notas: {len(self.notas)}")
    
    def agregar_o_actualizar(self, nota_data):
        """
        Agrega o actualiza una nota en el índice después de guardarla.
        """
        with self.lock:
            nota_id = nota_data.get('id')
            if nota_id:
                self._actualizar_en_index(nota_data.get('ruta'))
                self._guardar_cache()
    
    def agregar_etiqueta(self, nombre, color='#6366f1', protegida=False):
        """
        Agrega una nueva etiqueta al índice (aunque no tenga notas).
        """
        with self.lock:
            nombre_normalizado = nombre.strip().lower().capitalize()
            self.etiquetas_vacias[nombre_normalizado] = {
                'color': color,
                'protegida': protegida
            }
            self._guardar_cache()
            print(f"[Index] Etiqueta agregada: {nombre_normalizado}")
            return True
    
    def eliminar(self, nota_id):
        """Elimina una nota del índice."""
        with self.lock:
            nota = self.notas.get(nota_id)
            if nota:
                ruta = nota.get('ruta')
                if ruta and ruta in self.por_ruta:
                    self._eliminar_del_index(ruta)
                else:
                    # Eliminar directamente por ID si no tiene ruta válida
                    self._eliminar_por_id(nota_id)
                self._guardar_cache()
