"""
Módulo de almacenamiento de notas como archivos Markdown.
Maneja lectura, escritura y parsing de archivos .md con frontmatter YAML.
"""

import os
import re
import yaml
import fnmatch
from datetime import datetime
from pathlib import Path


# Patrones de exclusión por defecto (estilo .gitignore)
# Estas carpetas/archivos nunca serán indexados ni procesados
EXCLUDED_PATTERNS = [
    # Carpetas de sistema y caché
    '.*/',              # Todas las carpetas ocultas (empiezan con .)
    '__pycache__/',     # Caché Python
    'node_modules/',    # Dependencias Node.js
    'venv/',            # Virtual environments
    '.git/',            # Repositorios Git
    '.svn/',            # Repositorios SVN
    '.hg/',             # Repositorios Mercurial
    
    # Carpetas específicas de Obsidian
    '.obsidian/',       # Configuración de Obsidian
    '.trash/',          # Papelera de Obsidian
    '.export/',         # Exportaciones
    
    # Carpetas de caché y temporales
    '.llwriter/',       # Nuestro propio caché
    '.cache/',          # Caché general
    'tmp/',             # Temporales
    'temp/',            # Temporales
    
    # Archivos específicos
    '.DS_Store',        # macOS
    'Thumbs.db',        # Windows
    'desktop.ini',      # Windows
    '*.swp',            # Archivos swap de editores
    '*.kate-swp',       # Kate editor swap
    '*~',               # Archivos de backup
]


def should_exclude(path, patterns=None):
    """
    Verifica si una ruta debe ser excluida según los patrones.
    
    Args:
        path: Path o str a verificar
        patterns: Lista de patrones (usa EXCLUDED_PATTERNS por defecto)
    
    Returns:
        bool: True si debe ser excluido
    """
    if patterns is None:
        patterns = EXCLUDED_PATTERNS
    
    path_obj = Path(path)
    
    # Verificar cada parte de la ruta
    for part in path_obj.parts:
        for pattern in patterns:
            # Limpiar el patrón (quitar / al final para directorios)
            clean_pattern = pattern.rstrip('/')
            
            # Si es un patrón de directorio (termina en /)
            if pattern.endswith('/'):
                if fnmatch.fnmatch(part, clean_pattern):
                    return True
                # También verificar si alguna parte empieza con . (carpetas ocultas)
                if pattern == '.*/' and part.startswith('.') and part != '.':
                    return True
            else:
                # Patrón de archivo
                if fnmatch.fnmatch(part, pattern):
                    return True
                # Verificar contra el nombre completo también
                if fnmatch.fnmatch(path_obj.name, pattern):
                    return True
    
    return False


