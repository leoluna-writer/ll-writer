"""
File watcher para detectar cambios en archivos de notas.
Detecta modificaciones hechas por Obsidian u otros editores externos.
"""

import time
import threading
from pathlib import Path

try:
    from watchdog.observers import Observer
    from watchdog.events import FileSystemEventHandler, FileModifiedEvent, FileCreatedEvent, FileDeletedEvent
    WATCHDOG_AVAILABLE = True
except ImportError:
    WATCHDOG_AVAILABLE = False


class NotasEventHandler(FileSystemEventHandler):
    """Handler para eventos del file system."""
    
    def __init__(self, index, socketio=None):
        self.index = index
        self.socketio = socketio
        self._debounce_timers = {}
        self._debounce_lock = threading.Lock()
    
    def _debounce(self, ruta, callback, delay=0.5):
        """Evita múltiples actualizaciones rápidas del mismo archivo."""
        with self._debounce_lock:
            # Cancelar timer anterior si existe
            if ruta in self._debounce_timers:
                self._debounce_timers[ruta].cancel()
            
            # Crear nuevo timer
            timer = threading.Timer(delay, callback)
            self._debounce_timers[ruta] = timer
            timer.start()
    
    def _procesar_cambio(self, ruta):
        """Procesa un cambio detectado."""
        if not ruta.endswith('.md'):
            return
        
        print(f"Cambio detectado: {ruta}")
        
        # Actualizar índice
        self.index.notificar_cambio(ruta)
        
        # Notificar a clientes conectados vía WebSocket
        if self.socketio:
            nota = self.index.obtener_por_ruta(ruta)
            if nota:
                self.socketio.emit('nota_actualizada_externa', {
                    'id': nota['id'],
                    'titulo': nota['titulo'],
                    'ruta': ruta,
                    'fuente': 'obsidian'
                })
    
    def on_modified(self, event):
        print(f"[DEBUG Watcher] Evento MODIFIED: {event.src_path}, is_dir={event.is_directory}")
        if not event.is_directory and event.src_path.endswith('.md'):
            self._debounce(event.src_path, lambda: self._procesar_cambio(event.src_path))
    
    def on_created(self, event):
        print(f"[DEBUG Watcher] Evento CREATED: {event.src_path}, is_dir={event.is_directory}")
        if not event.is_directory and event.src_path.endswith('.md'):
            self._debounce(event.src_path, lambda: self._procesar_cambio(event.src_path), delay=0.2)
    
    def on_deleted(self, event):
        print(f"[DEBUG Watcher] Evento DELETED: {event.src_path}, is_dir={event.is_directory}")
        if not event.is_directory and event.src_path.endswith('.md'):
            print(f"[Watcher] Archivo MD eliminado: {event.src_path}")
            # Actualizar el índice inmediatamente
            self.index.notificar_cambio(event.src_path)
            print(f"[Watcher] Índice actualizado después de eliminación")
            
            if self.socketio:
                self.socketio.emit('nota_eliminada_externa', {
                    'ruta': event.src_path
                })
    
    def on_moved(self, event):
        """Detecta renombrado de archivos."""
        if event.src_path.endswith('.md'):
            # Eliminar referencia antigua
            self.index.notificar_cambio(event.src_path)
        
        if event.dest_path.endswith('.md'):
            # Agregar referencia nueva
            self._debounce(event.dest_path, lambda: self._procesar_cambio(event.dest_path))


class NotasWatcher:
    """
    Watcher de archivos para el directorio de notas.
    Usa watchdog si está disponible, o polling como fallback.
    """
    
    def __init__(self, notas_dir, index, socketio=None):
        self.notas_dir = Path(notas_dir)
        self.index = index
        self.socketio = socketio
        self.observer = None
        self._polling_thread = None
        self._stop_polling = threading.Event()
    
    def iniciar(self):
        """Inicia el file watching."""
        if WATCHDOG_AVAILABLE:
            self._iniciar_watchdog()
        else:
            self._iniciar_polling()
    
    def detener(self):
        """Detiene el file watching."""
        if self.observer:
            self.observer.stop()
            self.observer.join()
        
        if self._polling_thread:
            self._stop_polling.set()
            self._polling_thread.join()
    
    def _iniciar_watchdog(self):
        """Inicia watching con watchdog (nativo del SO)."""
        print("Iniciando file watcher con watchdog...")
        
        event_handler = NotasEventHandler(self.index, self.socketio)
        self.observer = Observer()
        self.observer.schedule(event_handler, str(self.notas_dir), recursive=True)
        self.observer.start()
        
        print(f"Watcher activo en: {self.notas_dir}")
    
    def _iniciar_polling(self):
        """Inicia watching con polling (fallback)."""
        print("Watchdog no disponible, usando polling cada 5 segundos...")
        
        self._stop_polling.clear()
        self._polling_thread = threading.Thread(target=self._polling_loop)
        self._polling_thread.daemon = True
        self._polling_thread.start()
    
    def _polling_loop(self):
        """Loop de polling para detectar cambios."""
        intervalo = 5  # segundos
        
        while not self._stop_polling.is_set():
            try:
                # Forzar sincronización de cambios
                self.index.cargar(forzar=False)
                
                # Notificar si hubo cambios
                if self.socketio:
                    pass  # Los cambios ya se notifican en index._sincronizar_cambios()
                
            except Exception as e:
                print(f"Error en polling: {e}")
            
            self._stop_polling.wait(intervalo)
