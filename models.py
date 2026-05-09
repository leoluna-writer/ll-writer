"""
Modelos de base de datos para LL Writer
Usa SQLAlchemy para gestionar Notas, Comentarios, Capítulos, Metadatos, Configuración y Backups
"""

from flask_sqlalchemy import SQLAlchemy
from datetime import datetime
import json

db = SQLAlchemy()

class Usuario(db.Model):
    """Modelo para usuarios del sistema"""
    __tablename__ = 'usuarios'

    id = db.Column(db.Integer, primary_key=True)
    nombre = db.Column(db.String(100), unique=True, nullable=False)
    creado_en = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'nombre': self.nombre,
            'creado_en': self.creado_en.isoformat() if self.creado_en else None
        }

class Metadatos(db.Model):
    """Modelo para metadatos del libro"""
    __tablename__ = 'metadatos'
    
    id = db.Column(db.Integer, primary_key=True)
    titulo = db.Column(db.String(500), nullable=True)
    autor = db.Column(db.String(500), nullable=True)
    sinopsis = db.Column(db.Text, nullable=True)
    idioma = db.Column(db.String(10), default='es')
    derechos = db.Column(db.Text, nullable=True)
    actualizado_en = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    def to_dict(self):
        return {
            'titulo': self.titulo,
            'autor': self.autor,
            'sinopsis': self.sinopsis,
            'idioma': self.idioma,
            'derechos': self.derechos
        }

class Configuracion(db.Model):
    """Modelo para configuración general"""
    __tablename__ = 'configuracion'
    
    id = db.Column(db.Integer, primary_key=True)
    clave = db.Column(db.String(100), unique=True, nullable=False)
    valor = db.Column(db.Text, nullable=False)
    actualizado_en = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    def to_dict(self):
        try:
            return json.loads(self.valor)
        except:
            return self.valor

class Capitulo(db.Model):
    """Modelo para capítulos del libro"""
    __tablename__ = 'capitulos'

    id = db.Column(db.Integer, primary_key=True)
    orden = db.Column(db.Integer, unique=True, nullable=False)
    titulo = db.Column(db.String(500), nullable=False)
    ruta = db.Column(db.String(500), nullable=True)  # Ruta del archivo HTML
    contenido = db.Column(db.Text, nullable=True)
    estado = db.Column(db.String(50), default='borrador')
    creado_en = db.Column(db.DateTime, default=datetime.utcnow)
    actualizado_en = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'orden': self.orden,
            'titulo': self.titulo,
            'ruta': self.ruta,
            'contenido': self.contenido,
            'estado': self.estado
        }

class Backup(db.Model):
    """Modelo para backups de capítulos"""
    __tablename__ = 'backups'
    
    id = db.Column(db.Integer, primary_key=True)
    capitulo_id = db.Column(db.Integer, db.ForeignKey('capitulos.id', ondelete='CASCADE'), nullable=False)
    contenido = db.Column(db.Text, nullable=False)
    version = db.Column(db.Integer, nullable=False)
    creado_en = db.Column(db.DateTime, default=datetime.utcnow)
    
    capitulo = db.relationship('Capitulo', backref=db.backref('backups', lazy=True, cascade='all, delete-orphan'))
    
    def to_dict(self):
        return {
            'id': self.id,
            'capitulo_id': self.capitulo_id,
            'contenido': self.contenido,
            'version': self.version,
            'creado_en': self.creado_en.isoformat() if self.creado_en else None
        }

class TemaPreset(db.Model):
    """Modelo para presets de temas"""
    __tablename__ = 'tema_presets'
    
    id = db.Column(db.Integer, primary_key=True)
    nombre = db.Column(db.String(100), unique=True, nullable=False)
    colores = db.Column(db.Text, nullable=False)  # JSON con colores
    creado_en = db.Column(db.DateTime, default=datetime.utcnow)
    
    def to_dict(self):
        try:
            return {
                'nombre': self.nombre,
                **json.loads(self.colores)
            }
        except:
            return {'nombre': self.nombre}