class NotasStorage:
    """Gestiona el almacenamiento de notas como archivos Markdown."""
    
    def __init__(self, notas_dir='notas'):
        self.notas_dir = Path(notas_dir)
        self.notas_dir.mkdir(exist_ok=True)
        self.llwriter_meta_key = 'llwriter_meta'
    
    def _generar_nombre_archivo(self, titulo, nota_id=None):
        """Genera un nombre de archivo seguro a partir del título.
        Usa espacios como separadores (compatible con Obsidian).
        NOTA: No verifica si el archivo existe - eso se maneja en guardar_nota."""
        # Limpiar título para nombre de archivo
        nombre = re.sub(r'[^\w\s-]', '', titulo).strip()
        # Mantener espacios, solo limpiar caracteres inválidos
        nombre = re.sub(r'[^\w\s-]', '', nombre)
        
        if not nombre:
            nombre = f'nota {nota_id or "sin titulo"}'
        
        return f'{nombre}.md'
    
    def _slugify(self, texto):
        """Convierte texto a slug seguro para URLs/archivos."""
        texto = texto.lower().strip()
        texto = re.sub(r'[^\w\s-]', '', texto)
        texto = re.sub(r'[-\s]+', '_', texto)
        return texto

    def listar_archivos_notas(self, patterns=None):
        """
        Lista todos los archivos .md válidos excluyendo carpetas ocultas y de sistema.
        
        Args:
            patterns: Lista de patrones adicionales a excluir (usa EXCLUDED_PATTERNS por defecto)
        
        Returns:
            list: Lista de Path objects de archivos .md válidos
        """
        if patterns is None:
            patterns = EXCLUDED_PATTERNS
        
        archivos_validos = []
        
        for archivo in self.notas_dir.rglob('*.md'):
            ruta_relativa = archivo.relative_to(self.notas_dir)
            
            # Verificar si la ruta completa debe ser excluida
            if should_exclude(ruta_relativa, patterns):
                continue
            
            # Verificar cada parte de la ruta por si es una subcarpeta oculta
            es_valido = True
            for part in ruta_relativa.parts[:-1]:  # Excluir el nombre del archivo
                if part.startswith('.') or should_exclude(part, patterns):
                    es_valido = False
                    break
            
            if es_valido:
                archivos_validos.append(archivo)
        
        return sorted(archivos_validos)
    
    def contar_archivos_notas(self):
        """
        Cuenta el número de archivos .md válidos (sin cargarlos).
        Útil para health checks rápidos.
        
        Returns:
            int: Cantidad de archivos .md válidos
        """
        return len(self.listar_archivos_notas())
    
    def _extraer_hashtags(self, contenido):
        """
        Extrae hashtags (#etiqueta) del contenido Markdown.
        Ignora headings (# Título) y solo captura #etiqueta (sin espacio).
        
        Args:
            contenido: Texto Markdown
        
        Returns:
            list: Lista de etiquetas encontradas (sin #)
        """
        # Patrón: # seguido de letras/números/underscores, sin espacio después del #
        # Ignora: # Heading (tiene espacio después), ##heading (heading level 2+)
        # Captura: #etiqueta #tag123 #mi_etiqueta
        pattern = r'(?<![#\w])#([a-zA-Z0-9_]+[a-zA-Z0-9_\-]*)\b'
        
        hashtags = re.findall(pattern, contenido)
        
        # Normalizar: lowercase, quitar duplicados
        etiquetas_unicas = list(set([tag.lower() for tag in hashtags]))
        return sorted(etiquetas_unicas)
    
    def parsear_markdown(self, contenido_md, nombre_archivo=None):
        """
        Parsea un archivo Markdown extrayendo frontmatter y contenido.
        También extrae hashtags (#etiqueta) del contenido.

        Args:
            contenido_md: Contenido del archivo Markdown
            nombre_archivo: Nombre del archivo (opcional, usado como título si no hay frontmatter)

        Returns:
            dict: {
                'frontmatter': dict,
                'titulo': str,
                'contenido': str,
                'llwriter_meta': dict con 'tags' combinados (frontmatter + hashtags)
            }
        """
        lines = contenido_md.split('\n')

        # Detectar frontmatter YAML (--- al inicio)
        if lines and lines[0].strip() == '---':
            fin_frontmatter = None
            for i, line in enumerate(lines[1:], 1):
                if line.strip() == '---':
                    fin_frontmatter = i
                    break

            if fin_frontmatter:
                yaml_content = '\n'.join(lines[1:fin_frontmatter])
                try:
                    frontmatter = yaml.safe_load(yaml_content) or {}
                except yaml.YAMLError:
                    frontmatter = {}

                contenido_body = '\n'.join(lines[fin_frontmatter + 1:]).strip()
            else:
                frontmatter = {}
                contenido_body = contenido_md
        else:
            frontmatter = {}
            contenido_body = contenido_md

        # Extraer título del contenido (primer h1 # o del frontmatter)
        llwriter_meta = frontmatter.get(self.llwriter_meta_key, {})
        titulo = llwriter_meta.get('titulo')

        if not titulo:
            # Si hay nombre de archivo, usarlo como título (compatible con Obsidian)
            if nombre_archivo:
                # Quitar extensión .md
                titulo = nombre_archivo.replace('.md', '')
            else:
                # Buscar primer h1 en el contenido
                match = re.search(r'^#\s+(.+)$', contenido_body, re.MULTILINE)
                if match:
                    titulo = match.group(1).strip()
                else:
                    # Usar primera línea como título
                    primera_linea = contenido_body.strip().split('\n')[0]
                    titulo = primera_linea[:100]  # Limitar a 100 chars

        # Extraer hashtags del contenido
        hashtags_encontrados = self._extraer_hashtags(contenido_body)
        
        # Combinar tags del frontmatter con hashtags encontrados
        tags_frontmatter = llwriter_meta.get('tags', []) or []
        
        # Normalizar tags del frontmatter
        if isinstance(tags_frontmatter, str):
            tags_frontmatter = [tags_frontmatter]
        
        # Combinar y eliminar duplicados (case-insensitive pero preservar casing original)
        # Usar un dict para eliminar duplicados case-insensitive manteniendo el primero
        todos_los_tags_dict = {}
        for t in tags_frontmatter:
            if t:
                # Verificar que t sea un string, no un dict
                if isinstance(t, str):
                    lower_t = t.lower()
                    if lower_t not in todos_los_tags_dict:
                        todos_los_tags_dict[lower_t] = t  # Preservar casing original
                else:
                    # Si es dict u otro tipo, convertir a string o ignorar
                    print(f"[Storage] Advertencia: Tag no es string en {nombre_archivo}: {type(t)} = {t}")
                    if isinstance(t, dict) and 'nombre' in t:
                        # Si es un dict con campo 'nombre', usar ese valor
                        tag_str = str(t['nombre'])
                        lower_t = tag_str.lower()
                        if lower_t not in todos_los_tags_dict:
                            todos_los_tags_dict[lower_t] = tag_str
                    else:
                        # Intentar convertir a string, si no es posible ignorar
                        try:
                            tag_str = str(t)
                            lower_t = tag_str.lower()
                            if lower_t not in todos_los_tags_dict:
                                todos_los_tags_dict[lower_t] = tag_str
                        except Exception:
                            print(f"[Storage] Ignorando tag inválido en {nombre_archivo}: {t}")
                            continue
        
        # Agregar hashtags (ya están en lowercase)
        for h in hashtags_encontrados:
            if h not in todos_los_tags_dict:
                todos_los_tags_dict[h] = h
        
        # Crear llwriter_meta combinado
        llwriter_meta_combinado = dict(llwriter_meta)
        llwriter_meta_combinado['tags'] = sorted(list(todos_los_tags_dict.values()))

        return {
            'frontmatter': frontmatter,
            'titulo': titulo or 'Sin título',
            'contenido': contenido_body,
            'llwriter_meta': llwriter_meta_combinado
        }

    def convertir_wikilinks(self, contenido, nombre_archivo=None):
        """
        Convierte wikilinks de Obsidian a Markdown estándar para visualización.
        ![[imagen.png]] → ![imagen.png](/api/notas/assets/imagen.png)
        [[nota]] → [nota](/api/notas/ver/nota)

        Args:
            contenido: Texto Markdown con posibles wikilinks
            nombre_archivo: Nombre del archivo actual (para resolver rutas relativas)

        Returns:
            str: Contenido con wikilinks convertidos
        """
        # Convertir wikilinks de imágenes: ![[imagen.png]]
        # Soporta extensiones: png, jpg, jpeg, gif, webp, svg, bmp
        pattern_img = r'!\[\[([^\]]+\.(?:png|jpg|jpeg|gif|webp|svg|bmp))\]\]'

        def replacer_img(match):
            filename = match.group(1)
            # URL encode para nombres con espacios
            from urllib.parse import quote
            encoded = quote(filename)
            return f'![{filename}](/api/notas/assets/{encoded})'

        contenido = re.sub(pattern_img, replacer_img, contenido, flags=re.IGNORECASE)

        # Convertir wikilinks de notas: [[nombre nota]] o [[nombre nota|alias]]
        pattern_nota = r'\[\[([^\]|]+)(?:\|([^\]]+))?\]\]'

        def replacer_nota(match):
            nota_name = match.group(1).strip()
            alias = match.group(2)
            display_text = alias if alias else nota_name
            # Convertir nombre a formato URL (espacios → %20)
            from urllib.parse import quote
            encoded_name = quote(nota_name)
            return f'[{display_text}](/api/notas/ver/{encoded_name})'

        contenido = re.sub(pattern_nota, replacer_nota, contenido)

        return contenido

    def revertir_wikilinks(self, contenido):
        """
        Revierte URLs de LLWriter de vuelta a wikilinks de Obsidian.
        ![texto](/api/notas/assets/imagen.png) → ![[imagen.png]]
        [texto](/api/notas/ver/nota) → [[nota]]

        Args:
            contenido: Texto Markdown con URLs convertidas

        Returns:
            str: Contenido con wikilinks restaurados
        """
        # Revertir imágenes: ![texto](/api/notas/assets/imagen.png) → ![[imagen.png]]
        pattern_img = r'!\[([^\]]*)\]\(/api/notas/assets/([^)]+)\)'

        def replacer_img(match):
            # Decodificar URL para obtener nombre original
            from urllib.parse import unquote
            filename = unquote(match.group(2))
            return f'![[{filename}]]'

        contenido = re.sub(pattern_img, replacer_img, contenido, flags=re.IGNORECASE)

        # Revertir links de notas: [texto](/api/notas/ver/nota) → [[nota|texto]] o [[nota]]
        pattern_nota = r'\[([^\]]+)\]\(/api/notas/ver/([^)]+)\)'

        def replacer_nota(match):
            display_text = match.group(1)
            from urllib.parse import unquote
            nota_name = unquote(match.group(2))
            # Si el texto mostrado es diferente al nombre, usar alias
            if display_text and display_text != nota_name:
                return f'[[{nota_name}|{display_text}]]'
            return f'[[{nota_name}]]'

        contenido = re.sub(pattern_nota, replacer_nota, contenido)

        return contenido

    def parsear_markdown_con_wikilinks(self, contenido_md, nombre_archivo=None):
        """
        Parsea Markdown y convierte wikilinks para visualización.

        Returns:
            dict: Mismo formato que parsear_markdown pero con contenido convertido
        """
        datos = self.parsear_markdown(contenido_md, nombre_archivo)
        # Convertir wikilinks en el contenido para visualización
        datos['contenido'] = self.convertir_wikilinks(datos['contenido'], nombre_archivo)
        return datos

    def generar_markdown(self, nota_data):
        """
        Genera contenido Markdown a partir de datos de nota.
        
        Args:
            nota_data: dict con {
                'id': int,
                'titulo': str,
                'contenido': str,
                'etiquetas': list[str],
                'capitulos_ids': list[int],
                'creada_en': datetime/str (opcional),
                'actualizada_en': datetime/str (opcional)
            }
        
        Returns:
            str: Contenido Markdown completo con frontmatter
        """
        now = datetime.now().isoformat()
        
        frontmatter = {
            self.llwriter_meta_key: {
                'id': nota_data['id'],
                'titulo': nota_data['titulo'],
                'created': nota_data.get('creada_en', now),
                'updated': nota_data.get('actualizada_en', now),
                'tags': nota_data.get('etiquetas', []),
                'capitulos': nota_data.get('capitulos_ids', [])
            }
        }
        
        # Generar YAML
        yaml_content = yaml.dump(frontmatter, allow_unicode=True, sort_keys=False)

        # Construir documento completo
        contenido = nota_data.get('contenido', '')

        # Verificar si el contenido ya comienza con un H1 (para evitar duplicados)
        contenido_stripped = contenido.lstrip()
        tiene_h1 = contenido_stripped.startswith('# ')

        # Solo agregar título como H1 si no existe ya en el contenido
        if nota_data.get('titulo') and not tiene_h1:
            titulo_md = f"# {nota_data['titulo']}\n\n"
        else:
            titulo_md = ""

        markdown = f"""---
{yaml_content}---

{titulo_md}{contenido}
"""
        return markdown
    
    def guardar_nota(self, nota_data):
        """
        Guarda una nota como archivo Markdown.
        
        Args:
            nota_data: dict con datos de la nota
        
        Returns:
            dict: {'exito': bool, 'ruta': str, 'error': str (opcional)}
        """
        try:
            nombre_archivo = self._generar_nombre_archivo(
                nota_data.get('titulo', ''),
                nota_data.get('id')
            )
            ruta_archivo = self.notas_dir / nombre_archivo
            
            # Si ya existe un archivo con ese nombre, verificar si es de Obsidian o LLWriter
            if ruta_archivo.exists():
                # Leer archivo existente para verificar si tiene llwriter_meta
                with open(ruta_archivo, 'r', encoding='utf-8') as f:
                    existente = self.parsear_markdown(f.read(), nombre_archivo)
                
                existente_meta = existente.get('llwriter_meta', {})
                
                # Si NO tiene llwriter_meta (archivo de Obsidian), sobrescribirlo
                if not existente_meta:
                    # Es un archivo de Obsidian, sobrescribir (no generar nuevo nombre)
                    pass  # Sobrescribir el archivo existente
                elif existente_meta.get('id') != nota_data.get('id'):
                    # Es otra nota de LLWriter, generar nombre con contador (Titulo 2.md, Titulo 3.md)
                    base_nombre = nota_data.get('titulo', 'nota')
                    contador = 1
                    while True:
                        nombre_archivo = f"{base_nombre} {contador}.md"
                        ruta_archivo = self.notas_dir / nombre_archivo
                        if not ruta_archivo.exists():
                            break
                        contador += 1
            
            # Generar y escribir contenido
            markdown = self.generar_markdown(nota_data)
            
            with open(ruta_archivo, 'w', encoding='utf-8') as f:
                f.write(markdown)
            
            return {
                'exito': True,
                'ruta': str(ruta_archivo),
                'nombre_archivo': nombre_archivo
            }
            
        except Exception as e:
            return {
                'exito': False,
                'error': str(e)
            }
    
    def leer_nota(self, ruta_o_id, convertir_wikilinks=False):
        """
        Lee una nota desde archivo.
        
        Args:
            ruta_o_id: str (ruta completa) o int (id de nota)
            convertir_wikilinks: bool - Si True, convierte wikilinks a Markdown estándar
        
        Returns:
            dict: Datos de la nota o None si no existe
        """
        try:
            if isinstance(ruta_o_id, int) or (isinstance(ruta_o_id, str) and ruta_o_id.isdigit()):
                # Buscar por ID
                nota_id = int(ruta_o_id)
                for archivo in self.notas_dir.glob('*.md'):
                    with open(archivo, 'r', encoding='utf-8') as f:
                        datos = self.parsear_markdown(f.read(), archivo.name)
                    if datos.get('llwriter_meta', {}).get('id') == nota_id:
                        datos['ruta'] = str(archivo)
                        datos['nombre_archivo'] = archivo.name
                        # Convertir wikilinks si se solicita
                        if convertir_wikilinks:
                            datos['contenido'] = self.convertir_wikilinks(datos['contenido'], archivo.name)
                        return datos
                return None
            else:
                # Leer por ruta
                ruta = Path(ruta_o_id)
                if not ruta.exists():
                    return None
                
                with open(ruta, 'r', encoding='utf-8') as f:
                    contenido = f.read()
                
                datos = self.parsear_markdown(contenido, ruta.name)
                datos['ruta'] = str(ruta)
                datos['nombre_archivo'] = ruta.name
                # Convertir wikilinks si se solicita
                if convertir_wikilinks:
                    datos['contenido'] = self.convertir_wikilinks(datos['contenido'], ruta.name)
                return datos
                
        except Exception as e:
            print(f"Error leyendo nota {ruta_o_id}: {e}")
            return None
    
    def eliminar_nota(self, ruta_o_id):
        """
        Elimina una nota.
        
        Args:
            ruta_o_id: str (ruta) o int (id)
        
        Returns:
            bool: True si se eliminó, False si no
        """
        try:
            if isinstance(ruta_o_id, int) or (isinstance(ruta_o_id, str) and ruta_o_id.isdigit()):
                # Buscar por ID
                datos = self.leer_nota(ruta_o_id)
                if datos and datos.get('ruta'):
                    Path(datos['ruta']).unlink()
                    return True
                return False
            else:
                # Eliminar por ruta
                ruta = Path(ruta_o_id)
                if ruta.exists():
                    ruta.unlink()
                    return True
                return False
        except Exception as e:
            print(f"Error eliminando nota {ruta_o_id}: {e}")
            return False
    
    def listar_todas(self):
        """
        Lista todas las notas en el directorio.
        
        Returns:
            list: Lista de dicts con datos de cada nota
        """
        notas = []
        
        for archivo in self.notas_dir.rglob('*.md'):
            try:
                with open(archivo, 'r', encoding='utf-8') as f:
                    contenido = f.read()
                
                datos = self.parsear_markdown(contenido, archivo.name)
                datos['ruta'] = str(archivo)
                datos['nombre_archivo'] = archivo.name
                datos['mtime'] = archivo.stat().st_mtime
                
                notas.append(datos)
            except Exception as e:
                print(f"Error leyendo {archivo}: {e}")
                continue
        
        return notas
    
    def buscar_por_etiqueta(self, etiqueta):
        """Busca notas por etiqueta."""
        notas = self.listar_todas()
        return [
            n for n in notas 
            if etiqueta in n.get('llwriter_meta', {}).get('tags', [])
        ]
    
    def buscar_por_capitulo(self, capitulo_id):
        """Busca notas vinculadas a un capítulo."""
        notas = self.listar_todas()
        return [
            n for n in notas 
            if capitulo_id in n.get('llwriter_meta', {}).get('capitulos', [])
        ]
