#!/usr/bin/env python3
"""
Migración para renombrar la etiqueta 'Capitulos' a 'Este capitulo'
"""

import sys
import os

# Agregar el directorio del proyecto al path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app import app, db, Etiqueta

def migrar_etiqueta_capitulos():
    """Renombra la etiqueta 'Capitulos' a 'Este capitulo' si existe"""
    with app.app_context():
        etiqueta_capitulos = Etiqueta.query.filter_by(nombre='Capitulos').first()
        
        if etiqueta_capitulos:
            print(f"Encontrada etiqueta 'Capitulos' con ID {etiqueta_capitulos.id}")
            
            # Verificar si ya existe 'Este capitulo'
            etiqueta_este_capitulo = Etiqueta.query.filter_by(nombre='Este capitulo').first()
            
            if etiqueta_este_capitulo:
                print("La etiqueta 'Este capitulo' ya existe. Eliminando 'Capitulos'...")
                db.session.delete(etiqueta_capitulos)
                db.session.commit()
                print("Etiqueta 'Capitulos' eliminada.")
            else:
                print("Renombrando 'Capitulos' a 'Este capitulo'...")
                etiqueta_capitulos.nombre = 'Este capitulo'
                db.session.commit()
                print("Etiqueta renombrada exitosamente.")
        else:
            print("No se encontró la etiqueta 'Capitulos'. No se requiere migración.")
        
        # Verificar etiquetas actuales
        print("\nEtiquetas actuales:")
        etiquetas = Etiqueta.query.all()
        for etiqueta in etiquetas:
            print(f"  - {etiqueta.nombre} ({etiqueta.color})")

if __name__ == '__main__':
    migrar_etiqueta_capitulos()