class Nota(db.Model):
    """Modelo para notas generales vinculadas a capítulos"""
    __tablename__ = 'notas'

    id = db.Column(db.Integer, primary_key=True)
    capitulo_id = db.Column(db.Integer, db.ForeignKey('capitulos.id', ondelete='SET NULL'), nullable=True)  # Mantenido por compatibilidad
    usuario_id = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True)
    titulo = db.Column(db.String(200), nullable=False)
    contenido = db.Column(db.Text, nullable=True)  # Contenido en Markdown
    creada_en = db.Column(db.DateTime, default=datetime.utcnow)
    actualizada_en = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    capitulo = db.relationship('Capitulo', backref=db.backref('notas', lazy=True))
    usuario = db.relationship('Usuario', backref=db.backref('notas', lazy=True))
    etiquetas = db.relationship('NotaEtiqueta', back_populates='nota', cascade='all, delete-orphan')
    capitulos = db.relationship('NotaCapitulo', back_populates='nota', cascade='all, delete-orphan')

    def to_dict(self):
        return {
            'id': self.id,
            'capitulo_id': self.capitulo_id,
            'usuario_id': self.usuario_id,
            'usuario_nombre': self.usuario.nombre if self.usuario else None,
            'titulo': self.titulo,
            'contenido': self.contenido,
            'etiquetas': [nota_etiqueta.etiqueta.nombre for nota_etiqueta in self.etiquetas],
            'capitulos_ids': [nc.capitulo_id for nc in self.capitulos],
            'creada_en': self.creada_en.isoformat() if self.creada_en else None,
            'actualizada_en': self.actualizada_en.isoformat() if self.actualizada_en else None
        }

class Etiqueta(db.Model):
    """Modelo para etiquetas de notas"""
    __tablename__ = 'etiquetas'

    id = db.Column(db.Integer, primary_key=True)
    nombre = db.Column(db.String(100), unique=True, nullable=False)
    color = db.Column(db.String(7), default='#6366f1')  # Color hex
    protegida = db.Column(db.Boolean, default=False)  # No se puede editar/eliminar
    creada_en = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'nombre': self.nombre,
            'color': self.color,
            'protegida': self.protegida,
            'creada_en': self.creada_en.isoformat() if self.creada_en else None
        }

class NotaEtiqueta(db.Model):
    """Tabla de relación many-to-many entre notas y etiquetas"""
    __tablename__ = 'nota_etiquetas'

    id = db.Column(db.Integer, primary_key=True)
    nota_id = db.Column(db.Integer, db.ForeignKey('notas.id', ondelete='CASCADE'), nullable=False)
    etiqueta_id = db.Column(db.Integer, db.ForeignKey('etiquetas.id', ondelete='CASCADE'), nullable=False)

    nota = db.relationship('Nota', back_populates='etiquetas')
    etiqueta = db.relationship('Etiqueta')

class NotaCapitulo(db.Model):
    """Tabla de relación many-to-many entre notas y capítulos"""
    __tablename__ = 'nota_capitulos'

    id = db.Column(db.Integer, primary_key=True)
    nota_id = db.Column(db.Integer, db.ForeignKey('notas.id', ondelete='CASCADE'), nullable=False)
    capitulo_id = db.Column(db.Integer, db.ForeignKey('capitulos.id', ondelete='CASCADE'), nullable=False)

    nota = db.relationship('Nota', back_populates='capitulos')
    capitulo = db.relationship('Capitulo')

class Comentario(db.Model):
    """Modelo para comentarios vinculados a posiciones de texto específicas"""
    __tablename__ = 'comentarios'

    id = db.Column(db.Integer, primary_key=True)
    texto_original = db.Column(db.Text, nullable=False)  # Texto seleccionado
    comentario = db.Column(db.Text, nullable=False)  # Comentario del usuario
    posicion_inicio = db.Column(db.Integer, nullable=True)  # Índice de inicio (obsoleto)
    posicion_fin = db.Column(db.Integer, nullable=True)  # Índice de fin (obsoleto)
    vinculo_capitulo = db.Column(db.String(500), nullable=False)  # Ruta del capítulo
    autor = db.Column(db.String(100), nullable=True)  # Autor del comentario (obsoleto)
    usuario_id = db.Column(db.Integer, db.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True)
    estado = db.Column(db.String(20), default='activo')  # 'activo', 'resuelto'
    marcador_id = db.Column(db.String(100), nullable=True)  # ID único del marcador en el DOM
    fecha_creacion = db.Column(db.DateTime, default=datetime.utcnow)
    fecha_modificacion = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    usuario = db.relationship('Usuario', backref=db.backref('comentarios', lazy=True))

    def to_dict(self):
        return {
            'id': self.id,
            'textoOriginal': self.texto_original,
            'comentario': self.comentario,
            'posicionInicio': self.posicion_inicio,
            'posicionFin': self.posicion_fin,
            'vinculoCapitulo': self.vinculo_capitulo,
            'autor': self.autor,
            'usuario_id': self.usuario_id,
            'usuario_nombre': self.usuario.nombre if self.usuario else None,
            'estado': self.estado,
            'marcadorId': self.marcador_id,
            'fechaCreacion': self.fecha_creacion.isoformat() if self.fecha_creacion else None,
            'fechaModificacion': self.fecha_modificacion.isoformat() if self.fecha_modificacion else None
        }

