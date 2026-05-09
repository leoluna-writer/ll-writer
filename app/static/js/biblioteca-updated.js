/**
 * LL Writer - Módulo de Biblioteca de Capítulos
 * Gestión completa de capítulos: crear, mover, duplicar, renombrar, eliminar
 */

// ==================== FUNCIONES AUXILIARES ====================
// Definir primero para que esté disponible globalmente
function mostrarNotificacion(mensaje, tipo = 'info') {
    const notificacion = document.createElement('div');
    notificacion.className = `notificacion notificacion-${tipo}`;
    notificacion.textContent = mensaje;
    document.body.appendChild(notificacion);
    setTimeout(() => { notificacion.style.opacity = '1'; }, 10);
    setTimeout(() => {
        notificacion.style.opacity = '0';
        setTimeout(() => { if (notificacion.parentNode) notificacion.parentNode.removeChild(notificacion); }, 300);
    }, 3000);
}

// ==================== ESTADO GLOBAL DE BIBLIOTECA ====================
// Crear estado propio si no existe estadoGlobal
const bibliotecaEstado = {
    rutaActual: '',
    capituloActual: '',
    expandedFolders: new Set(),
    selectedItems: new Set(),
    contenidoGuardado: '', // Para comparar si hay cambios
    modificado: false,
    guardadoActual: null, // AbortController para cancelar guardados anteriores
    ultimoLlamadoGuardado: 0 // Timestamp del último llamado
};

// Si existe estadoGlobal, usarlo
if (window.estadoGlobal) {
    Object.assign(bibliotecaEstado, window.estadoGlobal);
}

// Asegurar que selectedItems exista en el estado global
if (!bibliotecaEstado.selectedItems) {
    bibliotecaEstado.selectedItems = new Set();
}

// Función para actualizar estado guardado
function actualizarEstadoGuardado(estado_str) {
    const statusElement = document.getElementById('status-guardado');
    if (!statusElement) return;

    // Actualizar estado global
    bibliotecaEstado.modificado = (estado_str === 'Modificado');

    statusElement.textContent = estado_str;
    statusElement.className = 'status-item status-' + estado_str.toLowerCase();
}

function verificarModificaciones() {
    if (!bibliotecaEstado.capituloActual) return;

    let contenidoActual = '';
    if (window.tiptapEditor) {
        contenidoActual = window.tiptapEditor.getContent();
    }

    // Comparar con el contenido guardado
    if (contenidoActual !== bibliotecaEstado.contenidoGuardado) {
        if (!bibliotecaEstado.modificado) {
            actualizarEstadoGuardado('Modificado');
        }
    } else {
        if (bibliotecaEstado.modificado) {
            actualizarEstadoGuardado('Guardado');
        }
    }
}


// ==================== CARGAR ÁRBOL DE CAPÍTULOS ====================
async function cargarArbolCapitulos() {
    try {
        const res = await fetch('/api/capitulos/listar');
        const data = await res.json();

        if (data.status === 'success') {
            bibliotecaEstado.rutaActual = '';
            renderizarArbol(data.items, null);
            actualizarBreadcrumb('');
        }
    } catch (error) {
        console.error('Error al cargar árbol de capítulos:', error);
    }
}

function renderizarArbol(items, container) {
    if (!container) {
        container = document.getElementById('arbol-capitulos');
        container.innerHTML = '';
    }

    items.forEach(item => {
        const li = crearItemArbol(item);
        container.appendChild(li);
    });
    
    console.log('✅ Árbol renderizado con', items.length, 'elementos');
}

function crearItemArbol(item) {
    const li = document.createElement('li');
    li.className = 'tree-item';
    li.dataset.ruta = item.ruta;
    li.dataset.es_carpeta = item.es_carpeta;
    li.dataset.nombre = item.nombre;

    // Agregar clase de estado para carpetas (inicialmente colapsada)
    if (item.es_carpeta) {
        li.classList.add('is-collapsed');
    }

    const content = document.createElement('div');
    content.className = 'tree-item-content';

    // Checkbox para selección múltiple
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'tree-checkbox';
    checkbox.dataset.ruta = item.ruta;
    checkbox.checked = bibliotecaEstado.selectedItems.has(item.ruta);
    checkbox.addEventListener('change', (e) => {
        e.stopPropagation();
        toggleSeleccionItem(item.ruta, e.target.checked);
    });
    checkbox.addEventListener('click', (e) => e.stopPropagation());
    content.appendChild(checkbox);

    // Ícono expandible para carpetas
    if (item.es_carpeta) {
        const expandIcon = document.createElement('span');
        expandIcon.className = 'tree-expand';
        expandIcon.innerHTML = '▶';
        expandIcon.setAttribute('draggable', 'false');
        expandIcon.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleCarpeta(item.ruta, li);
        });
        content.appendChild(expandIcon);

        const folderIcon = document.createElement('span');
        folderIcon.className = 'tree-icon folder';
        folderIcon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 16px; height: 16px;"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>`;
        folderIcon.setAttribute('draggable', 'false');
        content.appendChild(folderIcon);
    } else {
        const fileIcon = document.createElement('span');
        fileIcon.className = 'tree-icon';
        fileIcon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 16px; height: 16px;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>`;
        fileIcon.setAttribute('draggable', 'false');
        content.appendChild(fileIcon);
    }

    // Nombre (sin extensión para archivos)
    const nameSpan = document.createElement('span');
    nameSpan.className = 'tree-name';
    nameSpan.textContent = item.nombre_display || (item.es_carpeta ? item.nombre : item.nombre.replace('.html', ''));
    nameSpan.dataset.ruta = item.ruta;
    nameSpan.dataset.nombreOriginal = item.nombre_display || (item.es_carpeta ? item.nombre : item.nombre.replace('.html', ''));
    nameSpan.dataset.esCarpeta = item.es_carpeta;
    content.appendChild(nameSpan);

    // Botones de acciones (tres puntos)
    const actions = document.createElement('div');
    actions.className = 'tree-actions';
    actions.innerHTML = `
        <button type="button" class="tree-action-btn" draggable="false" title="Más opciones" onclick="event.stopPropagation(); mostrarMenuContextual(event, '${item.ruta}', ${item.es_carpeta}, '${item.nombre.replace(/'/g, "\\'").replace('.html', '')}')">⋮</button>
    `;
    content.appendChild(actions);

    li.appendChild(content);

    // Agregar sub-lista para carpetas
    if (item.es_carpeta) {
        const subList = document.createElement('ul');
        subList.className = 'tree-children';
        // Generar ID seguro para DOM: reemplazar caracteres problemáticos
        const safeId = `tree-${item.ruta.replace(/[\/\s\.\:\,\;\(\)\[\]\{\}]/g, '_')}`;
        subList.id = safeId;
        subList.style.display = 'none';
        
                
        li.appendChild(subList);
    }

    // Drag & Drop
    li.draggable = true;
    li.draggableElement = true; // Marcar para identificar
    li.dataset.ruta = item.ruta;
    li.dataset.esCarpeta = item.es_carpeta;
    li.addEventListener('dragstart', (e) => manejarDragStart(e, item));
    li.addEventListener('dragover', manejarDragOver);
    li.addEventListener('dragleave', manejarDragLeave);
    li.addEventListener('drop', (e) => manejarDrop(e, item));
    li.addEventListener('dragend', manejarDragEnd);
    
    // Atajo F2 para renombrar
    li.addEventListener('keydown', (e) => {
        if (e.key === 'F2') {
            e.preventDefault();
            iniciarRenombradoInline(nameSpan);
        }
    });

    // Click para abrir (solo si no se hizo click en el checkbox)
    if (item.es_carpeta) {
        content.addEventListener('click', (e) => {
            // Evitar interferencia con checkbox y otros elementos interactivos
            if (e.target.type !== 'checkbox' && !e.target.closest('.tree-checkbox') && !e.target.closest('.tree-actions')) {
                toggleCarpeta(item.ruta, li);
            }
        });
        content.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            iniciarRenombradoInline(nameSpan);
        });
    } else {
        content.addEventListener('click', (e) => {
            // Evitar interferencia con checkbox y otros elementos interactivos
            if (e.target.type !== 'checkbox' && !e.target.closest('.tree-checkbox') && !e.target.closest('.tree-actions')) {
                abrirCapituloBiblioteca(item.ruta);
            }
        });
        content.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            iniciarRenombradoInline(nameSpan);
        });
    }

    return li;
}

// Función para manejar el menú contextual
function manejarMenuContextual(e, ruta, esCarpeta, nombre) {
    e.preventDefault();
    
    // Remover menús anteriores
    document.querySelectorAll('.context-menu').forEach(menu => menu.remove());
    
    const menu = document.createElement('div');
    menu.className = 'context-menu';
    menu.style.position = 'fixed';
    menu.style.left = e.pageX + 'px';
    menu.style.top = e.pageY + 'px';
    menu.style.zIndex = '10000';
    menu.style.background = 'white';
    menu.style.border = '1px solid #ccc';
    menu.style.borderRadius = '4px';
    menu.style.boxShadow = '0 2px 10px rgba(0,0,0,0.1)';
    menu.style.padding = '4px 0';
    
    // Opciones del menú
    const opciones = [];
    
    if (esCarpeta) {
        opciones.push({ texto: '📁 Abrir carpeta', accion: () => abrirCarpeta(ruta) });
        opciones.push({ texto: '✏️ Renombrar carpeta', accion: () => renombrarCarpeta(ruta) });
        opciones.push({ texto: '🗑️ Eliminar carpeta', accion: () => eliminarCarpeta(ruta) });
    } else {
        opciones.push({ texto: '📝 Abrir capítulo', accion: () => abrirCapitulo(ruta) });
        opciones.push({ texto: '✏️ Renombrar capítulo', accion: () => renombrarCapitulo(ruta) });
        opciones.push({ texto: '🗑️ Eliminar capítulo', accion: () => eliminarCapitulo(ruta) });
    }
    
    // Agregar opción de mover si está en una carpeta
    if (ruta.includes('/')) {
        opciones.push({ texto: '📤 Mover a raíz', accion: () => moverItem(ruta, '') });
    }
    
    opciones.forEach(opcion => {
        const itemMenu = document.createElement('div');
        itemMenu.style.padding = '8px 16px';
        itemMenu.style.cursor = 'pointer';
        itemMenu.style.fontSize = '14px';
        itemMenu.innerHTML = opcion.texto;
        
        itemMenu.addEventListener('click', () => {
            opcion.accion();
            menu.remove();
        });
        
        itemMenu.addEventListener('mouseenter', () => {
            itemMenu.style.background = '#f0f0f0';
        });
        
        itemMenu.addEventListener('mouseleave', () => {
            itemMenu.style.background = 'white';
        });
        
        menu.appendChild(itemMenu);
    });
    
    document.body.appendChild(menu);
    
    // Cerrar menú al hacer clic fuera
    setTimeout(() => {
        document.addEventListener('click', function cerrarMenu() {
            menu.remove();
            document.removeEventListener('click', cerrarMenu);
        });
    }, 100);
}

// ==================== SELECCIÓN MÚLTIPLE ====================
function toggleSeleccionItem(ruta, seleccionado) {
    if (seleccionado) {
        bibliotecaEstado.selectedItems.add(ruta);
    } else {
        bibliotecaEstado.selectedItems.delete(ruta);
    }
    actualizarBarraAccionesLote();
}

function limpiarSeleccion() {
    bibliotecaEstado.selectedItems.clear();
    document.querySelectorAll('.tree-checkbox').forEach(cb => cb.checked = false);
    actualizarBarraAccionesLote();
}

function actualizarBarraAccionesLote() {
    const barra = document.getElementById('barra-acciones-lote');
    if (!barra) return;

    const count = bibliotecaEstado.selectedItems.size;
    if (count > 0) {
        barra.style.display = 'flex';
        barra.querySelector('.acciones-lote-count').textContent = `${count} seleccionado(s)`;
    } else {
        barra.style.display = 'none';
    }
}

// ==================== FUNCIONES AUXILIARES PARA LOTE ====================
async function verificarSiEsCarpeta(ruta) {
    try {
        // Intentar obtener información del elemento
        const res = await fetch(`/api/capitulos/info/${ruta}`);
        if (res.ok) {
            const data = await res.json();
            return data.es_carpeta;
        }
    } catch (error) {
        // Fallback a heurística si la API no está disponible
    }
    
    // Fallback: heurística mejorada
    return !ruta.includes('.') || ruta.endsWith('/');
}

async function listarContenidoCarpeta(ruta) {
    try {
        const res = await fetch(`/api/capitulos/listar/${ruta}`);
        const data = await res.json();
        if (data.status === 'success') {
            return data.items;
        }
    } catch (error) {
        console.error('Error al listar contenido de carpeta:', error);
    }
    return [];
}

async function contarElementosCarpeta(ruta) {
    const contenido = await listarContenidoCarpeta(ruta);
    let total = contenido.length;
    
    // Contar recursivamente subcarpetas
    for (const item of contenido) {
        if (item.es_carpeta) {
            total += await contarElementosCarpeta(item.ruta);
        }
    }
    
    return total;
}

// ==================== ACCIONES EN LOTE ====================
async function eliminarSeleccionados() {
    const rutas = Array.from(bibliotecaEstado.selectedItems);
    if (rutas.length === 0) return;

    // Analizar selección: separar carpetas y archivos
    const carpetas = [];
    const archivos = [];
    
    for (const ruta of rutas) {
        const esCarpeta = await verificarSiEsCarpeta(ruta);
        if (esCarpeta) {
            carpetas.push(ruta);
        } else {
            archivos.push(ruta);
        }
    }

    // Confirmación especial para carpetas
    if (carpetas.length > 0) {
        let mensajeConfirmacion = '';
        
        if (carpetas.length === 1) {
            const carpeta = carpetas[0];
            const numElementos = await contarElementosCarpeta(carpeta);
            const nombreCarpeta = carpeta.split('/').pop();
            
            if (numElementos > 0) {
                mensajeConfirmacion = `¿Eliminar la carpeta "${nombreCarpeta}" y ${numElementos} elemento(s) dentro? Esta acción no se puede deshacer.`;
            } else {
                mensajeConfirmacion = `¿Eliminar la carpeta vacía "${nombreCarpeta}"? Esta acción no se puede deshacer.`;
            }
        } else {
            // Múltiples carpetas
            let totalElementos = 0;
            for (const carpeta of carpetas) {
                totalElementos += await contarElementosCarpeta(carpeta);
            }
            
            mensajeConfirmacion = `¿Eliminar ${carpetas.length} carpeta(s) con ${totalElementos} elemento(s) en total? Esta acción no se puede deshacer.`;
        }
        
        if (!confirm(mensajeConfirmacion)) return;
    }

    // Confirmación para archivos (si hay archivos y no hay carpetas)
    if (archivos.length > 0 && carpetas.length === 0) {
        const mensaje = archivos.length === 1
            ? `¿Eliminar "${archivos[0].split('/').pop().replace('.html', '')}"?`
            : `¿Eliminar ${archivos.length} archivo(s)? Esta acción no se puede deshacer.`;
        
        if (!confirm(mensaje)) return;
    }

    // Ejecutar eliminación
    let eliminados = 0;
    let errores = 0;

    // Eliminar carpetas recursivamente
    for (const carpeta of carpetas) {
        try {
            const resultado = await eliminarCarpetaRecursiva(carpeta);
            if (resultado.success) {
                eliminados += resultado.eliminados;
            } else {
                errores++;
            }
        } catch (error) {
            console.error(`Error al eliminar carpeta ${carpeta}:`, error);
            errores++;
        }
    }

    // Eliminar archivos normales
    for (const archivo of archivos) {
        try {
            const res = await fetch('/api/capitulos/eliminar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ruta: archivo })
            });
            const data = await res.json();

            if (data.status === 'success') {
                eliminados++;
            } else {
                errores++;
            }
        } catch (error) {
            console.error(`Error al eliminar archivo ${archivo}:`, error);
            errores++;
        }
    }

    limpiarSeleccion();
    await cargarArbolCapitulos();

    // Notificación final
    if (errores === 0) {
        const tipoMensaje = carpetas.length > 0 ? 'elemento(s)' : 'archivo(s)';
        mostrarNotificacion(`${eliminados} ${tipoMensaje} eliminado(s)`, 'success');
    } else {
        mostrarNotificacion(`${eliminados} eliminado(s), ${errores} error(es)`, 'warning');
    }
}

async function eliminarCarpetaRecursiva(ruta) {
    try {
        // Obtener contenido de la carpeta
        const contenido = await listarContenidoCarpeta(ruta);
        let eliminados = 0;

        // Eliminar recursivamente el contenido
        for (const item of contenido) {
            if (item.es_carpeta) {
                // Es subcarpeta, eliminar recursivamente
                const resultado = await eliminarCarpetaRecursiva(item.ruta);
                if (resultado.success) {
                    eliminados += resultado.eliminados;
                }
            } else {
                // Es archivo, eliminar directamente
                const res = await fetch('/api/capitulos/eliminar', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ruta: item.ruta })
                });
                const data = await res.json();
                if (data.status === 'success') {
                    eliminados++;
                }
            }
        }

        // Finalmente eliminar la carpeta vacía
        const res = await fetch('/api/capitulos/eliminar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ruta })
        });
        const data = await res.json();

        if (data.status === 'success') {
            eliminados++; // Contar la carpeta misma
            return { success: true, eliminados };
        } else {
            return { success: false, eliminados };
        }

    } catch (error) {
        console.error(`Error en eliminación recursiva de ${ruta}:`, error);
        return { success: false, eliminados: 0 };
    }
}

async function moverSeleccionados() {
    const rutas = Array.from(bibliotecaEstado.selectedItems);
    if (rutas.length === 0) return;

    // Mostrar modal para seleccionar carpeta destino
    const carpetas = await listarCarpetasRecursivo();
    if (carpetas.length === 0) {
        mostrarNotificacion('No hay carpetas disponibles para mover', 'warning');
        return;
    }

    // Crear modal simple para seleccionar carpeta
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.style.zIndex = '10000';
    modal.innerHTML = `
        <div class="modal" style="max-width: 400px;">
            <div class="modal-header">
                <h3 class="modal-title">Mover a carpeta</h3>
                <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                </button>
            </div>
            <div class="modal-body">
                <select id="carpeta-destino" class="form-input" style="width: 100%;">
                    <option value="">Raíz</option>
                    ${carpetas.map(c => `<option value="${c}">${c}</option>`).join('')}
                </select>
            </div>
            <div class="modal-footer">
                <button class="btn btn-secondary" onclick="this.closest('.modal-overlay').remove()">Cancelar</button>
                <button class="btn btn-primary" id="btn-confirmar-mover">Mover</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    document.getElementById('btn-confirmar-mover').onclick = async () => {
        const destino = document.getElementById('carpeta-destino').value;
        modal.remove();

        let movidos = 0;
        let errores = 0;

        for (const ruta of rutas) {
            try {
                const res = await fetch('/api/capitulos/mover', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ origen: ruta, destino })
                });
                const data = await res.json();

                if (data.status === 'success') {
                    movidos++;
                } else {
                    errores++;
                }
            } catch (error) {
                console.error(`Error al mover ${ruta}:`, error);
                errores++;
            }
        }

        limpiarSeleccion();
        await cargarArbolCapitulos();

        if (errores === 0) {
            mostrarNotificacion(`${movidos} elemento(s) movido(s)`, 'success');
        } else {
            mostrarNotificacion(`${movidos} movido(s), ${errores} error(es)`, 'warning');
        }
    };
}

async function duplicarSeleccionados() {
    const rutas = Array.from(bibliotecaEstado.selectedItems);
    if (rutas.length === 0) return;

    // Analizar selección: separar carpetas y archivos
    const carpetas = [];
    const archivos = [];
    
    for (const ruta of rutas) {
        const esCarpeta = await verificarSiEsCarpeta(ruta);
        if (esCarpeta) {
            carpetas.push(ruta);
        } else {
            archivos.push(ruta);
        }
    }

    if (carpetas.length === 0 && archivos.length === 0) {
        mostrarNotificacion('No hay elementos para duplicar', 'warning');
        return;
    }

    // Confirmación para carpetas
    if (carpetas.length > 0) {
        let mensajeConfirmacion = '';
        
        if (carpetas.length === 1) {
            const carpeta = carpetas[0];
            const numElementos = await contarElementosCarpeta(carpeta);
            const nombreCarpeta = carpeta.split('/').pop();
            
            if (numElementos > 0) {
                mensajeConfirmacion = `¿Duplicar la carpeta "${nombreCarpeta}" con ${numElementos} elemento(s) dentro?`;
            } else {
                mensajeConfirmacion = `¿Duplicar la carpeta vacía "${nombreCarpeta}"?`;
            }
        } else {
            let totalElementos = 0;
            for (const carpeta of carpetas) {
                totalElementos += await contarElementosCarpeta(carpeta);
            }
            mensajeConfirmacion = `¿Duplicar ${carpetas.length} carpeta(s) con ${totalElementos} elemento(s) en total?`;
        }
        
        if (!confirm(mensajeConfirmacion)) return;
    }

    // Ejecutar duplicación
    let duplicados = 0;
    let errores = 0;

    // Duplicar carpetas recursivamente
    for (const carpeta of carpetas) {
        try {
            const resultado = await duplicarCarpetaRecursiva(carpeta);
            if (resultado.success) {
                duplicados += resultado.duplicados;
            } else {
                errores++;
            }
        } catch (error) {
            console.error(`Error al duplicar carpeta ${carpeta}:`, error);
            errores++;
        }
    }

    // Duplicar archivos normales
    for (const archivo of archivos) {
        try {
            await duplicarItem(archivo, false);
            duplicados++;
        } catch (error) {
            console.error(`Error al duplicar archivo ${archivo}:`, error);
            errores++;
        }
    }

    limpiarSeleccion();
    await cargarArbolCapitulos();

    // Notificación final
    if (errores === 0) {
        const tipoMensaje = carpetas.length > 0 ? 'elemento(s)' : 'archivo(s)';
        mostrarNotificacion(`${duplicados} ${tipoMensaje} duplicado(s)`, 'success');
    } else {
        mostrarNotificacion(`${duplicados} duplicado(s), ${errores} error(es)`, 'warning');
    }
}

async function duplicarCarpetaRecursiva(ruta) {
    try {
        // Generar nombre único para la carpeta duplicada
        const nombreOriginal = ruta.split('/').pop();
        const rutaPadre = ruta.substring(0, ruta.lastIndexOf('/'));
        const baseDestino = rutaPadre ? rutaPadre : '';
        
        let nombreNuevo = `${nombreOriginal}_copia`;
        let contador = 1;
        
        // Verificar si ya existe y generar nombre único
        while (await verificarExisteElemento(`${baseDestino}/${nombreNuevo}`)) {
            nombreNuevo = `${nombreOriginal}_copia_${contador}`;
            contador++;
        }
        
        const rutaNueva = baseDestino ? `${baseDestino}/${nombreNuevo}` : nombreNuevo;
        
        // Crear la nueva carpeta
        const resCrear = await fetch('/api/capitulos/crear-carpeta', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                nombre: nombreNuevo,
                ruta_padre: baseDestino
            })
        });
        
        const dataCrear = await resCrear.json();
        if (dataCrear.status !== 'success') {
            return { success: false, duplicados: 0 };
        }
        
        let duplicados = 1; // Contar la carpeta creada
        
        // Obtener contenido de la carpeta original
        const contenido = await listarContenidoCarpeta(ruta);
        
        // Duplicar recursivamente el contenido
        for (const item of contenido) {
            if (item.es_carpeta) {
                // Es subcarpeta, duplicar recursivamente
                const resultado = await duplicarCarpetaRecursiva(item.ruta);
                if (resultado.success) {
                    duplicados += resultado.duplicados;
                    // Mover la subcarpeta duplicada a su nueva ubicación
                    const nombreSubcarpeta = item.ruta.split('/').pop();
                    const rutaSubcarpetaOriginal = `${rutaNueva}/${nombreSubcarpeta}_copia`;
                    await moverItem(rutaSubcarpetaOriginal, rutaNueva);
                }
            } else {
                // Es archivo, duplicar directamente
                const nombreArchivo = item.ruta.split('/').pop();
                const resDuplicar = await fetch('/api/capitulos/duplicar', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ 
                        origen: item.ruta,
                        destino: rutaNueva,
                        nuevo_nombre: nombreArchivo
                    })
                });
                
                const dataDuplicar = await resDuplicar.json();
                if (dataDuplicar.status === 'success') {
                    duplicados++;
                }
            }
        }
        
        return { success: true, duplicados };
        
    } catch (error) {
        console.error(`Error en duplicación recursiva de ${ruta}:`, error);
        return { success: false, duplicados: 0 };
    }
}

async function verificarExisteElemento(ruta) {
    try {
        const res = await fetch(`/api/capitulos/verificar/${ruta}`);
        return res.ok;
    } catch (error) {
        return false;
    }
}

async function renombrarSeleccionados() {
    const rutas = Array.from(bibliotecaEstado.selectedItems);
    if (rutas.length === 0) return;
    
    if (rutas.length === 1) {
        // Renombrado individual existente
        const ruta = rutas[0];
        const nombreActual = ruta.split('/').pop();
        const esCarpeta = await verificarSiEsCarpeta(ruta);
        
        // Iniciar renombrado inline
        const elementos = document.querySelectorAll('.tree-name');
        for (const elemento of elementos) {
            if (elemento.dataset.ruta === ruta) {
                iniciarRenombradoInline(elemento);
                break;
            }
        }
    } else {
        // Renombrado en lote con prefijo/sufijo
        await renombrarEnLote(rutas);
    }
}

async function renombrarEnLote(rutas) {
    const prefijo = prompt('Agregar prefijo a todos los elementos seleccionados (dejar vacío para solo sufijo):');
    if (prefijo === null) return; // Usuario canceló
    
    const sufijo = prompt('Agregar sufijo a todos los elementos seleccionados (dejar vacío para solo prefijo):');
    if (sufijo === null) return; // Usuario canceló
    
    if (!prefijo && !sufijo) {
        mostrarNotificacion('Debe especificar al menos un prefijo o sufijo', 'warning');
        return;
    }
    
    let renombrados = 0;
    let errores = 0;
    
    for (const ruta of rutas) {
        try {
            const nombreActual = ruta.split('/').pop();
            const rutaPadre = ruta.substring(0, ruta.lastIndexOf('/'));
            const nuevoNombre = `${prefijo}${nombreActual}${sufijo}`;
            
            const res = await fetch('/api/capitulos/renombrar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ruta: ruta,
                    nuevo_nombre: nuevoNombre
                })
            });
            
            const data = await res.json();
            if (data.status === 'success') {
                renombrados++;
            } else {
                errores++;
            }
        } catch (error) {
            console.error(`Error al renombrar ${ruta}:`, error);
            errores++;
        }
    }
    
    limpiarSeleccion();
    await cargarArbolCapitulos();
    
    if (errores === 0) {
        mostrarNotificacion(`${renombrados} elemento(s) renombrado(s)`, 'success');
    } else {
        mostrarNotificacion(`${renombrados} renombrado(s), ${errores} error(es)`, 'warning');
    }
}

async function toggleCarpeta(ruta, liElement) {
    // Usar la misma generación de ID seguro que en crearItemArbol
    const subListId = `tree-${ruta.replace(/[\/\s\.\:\,\;\(\)\[\]\{\}]/g, '_')}`;
    const subList = document.getElementById(subListId);
    const expandIcon = liElement.querySelector('.tree-expand');

    if (!subList) {
        console.error('❌ No se encontró subList con ID:', subListId);
        return;
    }

    if (subList.style.display === 'none') {
        // Expandir
        subList.style.display = 'block';
        subList.style.visibility = 'visible';
        subList.style.height = 'auto';
        subList.style.overflow = 'visible';
        expandIcon.innerHTML = '▼';
        
        // Remover clase de colapsado
        liElement.classList.remove('is-collapsed');

        // Cargar contenido si está vacío
        if (subList.children.length === 0) {
            try {
                const res = await fetch(`/api/capitulos/listar/${ruta}`);
                const data = await res.json();

                if (data.status === 'success') {
                    renderizarArbol(data.items, subList);
                }
            } catch (error) {
                console.error('❌ Error al cargar subcarpeta:', error);
            }
        }
    } else {
        // Contraer
        subList.style.display = 'none';
        expandIcon.innerHTML = '▶';
        
        // Agregar clase de colapsado
        liElement.classList.add('is-collapsed');
    }
}

// ==================== MANEJO DE CONFLICTOS DE NOMBRES ====================
function mostrarModalConflictoNombre(data, callback) {
    console.log('🔧 Creando modal de conflicto:', data);
    
    // Cerrar cualquier modal existente
    document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
    
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    console.log('🔧 Modal creado:', modal);
    
    // Estilos explícitos para asegurar visibilidad
    modal.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(0, 0, 0, 0.5);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 10000;
        opacity: 1;
        visibility: visible;
    `;
    console.log('🔧 Estilos aplicados:', modal.style.cssText);
    modal.innerHTML = `
        <div class="modal" style="max-width: 450px;">
            <div class="modal-header">
                <h3 class="modal-title">⚠️ Conflicto de nombre</h3>
                <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                </button>
            </div>
            <div class="modal-body">
                <p style="margin-bottom: 16px; color: var(--text-primary);">
                    Ya existe un archivo llamado <strong>"${data.nombre_conflictivo}"</strong> en el destino.
                </p>
                <p style="margin-bottom: 20px; color: var(--text-muted); font-size: 14px;">
                    ¿Qué quieres hacer con <strong>"${data.nombre_conflictivo}"</strong>?
                </p>
                
                <div style="display: flex; flex-direction: column; gap: 12px;">
                    <button class="btn btn-primary" id="btn-renombrar" style="justify-content: flex-start;">
                        📝 Renombrar archivo movido
                        <span style="font-size: 12px; opacity: 0.8; margin-left: 8px;">Se generará un nuevo nombre</span>
                    </button>
                    
                    <button class="btn btn-warning" id="btn-sobreescribir" style="justify-content: flex-start;">
                        🔄 Sobrescribir archivo existente
                        <span style="font-size: 12px; opacity: 0.8; margin-left: 8px;">El archivo actual será reemplazado</span>
                    </button>
                    
                    <button class="btn btn-secondary" id="btn-cancelar" style="justify-content: flex-start;">
                        ❌ Cancelar movimiento
                        <span style="font-size: 12px; opacity: 0.8; margin-left: 8px;">No se realizará ningún cambio</span>
                    </button>
                </div>
            </div>
        </div>
    `;
    
    document.body.appendChild(modal);
    console.log('🔧 Modal agregado al DOM. ¿Está visible?', document.body.contains(modal));
    console.log('🔧 Modal position:', modal.getBoundingClientRect());
    
    // Event listeners
    document.getElementById('btn-renombrar').onclick = () => {
        modal.remove();
        callback('renombrar');
    };
    
    document.getElementById('btn-sobreescribir').onclick = () => {
        modal.remove();
        callback('sobreescribir');
    };
    
    document.getElementById('btn-cancelar').onclick = () => {
        modal.remove();
        callback('cancelar');
    };
    
    // Cerrar al hacer clic fuera
    setTimeout(() => {
        document.addEventListener('click', function cerrarModal(e) {
            if (e.target === modal) {
                modal.remove();
                callback('cancelar');
            }
            document.removeEventListener('click', cerrarModal);
        });
    }, 100);
}

// ==================== RENOMBRADO INLINE ====================
function iniciarRenombradoInline(nameSpan) {
    const nombreActual = nameSpan.textContent;
    const ruta = nameSpan.dataset.ruta;
    const esCarpeta = nameSpan.dataset.esCarpeta === 'true';
    
    // Crear input
    const input = document.createElement('input');
    input.type = 'text';
    input.value = nombreActual;
    input.className = 'tree-name-input';
    input.style.cssText = 'background: var(--bg-secondary); color: var(--text-primary); border: 1px solid var(--accent-color); border-radius: 4px; padding: 2px 6px; font-size: inherit; font-family: inherit; width: 100%; box-sizing: border-box;';
    
    // Reemplazar span con input
    nameSpan.style.display = 'none';
    nameSpan.parentNode.insertBefore(input, nameSpan.nextSibling);
    input.focus();
    input.select();
    
    // Función para guardar
    const guardar = async () => {
        const nuevoNombre = input.value.trim();
        
        if (!nuevoNombre || nuevoNombre === nombreActual) {
            // Cancelar si está vacío o es el mismo
            input.remove();
            nameSpan.style.display = '';
            return;
        }
        
        try {
            const res = await fetch('/api/capitulos/renombrar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ viejo: ruta, nuevo: nuevoNombre })
            });
            
            const data = await res.json();
            
            if (data.status === 'success') {
                nameSpan.textContent = nuevoNombre;
                nameSpan.dataset.nombreOriginal = nuevoNombre;
                mostrarNotificacion('Renombrado correctamente', 'success');
                await cargarArbolCapitulos();
            } else {
                mostrarNotificacion('Error al renombrar', 'error');
            }
        } catch (error) {
            console.error('Error al renombrar:', error);
            mostrarNotificacion('Error al renombrar', 'error');
        }
        
        input.remove();
        nameSpan.style.display = '';
    };
    
    // Eventos
    input.addEventListener('blur', guardar);
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            input.blur();
        } else if (e.key === 'Escape') {
            input.remove();
            nameSpan.style.display = '';
        }
    });
}

// ==================== BREADCRUMB ====================
function actualizarBreadcrumb(ruta) {
    const breadcrumb = document.getElementById('breadcrumb-capitulos');
    if (!breadcrumb) return;

    if (!ruta) {
        breadcrumb.innerHTML = '<span class="breadcrumb-root">Biblioteca</span>';
        return;
    }

    const parts = ruta.split('/');
    let html = '<span class="breadcrumb-root" onclick="volverARaiz()">Biblioteca</span>';

    parts.forEach((part, index) => {
        const rutaParcial = parts.slice(0, index + 1).join('/');
        const nombreMostrar = part.length > 20 ? part.substring(0, 17) + '...' : part;
        html += ` <span class="breadcrumb-sep">›</span> <span class="breadcrumb-item" onclick="navegarACarpeta('${rutaParcial}')">${nombreMostrar}</span>`;
    });

    breadcrumb.innerHTML = html;
}

async function navegarACarpeta(ruta) {
    try {
        const res = await fetch(`/api/capitulos/listar/${ruta}`);
        const data = await res.json();

        if (data.status === 'success') {
            bibliotecaEstado.rutaActual = ruta;
            const container = document.getElementById('arbol-capitulos');
            container.innerHTML = '';
            renderizarArbol(data.items, container);
            actualizarBreadcrumb(ruta);
        }
    } catch (error) {
        console.error('Error al navegar:', error);
    }
}

window.volverARaiz = function() {
    cargarArbolCapitulos();
};

// ==================== MENÚ CONTEXTUAL ====================
// NOTA: Función duplicada - versión original en línea 239
// Esta función está marcada como comentario para evitar conflictos futuros
// La función original está en manejarMenuContextual() - esta versión está desactivada

function mostrarMenuContextual(event, ruta, esCarpeta, nombre) {
    event.preventDefault();
    event.stopPropagation();

    // Cerrar cualquier menú existente
    cerrarMenuContextual();

    const menu = document.createElement('div');
    menu.className = 'menu-contextual';
    menu.innerHTML = `
        <div class="menu-contextual-item" onclick="duplicarItem('${ruta}', ${esCarpeta})">
            Duplicar
        </div>
        <div class="menu-contextual-item" onclick="mostrarModalRenombrar('${ruta}', '${nombre.replace(/'/g, "\\'")}')">
            Renombrar
        </div>
        <div class="menu-contextual-item" onclick="moverACarpeta('${ruta}')">
            Mover a carpeta
        </div>
        <div class="menu-contextual-item" onclick="confirmarEliminar('${ruta}', ${esCarpeta})">
            Eliminar
        </div>
    `;

    // Posicionar el menú
    menu.style.position = 'fixed';
    menu.style.left = `${event.clientX}px`;
    menu.style.top = `${event.clientY}px`;
    menu.style.zIndex = '10000';

    document.body.appendChild(menu);

    // Cerrar al hacer clic en otro lugar
    setTimeout(() => {
        document.addEventListener('click', cerrarMenuContextual, { once: true });
    }, 100);
}

function cerrarMenuContextual() {
    document.querySelectorAll('.menu-contextual').forEach(m => m.remove());
    document.removeEventListener('click', cerrarMenuContextual);
}

// ==================== DRAG & DROP ====================
let dragItemBiblioteca = null;

/** Origen del arrastre: Firefox a veces no devuelve getData como otros; usamos respaldo en memoria. */
function obtenerOrigenRutaDrag(e) {
    let ruta = '';
    try {
        ruta = e.dataTransfer.getData('text/plain')
            || e.dataTransfer.getData('application/x-llwriter-ruta');
    } catch (err) {
        /* algunos tipos MIME fallan en ciertos navegadores */
    }
    if (!ruta && dragItemBiblioteca && dragItemBiblioteca.ruta) {
        console.log('📁 Drop en raíz, moviendo a:', dragItemBiblioteca.ruta);
    }
    return (ruta || '').trim();
}

async function manejarDragStart(e, item) {
    console.log('🎬 DragStart:', item.ruta, 'es_carpeta:', item.es_carpeta);
    
    // Detener propagación para evitar que se dispare en elementos padre
    e.stopPropagation();
    
    const li = e.currentTarget;
    dragItemBiblioteca = item;
    li.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', item.ruta);
    try {
        e.dataTransfer.setData('application/x-llwriter-ruta', item.ruta);
    } catch (err) {
        /* ignorar si el navegador no admite el tipo personalizado */
    }
}

function manejarDragOver(e) {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    const li = e.currentTarget;
    const content = li.querySelector('.tree-item-content');
    
    // Evitar soltar sobre sí mismo o sus hijos
    if (dragItemBiblioteca && li.dataset.ruta.startsWith(dragItemBiblioteca.ruta + '/')) {
        console.log('❌ Intentando soltar sobre hijo del mismo elemento');
        e.dataTransfer.dropEffect = 'none';
        return;
    }
    
    // Remover indicadores anteriores
    document.querySelectorAll('.tree-item-content.dragover').forEach(el => el.classList.remove('dragover'));
    document.querySelectorAll('.drop-indicator').forEach(el => el.remove());
    
    if (!content) return;
    
    // Calcular posición relativa
    const rect = li.getBoundingClientRect();
    const relativeY = e.clientY - rect.top;
    const height = rect.height;
    const itemData = li.dataset;
    const esCarpeta = itemData.tipo === 'carpeta';
    
    // Zonas más pequeñas para mejor control (15% antes/después, 70% central)
    // Para carpetas, hacerlas aún más pequeñas para facilitar reordenar (10%/10%/80%)
    const borderTop = esCarpeta ? height * 0.12 : height * 0.15;
    const borderBottom = esCarpeta ? height * 0.88 : height * 0.85;
    
    // Determinar zona y acción
    let accion = '';
    let indicatorClass = '';
    
    if (relativeY < borderTop) {
        // Zona superior - insertar antes
        accion = '↳ Insertar antes';
        indicatorClass = 'drop-indicator-before';
    } else if (relativeY > borderBottom) {
        // Zona inferior - insertar después
        accion = '↳ Insertar después';
        indicatorClass = 'drop-indicator-after';
    } else {
        // Zona central
        if (esCarpeta) {
            accion = '↳ Mover dentro';
            indicatorClass = 'drop-indicator-into';
        } else {
            accion = '↳ Reordenar';
            indicatorClass = 'drop-indicator-reorder';
        }
    }
    
    // Crear indicador visual
    const indicator = document.createElement('div');
    indicator.className = `drop-indicator ${indicatorClass}`;
    indicator.textContent = accion;
    
    if (relativeY < borderTop) {
        indicator.style.top = '-2px';
    } else if (relativeY > borderBottom) {
        indicator.style.bottom = '-2px';
    } else {
        // Centro - mostrar a la izquierda
        indicator.style.top = '50%';
        indicator.style.transform = 'translateY(-50%)';
        indicator.style.left = '10px';
        indicator.style.right = 'auto';
        indicator.style.width = 'auto';
    }
    
    li.appendChild(indicator);
    content.classList.add('dragover');
}

function manejarDragLeave(e) {
    const li = e.currentTarget;
    const related = e.relatedTarget;
    if (related && li.contains(related)) return;
    li.querySelector('.tree-item-content')?.classList.remove('dragover');
}

async function manejarDrop(e, targetItem) {
    e.preventDefault();
    e.stopPropagation();
    
    console.log('📥 Drop recibido:', { target: e.target, targetItem: targetItem?.ruta });

    // Remover clase visual e indicadores
    document.querySelectorAll('.dragover').forEach(el => el.classList.remove('dragover'));
    document.querySelectorAll('.drop-indicator').forEach(el => el.remove());

    const origenRuta = obtenerOrigenRutaDrag(e);
    if (!origenRuta) return;
    
    // Si targetItem es null (espacio vacío), verificar si es reordenamiento o movimiento
    if (!targetItem) {
        // Verificar si el origen ya está en la raíz (reordenamiento)
        const origenEnRaiz = !origenRuta.includes('/');
        
        if (origenEnRaiz) {
            console.log('🔄 Reordenando en la raíz:', origenRuta);
            await reordenarEnRaiz(origenRuta, e.clientY);
            return;
        } else {
            console.log('📤 Moviendo a raíz desde espacio vacío');
            const resultado = await moverItem(origenRuta, '');
            console.log('📤 Resultado de moverItem:', resultado);
            return;
        }
    }
    
    // Evitar soltar sobre sí mismo
    if (origenRuta === targetItem.ruta) return;

    // Obtener el elemento target del drop
    let targetElement = e.target.closest('.tree-item');
    if (!targetElement) {
        targetElement = document.querySelector(`.tree-item[data-ruta="${targetItem.ruta}"]`);
    }
    if (!targetElement) return;
    
    // Calcular posición relativa del ratón dentro del elemento
    const rect = targetElement.getBoundingClientRect();
    const relativeY = e.clientY - rect.top;
    const height = rect.height;
    const esCarpeta = targetItem.es_carpeta;
    
    // Usar umbrales más pequeños para mejor control
    const borderTop = esCarpeta ? height * 0.12 : height * 0.15;
    const borderBottom = esCarpeta ? height * 0.88 : height * 0.85;
    
    const isNearTop = relativeY < borderTop;
    const isNearBottom = relativeY > borderBottom;
    const isOverElement = !isNearTop && !isNearBottom;
    
    // Obtener la ruta padre del target
    const targetPartes = targetItem.ruta.split('/');
    const targetCarpeta = targetPartes.length > 1 ? targetPartes.slice(0, -1).join('/') : '';
    
    console.log('🔄 Decisión de movimiento:', {
        origen: origenRuta,
        target: targetItem.ruta,
        esCarpeta: targetItem.es_carpeta,
        isNearTop,
        isNearBottom,
        isOverElement
    });

    // Determinar la acción según la posición y el tipo de target
    if (targetItem.es_carpeta && isOverElement) {
        console.log('📁 Moviendo dentro de carpeta');
        await moverItem(origenRuta, targetItem.ruta);
        return;
    }
    
    if (targetItem.es_carpeta && isNearTop) {
        console.log('🔄 Reordenando antes de carpeta');
        await reordenarEnPosicion(origenRuta, targetItem.ruta, 'before');
        return;
    }
    
    if (targetItem.es_carpeta && isNearBottom) {
        console.log('🔄 Reordenando después de carpeta');
        await reordenarEnPosicion(origenRuta, targetItem.ruta, 'after');
        return;
    }
    
    if (!targetItem.es_carpeta) {
        // Si el origen está en una carpeta y el target está en la raíz, mover a la raíz
        if (origenRuta.includes('/') && !targetItem.ruta.includes('/')) {
            console.log('📤 Moviendo de carpeta a raíz después de:', targetItem.ruta);
            const resultado = await moverItem(origenRuta, '');
            console.log('📤 Resultado de moverItem:', resultado);
            
            // Solo reordenar si el movimiento tuvo éxito (no hubo conflicto o se resolvió)
            if (resultado !== 'conflict') {
                // Obtener el nombre base del archivo para reordenar
                const nombreBase = resultado?.nuevo_nombre || origenRuta.split('/').pop();
                console.log('📤 Reordenando', nombreBase, 'después de:', targetItem.ruta);
                await reordenarEnPosicion(nombreBase, targetItem.ruta, 'after');
            }
        } else {
            // Ambos están en el mismo nivel, solo reordenar
            if (isNearTop) {
                console.log('🔄 Reordenando antes de archivo');
                await reordenarEnPosicion(origenRuta, targetItem.ruta, 'before');
            } else if (isNearBottom) {
                console.log('🔄 Reordenando después de archivo');
                await reordenarEnPosicion(origenRuta, targetItem.ruta, 'after');
            } else {
                console.log('🔄 Reordenando después de archivo (sobre elemento)');
                await reordenarEnPosicion(origenRuta, targetItem.ruta, 'after');
            }
        }
        return;
    }
}

// Función para reordenar cuando se suelta entre elementos (espacio vacío)
async function reordenarEntreElementos(origenRuta, clientY) {
    const items = document.querySelectorAll('.tree-item');
    let elementoAnterior = null;
    
    for (const item of items) {
        const rect = item.getBoundingClientRect();
        const itemCenter = rect.top + rect.height / 2;
        
        if (clientY < itemCenter) {
            if (elementoAnterior) {
                await reordenarEnPosicion(origenRuta, elementoAnterior.dataset.ruta, 'after');
            } else {
                const primerItem = items[0];
                await reordenarEnPosicion(origenRuta, primerItem.dataset.ruta, 'before');
            }
            return;
        }
        elementoAnterior = item;
    }
    
    if (elementoAnterior) {
        await reordenarEnPosicion(origenRuta, elementoAnterior.dataset.ruta, 'after');
    }
}

// Función para mover item a una carpeta
async function moverItem(origenRuta, destinoRuta) {
    console.log('TEST - moverItem llamado');
    
    if (destinoRuta.startsWith(origenRuta + '/')) {
        mostrarNotificacion('No puedes mover una carpeta dentro de sí misma', 'warning');
        return;
    }

    try {
        const res = await fetch('/api/capitulos/mover', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ origen: origenRuta, destino: destinoRuta })
        });
        
        const data = await res.json();
        console.log('🔍 Respuesta del backend:', { status: data.status, statusText: res.statusText, ok: res.ok });

        if (data.status === 'conflict') {
            // Hay conflicto de nombres, mostrar modal de opciones
            console.log('🔥 Conflicto detectado, mostrando modal:', data);
            
            return new Promise((resolve) => {
                mostrarModalConflictoNombre(data, async (accion) => {
                    if (accion === 'cancelar') {
                        resolve('conflict');
                        return;
                    }

                    let endpoint = '';
                    if (accion === 'renombrar') {
                        endpoint = '/api/capitulos/mover-con-renombrar';
                    } else if (accion === 'sobreescribir') {
                        endpoint = '/api/capitulos/mover-sobrescribir';
                    }

                    try {
                        const moveRes = await fetch(endpoint, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ origen: origenRuta, destino: destinoRuta })
                        });

                        const moveData = await moveRes.json();

                        if (moveData.status === 'success') {
                            let mensaje = 'Movido correctamente';
                            if (moveData.nuevo_nombre) {
                                mensaje = `Renombrado a ${moveData.nuevo_nombre}`;
                                resolve({ nuevo_nombre: moveData.nuevo_nombre });
                            } else {
                                resolve('success');
                            }
                            mostrarNotificacion(mensaje, 'success');
                            await cargarArbolCapitulos();
                        } else {
                            mostrarNotificacion(moveData.message || 'Error al mover', 'error');
                            resolve('error');
                        }
                    } catch (error) {
                        console.error('Error al mover con acción:', error);
                        mostrarNotificacion('Error al mover', 'error');
                        resolve('error');
                    }
                });
            });
        }

        if (data.status === 'success') {
            mostrarNotificacion('Movido correctamente', 'success');
            await cargarArbolCapitulos();
            return 'success';
        } else {
            mostrarNotificacion(data.message || 'Error al mover', 'error');
            return 'error';
        }
    } catch (error) {
        console.error('❌ ERROR en moverItem:', error);
        console.error('❌ Stack trace:', error.stack);
        mostrarNotificacion('Error al mover', 'error');
        return 'error';
    }
}

// Función para reordenar elementos en la raíz
async function reordenarEnRaiz(origenRuta, clientY) {
    try {
        console.log('🔄 Reordenando elemento en raíz:', origenRuta);
        
        // Obtener todos los elementos en la raíz
        const items = document.querySelectorAll('.tree-item');
        const elementosRaiz = Array.from(items).filter(item => 
            !item.dataset.ruta.includes('/') // Solo elementos de la raíz
        );
        
        // Encontrar la posición actual del origen
        const origenIndex = elementosRaiz.findIndex(item => 
            item.dataset.ruta === origenRuta
        );
        
        if (origenIndex === -1) {
            console.error('❌ Elemento no encontrado en raíz:', origenRuta);
            return;
        }
        
        // Calcular nueva posición basada en clientY
        let nuevaPosicion = elementosRaiz.length - 1; // Por defecto al final
        
        // Encontrar el elemento más cercano a la posición del mouse
        for (let i = 0; i < elementosRaiz.length; i++) {
            const rect = elementosRaiz[i].getBoundingClientRect();
            if (clientY < rect.top + rect.height / 2) {
                nuevaPosicion = i;
                break;
            }
        }
        
        // Si la posición es la misma, no hacer nada
        if (nuevaPosicion === origenIndex) {
            console.log('📌 El elemento ya está en esa posición');
            return;
        }
        
        console.log('📋 Moviendo de posición', origenIndex, 'a', nuevaPosicion);
        
        // Implementar reordenamiento puramente en frontend
        console.log('🔄 Reordenando en frontend (sin backend)');
        
        // Obtener el árbol actual y reordenarlo visualmente
        const arbolContainer = document.getElementById('arbol-capitulos');
        if (!arbolContainer) {
            console.error('❌ Contenedor del árbol no encontrado');
            return;
        }
        
        // Obtener todos los elementos de la raíz
        const elementosRaizVisuales = Array.from(arbolContainer.querySelectorAll('.tree-item'))
            .filter(item => !item.dataset.ruta.includes('/'));
        
        // Encontrar el elemento a mover
        const elementoAMover = elementosRaizVisuales.find(item => item.dataset.ruta === origenRuta);
        if (!elementoAMover) {
            console.error('❌ Elemento a mover no encontrado:', origenRuta);
            return;
        }
        
        // Remover el elemento de su posición actual
        elementoAMover.remove();
        
        // Obtener los elementos actualizados después de remover
        const elementosActualizados = Array.from(arbolContainer.querySelectorAll('.tree-item'))
            .filter(item => !item.dataset.ruta.includes('/'));
        
        // Insertar en la nueva posición
        if (nuevaPosicion >= elementosActualizados.length) {
            // Mover al final
            arbolContainer.appendChild(elementoAMover);
        } else {
            // Insertar en posición específica
            const elementoReferencia = elementosActualizados[nuevaPosicion];
            arbolContainer.insertBefore(elementoAMover, elementoReferencia);
        }
        
        console.log('✅ Reordenamiento visual completado');
        mostrarNotificacion('Reordenamiento completado', 'success');
        
        // Opcional: Guardar el nuevo orden en el backend si existe un endpoint para ello
        // Por ahora, solo lo hacemos visualmente
        
    } catch (error) {
        console.error('❌ Error en reordenarEnRaiz:', error);
        mostrarNotificacion('Error al reordenar', 'error');
    }
}

// Función para reordenar en posición específica
async function reordenarEnPosicion(origenRuta, rutaReferencia, posicion) {
    try {
        const res = await fetch('/api/capitulos/listar');
        const data = await res.json();
        
        if (data.status !== 'success') {
            mostrarNotificacion('Error al obtener lista', 'error');
            return;
        }
        
        const items = data.items;
        const nuevoOrden = [];
        
        // Encontrar el índice del elemento de referencia
        const refIndex = items.findIndex(item => item.ruta === rutaReferencia);
        
        if (refIndex === -1) {
            mostrarNotificacion('Elemento de referencia no encontrado', 'error');
            return;
        }
        
        // Construir nuevo orden
        if (posicion === 'before') {
            // Insertar antes del elemento de referencia
            items.forEach(item => {
                if (item.ruta === origenRuta) return; // Saltar el origen
                if (item.ruta === rutaReferencia) {
                    nuevoOrden.push(origenRuta); // Insertar antes
                }
                nuevoOrden.push(item.ruta);
            });
        } else if (posicion === 'after') {
            // Insertar después del elemento de referencia
            items.forEach(item => {
                if (item.ruta === origenRuta) return; // Saltar el origen
                nuevoOrden.push(item.ruta);
                if (item.ruta === rutaReferencia) {
                    nuevoOrden.push(origenRuta); // Insertar después
                }
            });
        }
        
        const saveRes = await fetch('/api/capitulos/orden', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orden: nuevoOrden })
        });
        
        if (!saveRes.ok) {
            mostrarNotificacion('Error al guardar orden', 'error');
            return;
        }
        
        const saveData = await saveRes.json();
        
        if (saveData.status === 'success') {
            mostrarNotificacion('Orden guardado', 'success');
            await cargarArbolCapitulos();
        } else {
            mostrarNotificacion('Error al guardar orden', 'error');
        }
    } catch (error) {
        console.error('Error al reordenar:', error);
        mostrarNotificacion('Error al reordenar', 'error');
    }
}

async function reordenarCapitulos(origenRuta, targetRuta) {
    try {
        // Obtener el orden actual
        const res = await fetch('/api/capitulos/listar');
        const data = await res.json();
        
        if (data.status === 'success') {
            // Obtener todos los elementos (archivos y carpetas)
            const ordenActual = data.items.map(item => item.ruta);
            
            // Crear nuevo orden moviendo el origen después del target
            const nuevoOrden = ordenActual.filter(r => r !== origenRuta);
            const targetIndex = nuevoOrden.indexOf(targetRuta);
            nuevoOrden.splice(targetIndex + 1, 0, origenRuta);
            
            // Guardar nuevo orden
            const resGuardar = await fetch('/api/capitulos/orden', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orden: nuevoOrden })
            });
            
            const dataGuardar = await resGuardar.json();
            
            if (dataGuardar.status === 'success') {
                mostrarNotificacion('Orden actualizado', 'success');
                await cargarArbolCapitulos();
            } else {
                mostrarNotificacion('Error al guardar orden', 'error');
            }
        }
    } catch (error) {
        console.error('Error al reordenar:', error);
        mostrarNotificacion('Error al reordenar', 'error');
    }
}

function manejarDragEnd(e) {
    const li = e.currentTarget;
    li.classList.remove('dragging');
    dragItemBiblioteca = null;
    document.querySelectorAll('.tree-item-content.dragover').forEach(el => el.classList.remove('dragover'));
    document.querySelectorAll('.drop-indicator').forEach(el => el.remove());
}

document.addEventListener('DOMContentLoaded', () => {
    inicializarDropZoneRaiz();
    
    // Aplicar fondo directamente - último intento
    console.log('🌅 Aplicando fondo warm_shadows directamente');
    document.body.classList.remove('bg-image-hidden');
    document.body.style.setProperty('--bg-image-url', 'url(../images/warm_shadows.png)');
    document.body.style.setProperty('--bg-opacity', '1.0');
    document.body.style.setProperty('--bg-blend', 'multiply');
    
    // Cargar imágenes de fondo al iniciar la página (sin aplicar fondo después)
    cargarImagenesFondo();
    
    // Inicializar sistema de estilos
    cargarPresetsPanel();
    
    // Inicializar sistema de búsqueda
    inicializarBusquedaPanel();
    
    // Inicializar sistema de comentarios
    cargarComentarios();
    
    // Inicializar sistema de filtros de notas
    cargarFiltrosNotas();
    
    // Inicializar sistema de notas
    cargarNotas();
    
    // Configurar event listeners para tabs del panel derecho
    document.querySelectorAll('.right-sidebar-tab').forEach(tab => {
        tab.addEventListener('click', () => cambiarTabRightSidebar(tab.dataset.tab));
    });
    
    // Fallback global para capturar drops que no se procesaron en elementos individuales
    window.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (!dragItemBiblioteca) return;
    });

    window.addEventListener('drop', async (e) => {
        if (!dragItemBiblioteca) return;
        
        const targetElement = e.target.closest('.tree-item');
        
        // Si no hay target específico (espacio vacío), mover a la raíz
        if (!targetElement) {
            console.log('📥 Drop en espacio vacío - moviendo a raíz');
            await manejarDrop(e, null);
            return;
        }
        
        // Evitar soltar sobre sí mismo o sus hijos
        if (dragItemBiblioteca.ruta === targetElement.dataset.ruta) return;
        
        // Solo evitar si el target es un descendiente directo del origen
        if (targetElement.dataset.ruta.startsWith(dragItemBiblioteca.ruta + '/')) return;
        
        const targetItem = {
            ruta: targetElement.dataset.ruta,
            es_carpeta: targetElement.dataset.esCarpeta === 'true',
            nombre: targetElement.dataset.nombre || targetElement.dataset.ruta
        };
        
        await manejarDrop(e, targetItem);
    }, true);
});

function inicializarDropZoneRaiz() {
    const dropZone = document.getElementById('drop-zone-raiz');
    if (!dropZone) return;

    const activar = () => {
        dropZone.classList.add('drop-zone-active', 'dragover');
    };
    const desactivar = () => {
        dropZone.classList.remove('drop-zone-active', 'dragover');
    };

    dropZone.addEventListener('dragenter', (e) => {
        e.preventDefault();
        activar();
    });
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        activar();
    });
    dropZone.addEventListener('dragleave', (e) => {
        const related = e.relatedTarget;
        if (related && dropZone.contains(related)) return;
        desactivar();
    });
    dropZone.addEventListener('drop', async (e) => {
        e.preventDefault();
        desactivar();

        const origenRuta = obtenerOrigenRutaDrag(e);
        if (!origenRuta) return;

        try {
            const res = await fetch('/api/capitulos/mover', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ origen: origenRuta, destino: '' })
            });
            const data = await res.json();
            if (data.status === 'success') {
                mostrarNotificacion('Movido a raíz correctamente', 'success');
                await cargarArbolCapitulos();
            } else {
                mostrarNotificacion(data.message || 'Error al mover', 'error');
            }
        } catch (error) {
            mostrarNotificacion('Error al mover', 'error');
        }
    });
}

// ==================== ABRIR CAPÍTULO ====================
async function abrirCapituloBiblioteca(ruta) {
    // Detener auto-save del capítulo anterior
    if (window.detenerAutoSaveContinuo) {
        window.detenerAutoSaveContinuo();
    }
    
    if (bibliotecaEstado.capituloActual) {
        await guardarCapituloBiblioteca(true);
    }

    try {
        const res = await fetch(`/api/capitulos/cargar/${ruta}`);
        const data = await res.json();

        if (data.status === 'success') {
            bibliotecaEstado.capituloActual = ruta;
            bibliotecaEstado.contenidoGuardado = data.contenido;
            bibliotecaEstado.modificado = false;
            
            // Guardar capitulo_id en el estado global de editor.js
            if (typeof estado !== 'undefined') {
                estado.capituloActual = ruta;
                estado.capituloActualId = data.capitulo_id;
                console.log('DEBUG: Capítulo cargado desde biblioteca - ruta:', ruta, 'capitulo_id:', data.capitulo_id);
            }
            
            // Guardar último capítulo abierto en localStorage
            localStorage.setItem('ll-writer-ultimo-capitulo', ruta);
            console.log('✅ Último capítulo guardado en localStorage:', ruta);
            
            actualizarEstadoGuardado('Guardado');
            
            if (window.tiptapEditor) {
                window.tiptapEditor.setContent(data.contenido, ruta);
            }
            
            // Iniciar auto-save continuo
            if (window.iniciarAutoSaveContinuo) {
                window.iniciarAutoSaveContinuo();
            }
            actualizarUIChapituloActivo(ruta);
            // Usar cargarNotas() en lugar de cargarNotasCapitulo() para respetar filtros de etiquetas
            if (typeof cargarNotas === 'function') {
                cargarNotas();
            }
            // Cargar versiones del capítulo si existe la función y el elemento DOM
            if (typeof cargarVersionesCapitulo === 'function') {
                const versionesElement = document.getElementById('lista-versiones');
                if (versionesElement) {
                    cargarVersionesCapitulo(ruta);
                }
            }
            // Cargar comentarios del capítulo
            if (typeof cargarComentarios === 'function') {
                cargarComentarios();
            }
        }
    } catch (error) {
        console.error('Error al abrir capítulo:', error);
        mostrarNotificacion('Error al abrir el capítulo', 'error');
    } finally {
        // Actualizar el contador de palabras si existe el elemento
        actualizarContadorPalabrasSiExiste();
    }
}

// ==================== FUNCIONES AUXILIARES ====================
/**
 * Verifica si un elemento DOM existe antes de usarlo
 */
function elementoExiste(id) {
    return document.getElementById(id) !== null;
}

/**
 * Actualiza el contador de palabras si el elemento existe
 */
async function actualizarContadorPalabrasSiExiste() {
    if (elementoExiste('contador-palabras')) {
        try {
            const res = await fetch('/api/capitulos/contar-palabras');
            const data = await res.json();
            if (data.status === 'success') {
                document.getElementById('contador-palabras').textContent = `${data.total_palabras} palabras`;
            }
        } catch (error) {
            console.error('Error al actualizar contador de palabras:', error);
        }
    }
}

function actualizarUIChapituloActivo(ruta) {
    document.querySelectorAll('.tree-item').forEach(item => {
        item.classList.toggle('active', item.dataset.ruta === ruta);
    });
}

// ==================== CREAR CAPÍTULO ====================
function mostrarModalNuevoCapitulo() {
    document.getElementById('input-nuevo-capitulo').value = '';
    document.getElementById('modal-nuevo-capitulo').classList.add('active');
    const input = document.getElementById('input-nuevo-capitulo');
    input.focus();
    
    // Soporte para teclado: V = crear, X = cancelar
    input.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === 'v' || e.key === 'V') {
            crearNuevoCapitulo();
        } else if (e.key === 'x' || e.key === 'X') {
            document.getElementById('modal-nuevo-capitulo').classList.remove('active');
        }
    };
}

async function crearNuevoCapitulo() {
    const nombre = document.getElementById('input-nuevo-capitulo').value.trim();

    if (!nombre) {
        mostrarNotificacion('Ingresa un nombre para el capítulo', 'warning');
        return;
    }

    try {
        const res = await fetch('/api/capitulos/crear', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                nombre: nombre,
                ubicacion: bibliotecaEstado.rutaActual
            })
        });

        const data = await res.json();

        if (data.status === 'success') {
            await cargarArbolCapitulos();
            await abrirCapituloBiblioteca(data.ruta);
            document.getElementById('modal-nuevo-capitulo').classList.remove('active');
            mostrarNotificacion('Capítulo creado', 'success');
        } else {
            mostrarNotificacion(data.message || 'Error al crear capítulo', 'error');
        }
} finally {
        // Actualizar el contador de palabras si existe el elemento
        actualizarContadorPalabrasSiExiste();
    }
}

// ==================== CREAR CARPETA ====================
function mostrarModalNuevaCarpeta() {
    document.getElementById('input-nueva-carpeta').value = '';
    document.getElementById('modal-nueva-carpeta').classList.add('active');
    const input = document.getElementById('input-nueva-carpeta');
    input.focus();
    
    // Soporte para teclado: V = crear, X = cancelar
    input.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === 'v' || e.key === 'V') {
            crearNuevaCarpeta();
        } else if (e.key === 'x' || e.key === 'X') {
            document.getElementById('modal-nueva-carpeta').classList.remove('active');
        }
    };
}

async function crearNuevaCarpeta() {
    const nombre = document.getElementById('input-nueva-carpeta').value.trim();

    if (!nombre) {
        mostrarNotificacion('Ingresa un nombre para la carpeta', 'warning');
        return;
    }

    try {
        const res = await fetch('/api/capitulos/carpeta/crear', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                nombre: nombre,
                ubicacion: bibliotecaEstado.rutaActual
            })
        });

        const data = await res.json();

        if (data.status === 'success') {
            await cargarArbolCapitulos();
            document.getElementById('modal-nueva-carpeta').classList.remove('active');
            mostrarNotificacion('Carpeta creada', 'success');
        } else {
            mostrarNotificacion(data.message || 'Error al crear carpeta', 'error');
        }
    } catch (error) {
        console.error('Error al crear carpeta:', error);
    }
}

// ==================== RENOMBRAR ====================
function mostrarModalRenombrar(ruta, nombreActual) {
    document.getElementById('input-renombrar-nombre').value = nombreActual;
    document.getElementById('input-renombrar-nombre').dataset.rutaOriginal = ruta;
    document.getElementById('btn-confirmar-renombrar').onclick = () => renombrarItem(ruta);
    document.getElementById('modal-renombrar').classList.add('active');
    document.getElementById('input-renombrar-nombre').focus();

    cerrarMenuContextual();
}

async function renombrarItem(rutaVieja) {
    const nombreNuevo = document.getElementById('input-renombrar-nombre').value.trim();

    if (!nombreNuevo) {
        mostrarNotificacion('Ingresa un nuevo nombre', 'warning');
        return;
    }

    // Evitar renombrar si el nombre es el mismo
    const nombreActual = rutaVieja.split('/').pop().replace('.html', '');
    if (nombreNuevo === nombreActual) {
        document.getElementById('modal-renombrar').classList.remove('active');
        return;
    }

    try {
        const res = await fetch('/api/capitulos/renombrar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ viejo: rutaVieja, nuevo: nombreNuevo })
        });

        const data = await res.json();

        if (data.status === 'success') {
            if (bibliotecaEstado.capituloActual === rutaVieja) {
                bibliotecaEstado.capituloActual = data.nueva_ruta || nombreNuevo;
            }
            await cargarArbolCapitulos();
            document.getElementById('modal-renombrar').classList.remove('active');
            mostrarNotificacion('Renombrado correctamente', 'success');
        } else {
            mostrarNotificacion(data.message || 'Error al renombrar', 'error');
        }
    } catch (error) {
        console.error('Error al renombrar:', error);
    }
}

// ==================== DUPLICAR ====================
async function duplicarItem(ruta, esCarpeta) {
    cerrarMenuContextual();

    if (esCarpeta) {
        mostrarNotificacion('Las carpetas no se pueden duplicar', 'warning');
        return;
    }

    const nombreOriginal = ruta.split('/').pop().replace('.html', '');
    const nombreDuplicado = `${nombreOriginal}_copia`;

    try {
        // Primero cargar el contenido del capítulo
        const resCargar = await fetch(`/api/capitulos/cargar/${ruta}`);
        const dataCargar = await resCargar.json();

        if (dataCargar.status === 'success') {
            // Determinar la ubicación (carpeta padre)
            const partes = ruta.split('/');
            partes.pop();
            const ubicacion = partes.join('/');

            // Crear nuevo capítulo con el mismo contenido
            const resCrear = await fetch('/api/capitulos/crear', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    nombre: nombreDuplicado,
                    ubicacion: ubicacion
                })
            });

            const dataCrear = await resCrear.json();

            if (dataCrear.status === 'success') {
                // Guardar el contenido copiado
                await fetch('/api/capitulos/guardar', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        nombre: dataCrear.ruta,
                        contenido: dataCargar.contenido,
                        crearVersion: false
                    })
                });

                await cargarArbolCapitulos();
                mostrarNotificacion('Capítulo duplicado', 'success');
                
                // Esperar a que el árbol se recargue y luego iniciar renombrado inline
                setTimeout(() => {
                    const nameSpan = document.querySelector(`.tree-name[data-ruta="${dataCrear.ruta}"]`);
                    if (nameSpan) {
                        iniciarRenombradoInline(nameSpan);
                    }
                }, 200);
            }
        }
    } catch (error) {
        console.error('Error al duplicar:', error);
        mostrarNotificacion('Error al duplicar', 'error');
    }
}

// ==================== ELIMINAR ====================
function confirmarEliminar(ruta, esCarpeta) {
    cerrarMenuContextual();

    const nombre = ruta.split('/').pop();
    const mensaje = esCarpeta
        ? `¿Eliminar la carpeta "${nombre}" y todo su contenido?`
        : `¿Eliminar el capítulo "${nombre.replace('.html', '')}"?`;

    if (confirm(mensaje)) {
        eliminarItem(ruta);
    }
}

async function eliminarItem(ruta) {
    try {
        const res = await fetch('/api/capitulos/eliminar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ruta: ruta })
        });

        const data = await res.json();

        if (data.status === 'success') {
            if (bibliotecaEstado.capituloActual === ruta) {
                bibliotecaEstado.capituloActual = '';
                if (window.tiptapEditor) {
                    window.tiptapEditor.setContent('', null);
                }
            }
            await cargarArbolCapitulos();
            mostrarNotificacion('Eliminado correctamente', 'success');
        } else {
            mostrarNotificacion(data.message || 'Error al eliminar', 'error');
        }
    } catch (error) {
        console.error('Error al eliminar:', error);
    }
}

// ==================== MOVER A CARPETA ====================
/** Lista todas las carpetas bajo `subpath` (recursivo) para el modal de mover. */
async function listarCarpetasRecursivo(subpath = '') {
    const url = subpath ? `/api/capitulos/listar/${subpath}` : '/api/capitulos/listar';
    const res = await fetch(url);
    const data = await res.json();
    if (data.status !== 'success' || !data.items) return [];

    let out = [];
    for (const item of data.items) {
        if (!item.es_carpeta) continue;
        out.push(item);
        const anidadas = await listarCarpetasRecursivo(item.ruta);
        out = out.concat(anidadas);
    }
    return out;
}

/** No permitir mover una carpeta dentro de sí misma ni a un subdirectorio. */
function destinoValidoParaMover(origenRuta, destinoRuta, origenEsCarpeta) {
    if (destinoRuta === '' || destinoRuta === undefined) return true;
    if (origenRuta === destinoRuta) return false;
    if (origenEsCarpeta && (destinoRuta === origenRuta || destinoRuta.startsWith(origenRuta + '/'))) {
        return false;
    }
    return true;
}

async function moverACarpeta(ruta) {
    cerrarMenuContextual();

    try {
        const carpetas = await listarCarpetasRecursivo('');
        mostrarModalMoverACarpeta(ruta, carpetas);
    } catch (error) {
        console.error('Error al cargar carpetas:', error);
    } finally {
        // Actualizar el contador de palabras si existe el elemento
        actualizarContadorPalabrasSiExiste();
    }
}

function mostrarModalMoverACarpeta(rutaOrigen, carpetas) {
    const modal = document.getElementById('modal-mover-carpeta');
    if (!modal) return;

    const origenEsCarpeta = !rutaOrigen.endsWith('.html');
    const listaCarpetas = document.getElementById('lista-carpetas-destino');
    listaCarpetas.innerHTML = '';

    // Opción: Mover a raíz
    const itemRaiz = document.createElement('div');
    itemRaiz.className = 'carpeta-destino-item';
    itemRaiz.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 16px; height: 16px; vertical-align: middle;"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg> Raíz`;
    itemRaiz.onclick = () => {
        if (destinoValidoParaMover(rutaOrigen, '', origenEsCarpeta)) moverItem(rutaOrigen, '');
        else mostrarNotificacion('Destino no válido', 'warning');
    };
    listaCarpetas.appendChild(itemRaiz);

    carpetas.forEach(carpeta => {
        if (!destinoValidoParaMover(rutaOrigen, carpeta.ruta, origenEsCarpeta)) return;

        const depth = carpeta.ruta.split('/').length - 1;
        const pad = 8 + Math.min(depth, 8) * 12;
        const item = document.createElement('div');
        item.className = 'carpeta-destino-item';
        item.style.paddingLeft = `${pad}px`;
        item.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 16px; height: 16px; vertical-align: middle;"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg> ${carpeta.ruta.replace(/\//g, ' › ')}`;
        item.onclick = () => moverItem(rutaOrigen, carpeta.ruta);
        listaCarpetas.appendChild(item);
    });

    document.getElementById('modal-mover-carpeta').classList.add('active');
}

// Función moverItem eliminada - versión duplicada. La versión correcta está en la línea 1028

// ==================== GUARDAR CAPÍTULO ====================
async function guardarCapituloBiblioteca(crearVersion = false) {
    if (!bibliotecaEstado.capituloActual) return;

    // Cancelar guardado anterior si existe
    if (bibliotecaEstado.guardadoActual) {
        bibliotecaEstado.guardadoActual.abort();
        console.log('🚫 Guardado anterior cancelado');
    }

    // Crear nuevo AbortController para este guardado
    const abortController = new AbortController();
    bibliotecaEstado.guardadoActual = abortController;
    bibliotecaEstado.ultimoLlamadoGuardado = Date.now();

    actualizarEstadoGuardado('Guardando');

    try {
        let contenido = '';
        if (window.tiptapEditor) {
            contenido = window.tiptapEditor.getContent();
        }

        const res = await fetch('/api/capitulos/guardar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                nombre: bibliotecaEstado.capituloActual,
                contenido: contenido,
                crearVersion: crearVersion
            }),
            signal: abortController.signal
        });

        const data = await res.json();

        // Verificar si este guardado sigue siendo el último
        if (bibliotecaEstado.ultimoLlamadoGuardado !== Date.now() - 1000) {
            console.log('⏭️ Guardado ignorado - hay uno más reciente');
            return;
        }

        if (data.status === 'success') {
            bibliotecaEstado.contenidoGuardado = contenido;
            bibliotecaEstado.modificado = false;
            actualizarEstadoGuardado('Guardado');
            
            // Detener auto-save continuo ya que no hay cambios
            if (window.detenerAutoSaveContinuo) {
                window.detenerAutoSaveContinuo();
            }
        } else {
            actualizarEstadoGuardado('error');
            mostrarNotificacion('Error al guardar', 'error');
        }
    } catch (error) {
        // No mostrar error si fue cancelado intencionalmente
        if (error.name === 'AbortError') {
            console.log('🚫 Guardado cancelado por uno más reciente');
            return;
        }
        
        console.error('Error al guardar:', error);
        actualizarEstadoGuardado('error');
    } finally {
        // Limpiar AbortController
        if (bibliotecaEstado.guardadoActual === abortController) {
            bibliotecaEstado.guardadoActual = null;
        }
    }
}

// Exportar estado para uso externo
window.bibliotecaEstado = bibliotecaEstado;
window.cargarArbolCapitulos = cargarArbolCapitulos;
window.abrirCapitulo = abrirCapituloBiblioteca;
window.crearNuevoCapitulo = crearNuevoCapitulo;
window.crearNuevaCarpeta = crearNuevaCarpeta;
window.duplicarItem = duplicarItem;
window.confirmarEliminar = confirmarEliminar;
window.eliminarItem = eliminarItem;
window.moverACarpeta = moverACarpeta;
window.guardarCapitulo = guardarCapituloBiblioteca;
window.programarGuardadoAuto = function() {
    // Programar guardado automático con debounce
    if (typeof clearTimeout !== 'undefined') {
        clearTimeout(window.autoSaveTimer);
    }
    window.autoSaveTimer = setTimeout(() => {
        if (window.guardarCapitulo && bibliotecaEstado.modificado) {
            window.guardarCapitulo(true);
        }
        // Programar siguiente guardado si sigue modificado
        if (bibliotecaEstado.modificado) {
            window.programarGuardadoAuto();
        }
    }, 1000); // 1 segundo
};

// Iniciar timer continuo cuando se abre un capítulo
window.iniciarAutoSaveContinuo = function() {
    // Limpiar timer anterior si existe
    if (typeof clearTimeout !== 'undefined') {
        clearTimeout(window.autoSaveTimer);
    }
    
    // Iniciar timer continuo con sistema de prioridad
    function guardarContinuo() {
        // Solo guardar si hay cambios y no hay un guardado en progreso
        if (window.guardarCapitulo && bibliotecaEstado.modificado && !bibliotecaEstado.guardadoActual) {
            window.guardarCapitulo(true);
        }
        // Programar siguiente ejecución
        window.autoSaveTimer = setTimeout(guardarContinuo, 1000);
    }
    
    // Iniciar el ciclo
    guardarContinuo();
};

// Detener timer continuo
window.detenerAutoSaveContinuo = function() {
    if (typeof clearTimeout !== 'undefined') {
        clearTimeout(window.autoSaveTimer);
    }
};
window.aplicarEstadoInicialPaneles = aplicarEstadoInicialPaneles;
window.guardarEstadoPaneles = guardarEstadoPaneles;
window.mostrarModalConfiguracion = mostrarModalConfiguracion;
window.guardarConfiguracion = guardarConfiguracion;
window.aplicarTema = aplicarTema;
window.aplicarTemaPersonalizado = aplicarTemaPersonalizado;
window.renderizarPresets = renderizarPresets;
window.guardarTemaPersonalizado = guardarTemaPersonalizado;
window.inicializarFondoSombras = inicializarFondoSombras;
window.aplicarFondoSombras = aplicarFondoSombras;
window.cargarImagenesFondo = cargarImagenesFondo;
window.mostrarNotificacion = mostrarNotificacion;
window.reordenarCapitulos = reordenarCapitulos;

// ==================== VARIABLES GLOBALES ====================
let draggedOverElement = null;
let estadoPaneles = {
    panelIzquierdo: 'visible',
    panelDerecho: 'visible',
    panelNotas: 'visible'
};

// Variables para sistema de comentarios
let estadoComentario = {
    textoSeleccionado: '',
    posicionInicio: null,
    posicionFin: null,
    editando: false
};

// ==================== ESTADO GLOBAL ====================
const estado = {
    capituloActual: '',
    capituloActualId: null,  // ID numérico del capítulo actual
    capitulosOrden: [],
    usuario: null,
    modoEditor: 'edicion',
    rutaActual: '',
    autoSaveInterval: 30000,  // 30 segundos
    autoSaveTimer: null,
    dirtyFlags: {
        metadata: false,
        configuracion: false
    },
    etiquetasFiltro: [],  // Etiquetas seleccionadas para filtrar notas
    notasCargadasInicialmente: false,  // Bandera para saber si ya se cargaron notas la primera vez
};

// Hacer el estado global accesible
window.estadoGlobal = estado;

// Variables globales para el sistema de estilos
let estiloSeleccionadoParaEditar = null;
let estadoEstilos = {
    presetActivo: null,
    estilosActuales: []
};

window.estiloSeleccionadoParaEditar = estiloSeleccionadoParaEditar;
window.estadoEstilos = estadoEstilos;

async function cargarPresetsPanel() {
    try {
        const res = await fetch('/api/estilos/presets');
        const data = await res.json();

        if (data.status === 'success') {
            const selector = document.getElementById('preset-selector-panel');
            if (selector) {
                selector.innerHTML = '';
                data.presets.forEach(preset => {
                    const option = document.createElement('option');
                    option.value = preset.id;
                    option.textContent = preset.nombre;
                    if (preset.id === data.activo) {
                        option.selected = true;
                        estadoEstilos.presetActivo = preset.id;
                    }
                    selector.appendChild(option);
                });
                
                // Event listener para cambio de preset
                selector.onchange = async function() {
                    await cargarEstilosPresetPanel(this.value);
                };
                
                // Cargar estilos del preset activo y aplicar CSS
                if (data.activo) {
                    await cargarEstilosPresetPanel(data.activo);
                    await aplicarCssPresetAlEditor(data.activo);
                    await llenarSelectEstilosEditor(data.activo);
                    console.log(`🎨 Preset activo "${data.activo}" cargado y aplicado`);
                }
            }
        }
    } catch (error) {
        console.error('Error al cargar presets:', error);
    }
}

async function cargarEstilosPresetPanel(presetId) {
    try {
        const res = await fetch(`/api/estilos/preset/${presetId}/estilos`);
        const data = await res.json();

        if (data.status === 'success') {
            const container = document.getElementById('estilos-preset-lista');
            if (container) {
                container.innerHTML = '';
                estadoEstilos.estilosActuales = data.estilos;
                
                data.estilos.forEach(estilo => {
                    const div = document.createElement('div');
                    div.className = 'style-item';
                    div.style.cssText = 'cursor: pointer; display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; border: 1px solid var(--border-color); border-radius: 4px; margin-bottom: 4px; background: var(--bg-secondary);';
                    
                    div.innerHTML = `
                        <div style="flex: 1;" onclick="abrirEditorCss('${presetId}', ${JSON.stringify(estilo).replace(/"/g, '&quot;')})">
                            <div class="style-item-name">${estilo.descripcion || estilo.clase}</div>
                            <div class="style-item-class">.${estilo.clase}</div>
                        </div>
                        <div style="display: flex; gap: 4px;">
                            <button class="btn btn-sm btn-icon-only" onclick="event.stopPropagation(); abrirEditorVisual('${presetId}', ${JSON.stringify(estilo).replace(/"/g, '&quot;')})" title="Editar visual">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 14px; height: 14px;">
                                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                                </svg>
                            </button>
                            <button class="btn btn-sm btn-icon-only" onclick="event.stopPropagation(); abrirEditorCodigo('${presetId}', ${JSON.stringify(estilo).replace(/"/g, '&quot;')})" title="Editar código">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 14px; height: 14px;">
                                    <path d="M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11"></path>
                                    <polyline points="16 8 21 13 16 18"></polyline>
                                    <line x1="21" y1="13" x2="9" y2="13"></line>
                                </svg>
                            </button>
                            <button class="btn btn-sm btn-icon-only" onclick="event.stopPropagation(); eliminarEstiloDelPreset('${presetId}', '${estilo.archivo}')" title="Eliminar del preset">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 14px; height: 14px;">
                                    <polyline points="3 6 5 6 21 6"></polyline>
                                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                                </svg>
                            </button>
                        </div>
                    `;
                    
                    container.appendChild(div);
                });
            }
        }
    } catch (error) {
        console.error('Error al cargar estilos del preset:', error);
    }
}

function crearNuevoEstilo() {
    if (!estadoEstilos.presetActivo) {
        mostrarNotificacion('Debes seleccionar o activar un preset primero', 'warning');
        return;
    }

    // Pedir información específica para el nuevo estilo
    const nombre = prompt('Nombre del nuevo estilo (ej: portada, subtitulo, parrafo-especial):');
    if (!nombre || nombre.trim() === '') {
        return;
    }

    // Pedir tipo de estilo
    const tipo = prompt('Tipo de estilo (ej: H1, A1, P1, C1):');
    if (!tipo || tipo.trim() === '') {
        return;
    }

    // Pedir descripción
    const descripcion = prompt('Descripción del estilo (ej: Portada - jarsadi, centrado):');
    if (!descripcion || descripcion.trim() === '') {
        return;
    }

    const nombreLimpio = nombre.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const nombreArchivo = `${nombreLimpio}.css`;
    const nombreClase = nombreLimpio;
    const tipoLimpio = tipo.trim().toUpperCase();
    const descripcionLimpia = descripcion.trim();

    // Abrir editor visual con el nuevo estilo
    abrirEditorVisual(estadoEstilos.presetActivo, {
        archivo: nombreArchivo,
        clase: nombreClase,
        descripcion: descripcionLimpia,
        tipo: tipoLimpio,
        esNuevo: true
    });
}

async function activarPresetSeleccionado() {
    const selector = document.getElementById('preset-selector-panel');
    const presetId = selector ? selector.value : null;
    
    if (!presetId) {
        mostrarNotificacion('Debes seleccionar un preset', 'warning');
        return;
    }

    try {
        const res = await fetch('/api/estilos/preset/activar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ presetId })
        });

        const data = await res.json();
        if (data.status === 'success') {
            estadoEstilos.presetActivo = presetId;
            
            // Aplicar CSS al editor
            await aplicarCssPresetAlEditor(presetId);
            
            // Llenar select de estilos en el editor de texto
            await llenarSelectEstilosEditor(presetId);
            
            await cargarEstilosPresetPanel(presetId);
            mostrarNotificacion(`Preset activado: ${presetId}`, 'success');
        }
    } catch (error) {
        console.error('Error al activar preset:', error);
        mostrarNotificacion('Error al activar preset', 'error');
    }
}

async function aplicarCssPresetAlEditor(presetId) {
    try {
        // Eliminar el elemento <style> existente para forzar recarga
        const existingStyleEl = document.getElementById('llw-preset-css');
        if (existingStyleEl) {
            existingStyleEl.remove();
        }

        // Obtener CSS combinado del preset
        const res = await fetch(`/api/estilos/preset/${presetId}/css`);
        const data = await res.json();

        if (data.status === 'success') {
            // Traducir clases CSS al formato del editor Tiptap
            const translatedCss = traducirClasesCssParaEditor(data.css);
            
            // Crear nuevo elemento <style> con el CSS traducido
            const styleEl = document.createElement('style');
            styleEl.id = 'llw-preset-css';
            styleEl.textContent = translatedCss;
            
            // Agregar al head del documento
            document.head.appendChild(styleEl);
            
            console.log(`✅ CSS del preset "${presetId}" aplicado al editor con clases traducidas`);
        }
    } catch (error) {
        console.error('Error al aplicar CSS del preset:', error);
        mostrarNotificacion('Error al aplicar CSS del preset', 'error');
    }
}

function traducirClasesCssParaEditor(css) {
    // Traducir clases CSS al formato que espera el editor Tiptap
    // .titulo-principal -> .style-titulo-principal
    // .p1 -> .style-p1
    // .p2 -> .style-p2
    // etc.
    
    let translatedCss = css;
    
    // Mapeo de clases CSS a clases del editor Tiptap
    const classMappings = {
        // Títulos
        '\\.titulo-principal': '.style-titulo-principal',
        '\\.titulo-capitulo': '.style-titulo-capitulo',
        '\\.h1': '.style-h1',
        '\\.h2': '.style-h2',
        '\\.h3': '.style-h3',
        
        // Párrafos
        '\\.p1': '.style-p1',
        '\\.p2': '.style-p2',
        '\\.p3': '.style-p3',
        '\\.p4': '.style-p4',
        
        // Otros estilos
        '\\.cita': '.style-quote',
        '\\.blockquote': '.style-quote',
        '\\.portada': '.style-portada',
        '\\.portada2': '.style-portada2',
        '\\.portada3': '.style-portada3',
        '\\.caption': '.style-caption'
    };
    
    // Aplicar traducciones
    Object.entries(classMappings).forEach(([original, translated]) => {
        const regex = new RegExp(original, 'g');
        translatedCss = translatedCss.replace(regex, translated);
    });
    
    return translatedCss;
}

async function llenarSelectEstilosEditor(presetId) {
    try {
        // Obtener estilos del preset
        const res = await fetch(`/api/estilos/preset/${presetId}/estilos`);
        const data = await res.json();

        if (data.status === 'success') {
            const styleSelect = document.getElementById('style-select');
            if (styleSelect) {
                // Limpiar opciones existentes (mantener las básicas)
                const basicOptions = ['p', 'h1', 'h2', 'h3'];
                const options = Array.from(styleSelect.options);
                options.forEach(option => {
                    if (!basicOptions.includes(option.value)) {
                        option.remove();
                    }
                });

                // Agregar opciones de estilos del preset
                data.estilos.forEach(estilo => {
                    const option = document.createElement('option');
                    option.value = estilo.clase;
                    option.textContent = estilo.descripcion || estilo.clase;
                    styleSelect.appendChild(option);
                });

                console.log(`✅ Select de estilos actualizado con ${data.estilos.length} estilos`);
            }
        }
    } catch (error) {
        console.error('Error al llenar select de estilos:', error);
    }
}

// ==================== EDITOR DE ESTILOS ====================
function abrirEditorVisual(presetId, estilo) {
    estiloSeleccionadoParaEditar = {
        presetId: presetId,
        archivo: estilo.archivo,
        clase: estilo.clase,
        descripcion: estilo.descripcion,
        tipo: estilo.tipo,
        esNuevo: estilo.esNuevo || false
    };

    // Mostrar contenedor del editor
    const container = document.getElementById('estilo-editor-container');
    if (container) {
        container.style.display = 'block';
    }

    // Mostrar editor visual
    mostrarEditorVisual();

    // Cargar datos del estilo si no es nuevo
    if (!estilo.esNuevo) {
        cargarEstiloEnEditorVisual(estilo);
    } else {
        // Valores por defecto para nuevo estilo
        resetearEditorVisual();
    }

    // Actualizar nombre del archivo
    document.getElementById('visual-editor-filename').textContent = estilo.archivo;
}

function abrirEditorCodigo(presetId, estilo) {
    estiloSeleccionadoParaEditar = {
        presetId: presetId,
        archivo: estilo.archivo,
        clase: estilo.clase,
        descripcion: estilo.descripcion,
        tipo: estilo.tipo,
        esNuevo: estilo.esNuevo || false
    };

    // Mostrar contenedor del editor
    const container = document.getElementById('estilo-editor-container');
    if (container) {
        container.style.display = 'block';
    }

    // Mostrar editor de código
    mostrarEditorCodigo();

    // Cargar CSS del estilo
    cargarCssEnEditor(estilo);

    // Actualizar nombre del archivo
    document.getElementById('css-editor-filename').textContent = estilo.archivo;
}

function mostrarEditorVisual() {
    // Si no hay un estilo seleccionado, seleccionar el primero disponible
    if (!estiloSeleccionadoParaEditar && estadoEstilos.estilosActuales.length > 0) {
        const primerEstilo = estadoEstilos.estilosActuales[0];
        abrirEditorVisual(estadoEstilos.presetActivo, primerEstilo);
        return;
    }
    
    // Si no hay estilos disponibles, mostrar notificación
    if (!estiloSeleccionadoParaEditar) {
        mostrarNotificacion('Debes seleccionar un estilo para editar primero', 'warning');
        return;
    }
    
    // Cambiar al editor visual
    document.getElementById('editor-visual').style.display = 'block';
    document.getElementById('editor-codigo').style.display = 'none';
    document.getElementById('btn-editor-visual').classList.add('active');
    document.getElementById('btn-editor-codigo').classList.remove('active');
}

function mostrarEditorCodigo() {
    // Si no hay un estilo seleccionado, seleccionar el primero disponible
    if (!estiloSeleccionadoParaEditar && estadoEstilos.estilosActuales.length > 0) {
        const primerEstilo = estadoEstilos.estilosActuales[0];
        abrirEditorCodigo(estadoEstilos.presetActivo, primerEstilo);
        return;
    }
    
    // Si no hay estilos disponibles, mostrar notificación
    if (!estiloSeleccionadoParaEditar) {
        mostrarNotificacion('Debes seleccionar un estilo para editar primero', 'warning');
        return;
    }
    
    // Cambiar al editor de código
    document.getElementById('editor-visual').style.display = 'none';
    document.getElementById('editor-codigo').style.display = 'block';
    document.getElementById('btn-editor-codigo').classList.add('active');
    document.getElementById('btn-editor-visual').classList.remove('active');
}

function resetearEditorVisual() {
    // Valores por defecto
    document.getElementById('visual-font-size').value = '1.0';
    document.getElementById('visual-font-weight').value = '400';
    document.getElementById('visual-font-style').value = 'normal';
    document.getElementById('visual-text-align').value = 'left';
    document.getElementById('visual-line-height').value = '1.5';
    document.getElementById('visual-letter-spacing').value = '0';
    document.getElementById('visual-text-indent').value = '0';
    document.getElementById('visual-max-width').value = '100';
    document.getElementById('visual-margin-left').value = '0';
    document.getElementById('visual-margin-right').value = '0';
    document.getElementById('visual-margin-top').value = '0';
    document.getElementById('visual-margin-bottom').value = '0';
    
    // Opciones avanzadas
    document.getElementById('visual-small-caps').checked = false;
    document.getElementById('visual-all-small-caps').checked = false;
    document.getElementById('visual-text-transform').value = 'none';
    document.getElementById('visual-underline').checked = false;
    document.getElementById('visual-overline').checked = false;
    document.getElementById('visual-line-through').checked = false;
    document.getElementById('visual-underline-color').value = '#000000';
    document.getElementById('visual-opacity').value = '1';
    document.getElementById('visual-text-shadow').value = 'none';
    document.getElementById('visual-background').checked = false;
    document.getElementById('visual-background-color').value = '#ffff00';
    document.getElementById('visual-border-bottom').checked = false;
    document.getElementById('visual-border-bottom-style').value = 'solid';
    
    // Actualizar valor de opacidad
    document.getElementById('visual-opacity-value').textContent = '1.0';
}

async function cargarEstiloEnEditorVisual(estilo) {
    try {
        const res = await fetch(`/api/estilos/preset/${estiloSeleccionadoParaEditar.presetId}/estilo/${estilo.archivo}`);
        const data = await res.json();

        if (data.status === 'success') {
            // Parsear CSS y cargar en el editor visual
            parsearCssEnEditorVisual(data.contenido);
        }
    } catch (error) {
        console.error('Error al cargar estilo:', error);
        mostrarNotificacion('Error al cargar estilo', 'error');
    }
}

function parsearCssEnEditorVisual(css) {
    // Parsear CSS y extraer valores
    // Esta es una implementación básica, se puede mejorar con un parser CSS más robusto
    const cssLower = css.toLowerCase();
    
    // Función helper para establecer valor de forma segura
    const setFieldValue = (fieldId, value) => {
        const field = document.getElementById(fieldId);
        if (field && value) {
            try {
                field.value = value.trim();
            } catch (error) {
                console.warn(`No se pudo establecer valor ${value} en campo ${fieldId}:`, error);
            }
        }
    };
    
    // Función helper para convertir valores CSS a valores de input
    const convertValue = (value, type = 'text') => {
        if (!value) return '';
        
        const cleanValue = value.trim();
        
        switch (type) {
            case 'number':
                // Extraer número de valores como "1.3em", "0.01em", "10.5em"
                const numMatch = cleanValue.match(/([-\d.]+)/);
                return numMatch ? numMatch[1] : '';
            case 'percentage':
                // Extraer número de valores como "100%"
                const percMatch = cleanValue.match(/([-\d.]+)%/);
                return percMatch ? percMatch[1] : '';
            default:
                return cleanValue;
        }
    };
    
    // Extraer valores usando regex
    const fontSize = cssLower.match(/font-size:\s*([^;]+)/);
    const fontWeight = cssLower.match(/font-weight:\s*([^;]+)/);
    const fontStyle = cssLower.match(/font-style:\s*([^;]+)/);
    const textAlign = cssLower.match(/text-align:\s*([^;]+)/);
    const lineHeight = cssLower.match(/line-height:\s*([^;]+)/);
    const letterSpacing = cssLower.match(/letter-spacing:\s*([^;]+)/);
    const textIndent = cssLower.match(/text-indent:\s*([^;]+)/);
    const maxWidth = cssLower.match(/max-width:\s*([^%]+)/);
    const marginLeft = cssLower.match(/margin-left:\s*([^;]+)/);
    const marginRight = cssLower.match(/margin-right:\s*([^;]+)/);
    const marginTop = cssLower.match(/margin-top:\s*([^;]+)/);
    const marginBottom = cssLower.match(/margin-bottom:\s*([^;]+)/);

    // Cargar valores en el editor con conversión segura
    if (fontSize) setFieldValue('visual-font-size', convertValue(fontSize[1], 'number'));
    if (fontWeight) setFieldValue('visual-font-weight', fontWeight[1]);
    if (fontStyle) setFieldValue('visual-font-style', fontStyle[1]);
    if (textAlign) setFieldValue('visual-text-align', textAlign[1]);
    if (lineHeight) setFieldValue('visual-line-height', convertValue(lineHeight[1], 'number'));
    if (letterSpacing) setFieldValue('visual-letter-spacing', convertValue(letterSpacing[1], 'number'));
    if (textIndent) setFieldValue('visual-text-indent', convertValue(textIndent[1], 'number'));
    if (maxWidth) setFieldValue('visual-max-width', convertValue(maxWidth[1], 'percentage'));
    if (marginLeft) setFieldValue('visual-margin-left', convertValue(marginLeft[1], 'number'));
    if (marginRight) setFieldValue('visual-margin-right', convertValue(marginRight[1], 'number'));
    if (marginTop) setFieldValue('visual-margin-top', convertValue(marginTop[1], 'number'));
    if (marginBottom) setFieldValue('visual-margin-bottom', convertValue(marginBottom[1], 'number'));
}

async function cargarCssEnEditor(estilo) {
    try {
        const res = await fetch(`/api/estilos/preset/${estiloSeleccionadoParaEditar.presetId}/estilo/${estilo.archivo}`);
        const data = await res.json();

        if (data.status === 'success') {
            document.getElementById('css-editor').value = data.contenido;
        }
    } catch (error) {
        console.error('Error al cargar CSS:', error);
        mostrarNotificacion('Error al cargar CSS', 'error');
    }
}

function generarCssDesdeVisual() {
    // Obtener valores del editor visual
    const fontSize = document.getElementById('visual-font-size').value;
    const fontWeight = document.getElementById('visual-font-weight').value;
    const fontStyle = document.getElementById('visual-font-style').value;
    const textAlign = document.getElementById('visual-text-align').value;
    const lineHeight = document.getElementById('visual-line-height').value;
    const letterSpacing = document.getElementById('visual-letter-spacing').value;
    const textIndent = document.getElementById('visual-text-indent').value;
    const maxWidth = document.getElementById('visual-max-width').value;
    const marginLeft = document.getElementById('visual-margin-left').value;
    const marginRight = document.getElementById('visual-margin-right').value;
    const marginTop = document.getElementById('visual-margin-top').value;
    const marginBottom = document.getElementById('visual-margin-bottom').value;
    
    // Opciones avanzadas
    const smallCaps = document.getElementById('visual-small-caps').checked;
    const allSmallCaps = document.getElementById('visual-all-small-caps').checked;
    const textTransform = document.getElementById('visual-text-transform').value;
    const underline = document.getElementById('visual-underline').checked;
    const overline = document.getElementById('visual-overline').checked;
    const lineThrough = document.getElementById('visual-line-through').checked;
    const underlineColor = document.getElementById('visual-underline-color').value;
    const opacity = document.getElementById('visual-opacity').value;
    const textShadow = document.getElementById('visual-text-shadow').value;
    const background = document.getElementById('visual-background').checked;
    const backgroundColor = document.getElementById('visual-background-color').value;
    const borderBottom = document.getElementById('visual-border-bottom').checked;
    const borderBottomStyle = document.getElementById('visual-border-bottom-style').value;

    // Generar CSS - separado de UI para exportación
    let css = `/* ${estiloSeleccionadoParaEditar.descripcion} */\n`;
    css += `.${estiloSeleccionadoParaEditar.clase} {\n`;
    
    // Propiedades de tipografía
    css += `    font-size: ${fontSize}em;\n`;
    css += `    font-weight: ${fontWeight};\n`;
    css += `    font-style: ${fontStyle};\n`;
    css += `    line-height: ${lineHeight};\n`;
    css += `    letter-spacing: ${letterSpacing}em;\n`;
    css += `    text-align: ${textAlign};\n`;
    css += `    text-indent: ${textIndent}em;\n`;
    
    // Márgenes
    css += `    margin-left: ${marginLeft}em;\n`;
    css += `    margin-right: ${marginRight}em;\n`;
    css += `    margin-top: ${marginTop}em;\n`;
    css += `    margin-bottom: ${marginBottom}em;\n`;
    
    // Transformación de texto
    if (smallCaps) css += `    font-variant-caps: small-caps;\n`;
    if (allSmallCaps) css += `    font-variant-caps: all-small-caps;\n`;
    if (textTransform !== 'none') css += `    text-transform: ${textTransform};\n`;
    
    // Decoración de texto
    let textDecoration = [];
    if (underline) textDecoration.push('underline');
    if (overline) textDecoration.push('overline');
    if (lineThrough) textDecoration.push('line-through');
    if (textDecoration.length > 0) {
        css += `    text-decoration: ${textDecoration.join(' ')};\n`;
        if (underline) css += `    text-decoration-color: ${underlineColor};\n`;
    }
    
    // Opacidad
    if (opacity !== '1') css += `    opacity: ${opacity};\n`;
    
    // Sombra de texto
    if (textShadow !== 'none') {
        const shadowMap = {
            'light': '1px 1px 2px rgba(0,0,0,0.2)',
            'medium': '2px 2px 4px rgba(0,0,0,0.3)',
            'dark': '3px 3px 6px rgba(0,0,0,0.4)',
            'custom': document.getElementById('visual-text-shadow-custom').value
        };
        css += `    text-shadow: ${shadowMap[textShadow] || 'none'};\n`;
    }
    
    // Fondo
    if (background) {
        css += `    background-color: ${backgroundColor};\n`;
        css += `    padding: 0.25em 0.5em;\n`;
        css += `    border-radius: 0.25em;\n`;
    }
    
    // Borde inferior
    if (borderBottom) {
        css += `    border-bottom: 2px ${borderBottomStyle} var(--text-primary);\n`;
        css += `    padding-bottom: 0.25em;\n`;
    }
    
    // Ancho máximo
    if (maxWidth !== '100') css += `    max-width: ${maxWidth}%;\n`;
    
    css += `}\n`;

    return css;
}

async function guardarEstiloVisual() {
    if (!estiloSeleccionadoParaEditar) return;
    
    const cssGenerado = generarCssDesdeVisual();
    
    try {
        let res;
        
        if (estiloSeleccionadoParaEditar.esNuevo) {
            // Crear nuevo estilo
            res = await fetch(`/api/estilos/preset/${estiloSeleccionadoParaEditar.presetId}/estilo/crear`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    archivo: estiloSeleccionadoParaEditar.archivo,
                    clase: estiloSeleccionadoParaEditar.clase,
                    contenido: cssGenerado
                })
            });
        } else {
            // Actualizar estilo existente
            res = await fetch(`/api/estilos/preset/${estiloSeleccionadoParaEditar.presetId}/estilo/guardar`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    archivo: estiloSeleccionadoParaEditar.archivo,
                    contenido: cssGenerado
                })
            });
        }

        const data = await res.json();
        if (data.status === 'success') {
            mostrarNotificacion('Estilo guardado correctamente', 'success');
            await cargarEstilosPresetPanel(estiloSeleccionadoParaEditar.presetId);
            cerrarEditorEstilo();
        }
    } catch (error) {
        console.error('Error al guardar estilo:', error);
        mostrarNotificacion('Error al guardar estilo', 'error');
    }
}

async function guardarCssEstilo() {
    if (!estiloSeleccionadoParaEditar) return;
    
    const cssContenido = document.getElementById('css-editor').value;
    
    try {
        const res = await fetch(`/api/estilos/preset/${estiloSeleccionadoParaEditar.presetId}/estilo/guardar`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                archivo: estiloSeleccionadoParaEditar.archivo,
                contenido: cssContenido
            })
        });

        const data = await res.json();
        if (data.status === 'success') {
            mostrarNotificacion('CSS guardado correctamente', 'success');
            await cargarEstilosPresetPanel(estiloSeleccionadoParaEditar.presetId);
            cerrarEditorCss();
        }
    } catch (error) {
        console.error('Error al guardar CSS:', error);
        mostrarNotificacion('Error al guardar CSS', 'error');
    }
}

function cerrarEditorEstilo() {
    const container = document.getElementById('estilo-editor-container');
    if (container) {
        container.style.display = 'none';
    }
    estiloSeleccionadoParaEditar = null;
}

function cerrarEditorCss() {
    cerrarEditorEstilo();
}

async function eliminarEstiloDelPreset(presetId, archivo) {
    if (!confirm(`¿Eliminar el estilo "${archivo}" del preset "${presetId}"? Esta acción no se puede deshacer.`)) {
        return;
    }

    try {
        const res = await fetch(`/api/estilos/preset/${presetId}/estilo/eliminar`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ archivo })
        });

        const data = await res.json();
        if (data.status === 'success') {
            mostrarNotificacion('Estilo eliminado correctamente', 'success');
            await cargarEstilosPresetPanel(presetId);
        }
    } catch (error) {
        console.error('Error al eliminar estilo:', error);
        mostrarNotificacion('Error al eliminar estilo', 'error');
    }
}

// ==================== FUNCIONES DE TABS DEL PANEL DERECHO ====================
function cambiarTabRightSidebar(tab) {
    document.querySelectorAll('.right-sidebar-tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.right-sidebar-content').forEach(c => c.classList.add('hidden'));

    document.querySelector(`.right-sidebar-tab[data-tab="${tab}"]`).classList.add('active');
    document.querySelector(`.right-sidebar-content[data-tab="${tab}"]`).classList.remove('hidden');

    // Cargar datos específicos según el tab
    if (tab === 'exportar') {
        cargarCapitulosExportPanel();
    }
}

// Exportar funciones necesarias para el HTML
window.cargarPresetsPanel = cargarPresetsPanel;
window.cargarEstilosPresetPanel = cargarEstilosPresetPanel;
window.crearNuevoEstilo = crearNuevoEstilo;
window.activarPresetSeleccionado = activarPresetSeleccionado;
window.aplicarCssPresetAlEditor = aplicarCssPresetAlEditor;
window.llenarSelectEstilosEditor = llenarSelectEstilosEditor;
window.abrirEditorVisual = abrirEditorVisual;
window.abrirEditorCodigo = abrirEditorCodigo;
window.mostrarEditorVisual = mostrarEditorVisual;
window.mostrarEditorCodigo = mostrarEditorCodigo;
window.guardarEstiloVisual = guardarEstiloVisual;
window.guardarCssEstilo = guardarCssEstilo;
window.cerrarEditorEstilo = cerrarEditorEstilo;
window.cerrarEditorCss = cerrarEditorCss;
window.eliminarEstiloDelPreset = eliminarEstiloDelPreset;
window.cambiarTabRightSidebar = cambiarTabRightSidebar;

// Exportar funciones de búsqueda
window.inicializarBusquedaPanel = inicializarBusquedaPanel;
window.realizarBusquedaPanel = realizarBusquedaPanel;
window.buscarSiguientePanel = buscarSiguientePanel;
window.buscarAnteriorPanel = buscarAnteriorPanel;
window.irAResultadoPanel = irAResultadoPanel;
window.limpiarBusquedaPanel = limpiarBusquedaPanel;

// ==================== COMENTARIOS ====================

// Hacer funciones accesibles globalmente para Tiptap
window.mostrarIconoComentario = mostrarIconoComentario;
window.ocultarIconoComentario = ocultarIconoComentario;
window.irAComentarioEnPanel = irAComentarioEnPanel;
window.estadoComentario = estadoComentario;
window.cargarComentarios = cargarComentarios;
window.guardarComentario = guardarComentario;
window.cerrarModalComentario = cerrarModalComentario;
window.editarComentario = editarComentario;
window.eliminarComentario = eliminarComentario;
window.toggleResolverComentario = toggleResolverComentario;

// ==================== GESTIÓN DE ETIQUETAS ====================
async function cargarEtiquetasConfiguracion() {
    try {
        const res = await fetch('/api/etiquetas/listar');
        const data = await res.json();

        if (data.status === 'success') {
            const container = document.getElementById('config-etiquetas-container');
            if (!container) return;

            container.innerHTML = '';

            data.etiquetas.forEach(etiqueta => {
                const div = document.createElement('div');
                div.className = 'etiqueta-item';
                div.innerHTML = `
                    <span class="etiqueta-nombre">${etiqueta.nombre}</span>
                    <span class="etiqueta-contador">${etiqueta.contador || 0}</span>
                    <button class="btn btn-sm btn-danger" onclick="eliminarEtiquetaConfiguracion('${etiqueta.nombre}')" title="Eliminar">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 14px; height: 14px;">
                            <line x1="18" y1="6" x2="6" y2="18"></line>
                            <line x1="6" y1="6" x2="18" y2="18"></line>
                        </svg>
                    </button>
                `;
                container.appendChild(div);
            });
        }
    } catch (error) {
        console.error('Error al cargar etiquetas:', error);
    }
}

async function crearNuevaEtiqueta() {
    const input = document.getElementById('nueva-etiqueta-nombre');
    const nombres = input.value.trim().split(',').map(n => n.trim()).filter(n => n);

    if (nombres.length === 0) {
        mostrarNotificacion('Ingresa al menos un nombre para la etiqueta', 'warning');
        return;
    }

    let creadas = 0;
    let errores = 0;

    for (const nombre of nombres) {
        try {
            const res = await fetch('/api/etiquetas/crear', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ nombre, color: '#6366f1' })
            });

            const data = await res.json();

            if (data.status === 'success') {
                creadas++;
            } else {
                errores++;
            }
        } catch (error) {
            console.error('Error al crear etiqueta:', error);
            errores++;
        }
    }

    input.value = '';
    cargarEtiquetasConfiguracion();
    
    // Actualizar también los filtros del panel de notas
    cargarFiltrosNotas();

    if (creadas > 0) {
        mostrarNotificacion(`${creadas} etiqueta(s) creada(s)${errores > 0 ? `, ${errores} error(es)` : ''}`, errores > 0 ? 'warning' : 'success');
    } else {
        mostrarNotificacion('Error al crear etiqueta(s)', 'error');
    }
}

async function eliminarEtiquetaConfiguracion(nombreEtiqueta) {
    if (!confirm(`¿Estás seguro de que quieres eliminar la etiqueta "${nombreEtiqueta}"?`)) {
        return;
    }

    try {
        const res = await fetch('/api/etiquetas/eliminar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nombre: nombreEtiqueta })
        });

        const data = await res.json();

        if (data.status === 'success') {
            cargarEtiquetasConfiguracion();
            
            // Actualizar también los filtros del panel de notas
            if (typeof cargarFiltrosNotas === 'function') {
                cargarFiltrosNotas();
            }
            mostrarNotificación('Etiqueta eliminada', 'success');
        } else {
            mostrarNotificación(data.message || 'Error al eliminar etiqueta', 'error');
        }
    } catch (error) {
        console.error('Error al eliminar etiqueta:', error);
        mostrarNotificación('Error al eliminar etiqueta', 'error');
    }
}

async function cargarEtiquetasEnModal(containerId, etiquetasSeleccionadas = []) {
    try {
        const res = await fetch('/api/etiquetas/listar');
        const data = await res.json();

        if (data.status === 'success') {
            const container = document.getElementById(containerId);
            container.innerHTML = '';

            // Determinar si es el modal de notas nuevas o edición
            const esModalNuevaNota = containerId === 'nota-etiquetas-container';

            // Excluir "Este capitulo" de las etiquetas disponibles
            data.etiquetas.forEach(etiqueta => {
                if (etiqueta.nombre === 'Este capitulo') return;

                const isChecked = etiquetasSeleccionadas.includes(etiqueta.nombre);
                
                // Usar estilo de botones de filtro como en el panel de notas
                const button = document.createElement('button');
                button.className = 'filtro-nota-btn';
                if (isChecked) {
                    button.classList.add('active');
                }
                button.setAttribute('data-etiqueta', etiqueta.nombre);
                button.textContent = `${etiqueta.nombre} (${etiqueta.contador || 0})`;
                
                // Usar la función apropiada según el tipo de modal
                if (esModalNuevaNota) {
                    button.onclick = () => toggleEtiquetaSeleccionadaNueva(etiqueta.nombre);
                } else {
                    button.onclick = () => toggleEtiquetaSeleccionada(etiqueta.nombre, !isChecked);
                }
                
                container.appendChild(button);
            });
        }
    } catch (error) {
        console.error('Error al cargar etiquetas en modal:', error);
    }
}

async function toggleEtiquetaSeleccionada(nombreEtiqueta, isChecked) {
    if (!window.notaEditandoActual) return;

    // Obtener etiquetas actuales del panel
    const etiquetasContainer = document.getElementById('nota-editor-panel-etiquetas-chips');
    const etiquetasChips = etiquetasContainer?.querySelectorAll('.etiqueta-chip') || [];
    let etiquetas = Array.from(etiquetasChips).map(chip => chip.textContent);

    // Actualizar lista de etiquetas
    if (isChecked) {
        if (!etiquetas.includes(nombreEtiqueta)) {
            etiquetas.push(nombreEtiqueta);
        }
    } else {
        etiquetas = etiquetas.filter(et => et !== nombreEtiqueta);
    }

    // Actualizar el contenedor de etiquetas en el panel
    if (etiquetasContainer) {
        if (etiquetas.length > 0) {
            etiquetasContainer.innerHTML = etiquetas.map(et => `<span class="etiqueta-chip">${et}</span>`).join('');
        } else {
            etiquetasContainer.innerHTML = '<span style="color: var(--text-muted); font-size: 12px;">Sin etiquetas</span>';
        }
    }

    // Actualizar las etiquetas en el modo ver
    const viewContainer = document.getElementById('nota-editor-view-container');
    if (viewContainer) {
        let viewEtiquetas = viewContainer.querySelector('.nota-editor-view-etiquetas');
        if (!viewEtiquetas) {
            viewEtiquetas = document.createElement('div');
            viewEtiquetas.className = 'nota-editor-view-etiquetas';
            viewContainer.insertBefore(viewEtiquetas, viewContainer.firstChild);
        }
        if (etiquetas.length > 0) {
            viewEtiquetas.innerHTML = etiquetas.map(et => `<span class="etiqueta-chip" style="background-color: var(--etiqueta-${et.toLowerCase().replace(/\s+/g, '-')}-color, var(--bg-secondary)); color: var(--etiqueta-${et.toLowerCase().replace(/\s+/g, '-')}-text, var(--text-secondary)); border-color: var(--etiqueta-${et.toLowerCase().replace(/\s+/g, '-')}-border, var(--border-color));">${et}</span>`).join('');
        } else {
            viewEtiquetas.innerHTML = '';
        }
    }

    // Actualizar estado del botón en el modal
    const modalButton = document.querySelector(`#notas-editor-etiquetas-container [data-etiqueta="${nombreEtiqueta}"]`);
    if (modalButton) {
        if (isChecked) {
            modalButton.classList.add('active');
        } else {
            modalButton.classList.remove('active');
        }
    }

    // Guardar automáticamente en el servidor
    try {
        const res = await fetch('/api/notas/guardar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id: window.notaEditandoActual.id,
                titulo: window.notaEditandoActual.titulo,
                contenido: window.notaEditandoActual.contenido,
                etiquetas: etiquetas,
                capitulos_ids: window.capitulosNotaEditando || []
            })
        });
        const data = await res.json();
        if (data.status === 'success') {
            // Actualizar el estado local con los datos del servidor
            if (data.nota) {
                window.notaEditandoActual = data.nota;
            }
        }
    } catch (error) {
        console.error('Error al guardar etiquetas:', error);
    }
}

// Función específica para selección de etiquetas en notas nuevas
function toggleEtiquetaSeleccionadaNueva(nombreEtiqueta, isChecked) {
    // Obtener etiquetas actuales del contenedor
    const container = document.getElementById('nota-etiquetas-container');
    if (!container) return;
    
    // Encontrar el botón específico
    const button = container.querySelector(`[data-etiqueta="${nombreEtiqueta}"]`);
    if (!button) return;
    
    // Determinar el estado actual del botón
    const isCurrentlyActive = button.classList.contains('active');
    
    // Toggle: si está activo, desactivarlo; si está inactivo, activarlo
    if (isCurrentlyActive) {
        button.classList.remove('active');
    } else {
        button.classList.add('active');
    }
    
    console.log(`Toggle etiqueta "${nombreEtiqueta}": era ${isCurrentlyActive ? 'activo' : 'inactivo'}, ahora es ${!isCurrentlyActive ? 'activo' : 'inactivo'}`);
}

// Función para obtener etiquetas seleccionadas de un contenedor
function obtenerEtiquetasSeleccionadas(containerId) {
    console.log(`🔍 DEBUG obtenerEtiquetasSeleccionadas - containerId: ${containerId}`);
    
    const container = document.getElementById(containerId);
    if (!container) {
        console.log(`❌ DEBUG: Container no encontrado: ${containerId}`);
        return [];
    }
    
    console.log(`✅ DEBUG: Container encontrado: ${container}`);
    console.log(`🔍 DEBUG: Container HTML: ${container.innerHTML.substring(0, 200)}...`);
    
    // Obtener todos los botones (activos e inactivos)
    const allButtons = container.querySelectorAll('.filtro-nota-btn');
    console.log(`🔍 DEBUG: Total botones encontrados: ${allButtons.length}`);
    
    // Obtener botones activos
    const activeButtons = container.querySelectorAll('.filtro-nota-btn.active');
    console.log(`🔍 DEBUG: Botones activos encontrados: ${activeButtons.length}`);
    
    const etiquetas = Array.from(activeButtons).map(btn => {
        const etiqueta = btn.dataset.etiqueta || btn.textContent.trim();
        console.log(`✅ DEBUG: Etiqueta encontrada: ${etiqueta}`);
        return etiqueta;
    });
    
    console.log(`🎯 DEBUG: Etiquetas finales: ${JSON.stringify(etiquetas)}`);
    return etiquetas;
}

// Exportar funciones de etiquetas
window.cargarEtiquetasConfiguracion = cargarEtiquetasConfiguracion;
window.crearNuevaEtiqueta = crearNuevaEtiqueta;
window.eliminarEtiquetaConfiguracion = eliminarEtiquetaConfiguracion;
window.cargarEtiquetasEnModal = cargarEtiquetasEnModal;
window.toggleEtiquetaSeleccionada = toggleEtiquetaSeleccionada;

// ==================== UTILIDADES ====================
function toggleCollapsible(header) {
    const content = header.nextElementSibling;
    const isOpen = content.classList.contains('open');
    
    if (isOpen) {
        content.classList.remove('open');
        header.classList.remove('open');
    } else {
        content.classList.add('open');
        header.classList.add('open');
    }
}

// Exportar función toggleCollapsible
window.toggleCollapsible = toggleCollapsible;

// ==================== SISTEMA DE FILTROS DE NOTAS ====================
async function cargarFiltrosNotas() {
    try {
        const res = await fetch('/api/etiquetas/listar');
        const data = await res.json();

        if (data.status === 'success') {
            const container = document.getElementById('notas-filtros');
            if (!container) return;

            container.innerHTML = '';

            // Botón "Todas"
            const btnTodas = document.createElement('button');
            btnTodas.className = 'filtro-nota-btn';
            btnTodas.textContent = 'Todas';
            btnTodas.onclick = () => {
                estado.etiquetasFiltro = [];
                actualizarEstadoBotonesFiltro();
                if (typeof cargarNotasPorTipo === 'function') {
                    cargarNotasPorTipo(null);
                }
            };
            container.appendChild(btnTodas);

            // Botón "Este capitulo"
            const btnEsteCapitulo = document.createElement('button');
            btnEsteCapitulo.className = 'filtro-nota-btn';
            btnEsteCapitulo.textContent = 'Este capitulo';
            btnEsteCapitulo.dataset.etiqueta = 'Este capitulo';
            btnEsteCapitulo.onclick = () => toggleEtiquetaFiltro('Este capitulo');
            container.appendChild(btnEsteCapitulo);

            // Botones por etiqueta (excluyendo "Este capitulo")
            data.etiquetas.forEach(etiqueta => {
                if (etiqueta.nombre === 'Este capitulo') return;

                const btn = document.createElement('button');
                btn.className = 'filtro-nota-btn';
                btn.textContent = `${etiqueta.nombre} (${etiqueta.contador || 0})`;
                btn.dataset.etiqueta = etiqueta.nombre;
                btn.onclick = () => toggleEtiquetaFiltro(etiqueta.nombre);
                container.appendChild(btn);
            });

            // Actualizar estado de botones
            actualizarEstadoBotonesFiltro();
        }
    } catch (error) {
        console.error('Error al cargar filtros de notas:', error);
    }
}

function toggleEtiquetaFiltro(nombreEtiqueta) {
    if (!estado.etiquetasFiltro) {
        estado.etiquetasFiltro = [];
    }

    const index = estado.etiquetasFiltro.indexOf(nombreEtiqueta);
    if (index > -1) {
        // Desactivar etiqueta
        estado.etiquetasFiltro.splice(index, 1);
    } else {
        // Activar etiqueta
        estado.etiquetasFiltro.push(nombreEtiqueta);
    }

    actualizarEstadoBotonesFiltro();

    // Cargar notas según los filtros actuales
    if (estado.etiquetasFiltro.length === 0) {
        // Sin filtros: cargar todas las notas
        if (typeof cargarNotasPorTipo === 'function') {
            cargarNotasPorTipo(null);
        }
    } else if (estado.etiquetasFiltro.includes('Este capitulo')) {
        // Si "Este capitulo" está seleccionado
        const otrasEtiquetas = estado.etiquetasFiltro.filter(e => e !== 'Este capitulo');
        if (otrasEtiquetas.length > 0) {
            // "Este capitulo" + otras etiquetas
            if (typeof cargarNotasPorTipo === 'function') {
                cargarNotasPorTipo(estado.etiquetasFiltro);
            }
        } else {
            // Solo "Este capitulo"
            if (typeof cargarNotasPorTipo === 'function') {
                cargarNotasPorTipo(['Este capitulo']);
            }
        }
    } else {
        // Solo otras etiquetas
        if (typeof cargarNotasPorTipo === 'function') {
            cargarNotasPorTipo(estado.etiquetasFiltro);
        }
    }
}

function actualizarEstadoBotonesFiltro() {
    const botones = document.querySelectorAll('.filtro-nota-btn');
    
    botones.forEach(btn => {
        if (btn.textContent === 'Todas') {
            btn.classList.toggle('active', estado.etiquetasFiltro.length === 0);
        } else {
            btn.classList.toggle('active', estado.etiquetasFiltro.includes(btn.dataset.etiqueta));
        }
    });
}

// Exportar funciones de filtros
window.cargarFiltrosNotas = cargarFiltrosNotas;
window.toggleEtiquetaFiltro = toggleEtiquetaFiltro;
window.actualizarEstadoBotonesFiltro = actualizarEstadoBotonesFiltro;

// ==================== SISTEMA DE NOTAS ====================
async function cargarNotas() {
    console.log('[DEBUG cargarNotas] Iniciando. Filtros actuales:', estado.etiquetasFiltro, 'capituloActualId:', estado.capituloActualId);
    
    // Cargar botones de filtro
    await cargarFiltrosNotas();

    // Solo activar "Este capitulo" como default al inicio (primera carga)
    // Usamos una bandera para saber si ya se ha cargado antes
    if (!estado.notasCargadasInicialmente && estado.etiquetasFiltro.length === 0 && estado.capituloActualId) {
        console.log('[DEBUG cargarNotas] Activando filtro default "Este capitulo"');
        estado.etiquetasFiltro = ['Este capitulo'];
        actualizarEstadoBotonesFiltro();
        estado.notasCargadasInicialmente = true;
    }

    // Cargar notas según los filtros actuales
    if (estado.etiquetasFiltro.length > 0) {
        console.log('[DEBUG cargarNotas] Cargando con filtros:', estado.etiquetasFiltro);
        await cargarNotasPorTipo(estado.etiquetasFiltro);
    } else {
        // Sin filtros: cargar todas las notas de todos los capítulos
        console.log('[DEBUG cargarNotas] Cargando TODAS las notas (sin filtros)');
        await cargarNotasPorTipo(null);
    }
}

async function cargarNotasPorTipo(tipo) {
    try {
        let url = '/api/notas/listar';
        const params = new URLSearchParams();

        console.log('Cargando notas con tipo:', tipo, 'capitulo_id:', estado.capituloActualId);

        // Si el tipo es el string 'Este capitulo', convertirlo a array
        if (tipo === 'Este capitulo') {
            tipo = ['Este capitulo'];
        }

        // Si hay tipo (etiquetas), enviarlo como parámetro
        if (tipo && Array.isArray(tipo) && tipo.length > 0) {
            params.set('etiquetas', JSON.stringify(tipo));
            // Solo agregar capitulo_id si "Este capitulo" está explícitamente seleccionado
            if (tipo.includes('Este capitulo') && estado.capituloActualId) {
                params.set('capitulo_id', estado.capituloActualId);
            }
        } else if (tipo === 'general') {
            params.set('tipo', 'general');
        } else if (tipo === 'capitulo') {
            params.set('tipo', 'capitulo');
            if (estado.capituloActualId) {
                params.set('capitulo_id', estado.capituloActualId);
            }
        }
        // Si tipo es null (Todas deseleccionadas), no agregar capitulo_id

        if (params.toString()) {
            url += '?' + params.toString();
        }

        console.log('Fetching notas from:', url);
        const res = await fetch(url);
        const data = await res.json();

        if (data.status === 'success') {
            console.log('Notas recibidas:', data.notas.length, 'total:', data.total);
            renderizarNotasGenerales(data.notas);
        } else {
            console.error('Error al cargar notas:', data.message);
        }
    } catch (error) {
        console.error(`Error al cargar notas de tipo ${tipo}:`, error);
    }
}

function renderizarNotasGenerales(notas) {
    // Guardar notas en variable global para acceso desde el menú contextual
    window.notasData = notas || [];
    
    const container = document.getElementById('notas-lista');
    if (!container) return;

    container.innerHTML = '';

    if (notas.length === 0) {
        container.innerHTML = '<div class="empty-state"><p>Sin notas</p></div>';
        return;
    }

    // Ordenar notas por fecha de modificación (más recientes primero)
    notas.sort((a, b) => new Date(b.actualizada_en || b.creada_en) - new Date(a.actualizada_en || a.creada_en));

    notas.forEach(nota => {
        const card = document.createElement('div');
        card.className = 'note-card';
        card.dataset.notaId = nota.id;

        // Convertir etiquetas a array de strings
        let etiquetas = [];
        if (nota.etiquetas) {
            if (Array.isArray(nota.etiquetas)) {
                etiquetas = nota.etiquetas.map(e => typeof e === 'string' ? e : e.nombre);
            } else if (typeof nota.etiquetas === 'string') {
                etiquetas = [nota.etiquetas];
            }
        }

        // Verificar si está vinculada al capítulo actual (como en código viejo)
        const capituloId = estado.capituloActualId;
        const capitulosIds = nota.capitulos_ids || [];
        const estaVinculada = capituloId && capitulosIds.includes(capituloId);

        card.innerHTML = `
            <div class="note-card-header">
                <div class="note-card-title">${nota.titulo}</div>
                <div class="note-card-actions">
                    <button class="btn-icon ${estaVinculada ? 'active' : ''}" onclick="event.stopPropagation(); toggleVincularNota(${nota.id})" title="${estaVinculada ? 'Desvincular de este capítulo' : 'Vincular a este capítulo'}">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path>
                        </svg>
                    </button>
                    <button class="btn-icon" onclick="abrirEditorNota(${nota.id})" title="Editar">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                        </svg>
                    </button>
                    <button class="btn-icon danger" onclick="eliminarNotaDesdeMenu(${nota.id})" title="Eliminar">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="3 6 5 6 21 6"></polyline>
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                        </svg>
                    </button>
                </div>
            </div>
            ${etiquetas.length > 0 ? `
                <div class="note-card-etiquetas">
                    ${etiquetas.map(et => `<span class="note-card-etiqueta">${et}</span>`).join('')}
                </div>
            ` : ''}
            <div class="note-card-content markdown-body">
                ${nota.contenido ? marked.parse(nota.contenido.substring(0, 200) + (nota.contenido.length > 200 ? '...' : '')) : '<p style="color: var(--text-muted);">Sin contenido</p>'}
            </div>
            <div class="note-card-meta">
                ${new Date(nota.actualizada_en || nota.creada_en).toLocaleDateString()}
            </div>
        `;

        container.appendChild(card);
    });
}

// Abrir editor de notas en nueva columna (modo ver por defecto)
async function abrirEditorNotaVer(notaId) {
    const nota = window.notasData.find(n => n.id === notaId);
    if (!nota) {
        mostrarNotificacion('Nota no encontrada', 'error');
        return;
    }
    
    // Abrir el editor de notas en modo VER
    await abrirPanelEditorNotas(nota, 'view');
}

// Abrir editor de notas (función general - abre en modo ver por defecto)
async function abrirEditorNota(notaId) {
    await abrirEditorNotaVer(notaId);
}

// Abrir editor de notas en modo editar
async function abrirEditorNotaEditar(notaId) {
    const nota = window.notasData.find(n => n.id === notaId);
    if (!nota) {
        mostrarNotificacion('Nota no encontrada', 'error');
        return;
    }
    
    // Abrir el editor de notas en modo EDITAR
    await abrirPanelEditorNotas(nota, 'edit');
}

async function abrirPanelEditorNotas(nota, modo = 'view') {
    // Crear o mostrar el panel del editor de notas
    let editorPanel = document.getElementById('notas-editor-panel');
    
    if (!editorPanel) {
        // Crear el panel si no existe
        editorPanel = document.createElement('div');
        editorPanel.id = 'notas-editor-panel';
        editorPanel.className = 'notes-editor-panel';
        
        // Insertar después del editor
        const editorContainer = document.querySelector('.editor-container');
        if (editorContainer) {
            editorContainer.appendChild(editorPanel);
        }
    }
    
    // Extraer etiquetas y capítulos
    let etiquetasNombres = [];
    if (nota.etiquetas) {
        if (Array.isArray(nota.etiquetas)) {
            etiquetasNombres = nota.etiquetas.map(e => typeof e === 'string' ? e : e.nombre);
        } else if (typeof nota.etiquetas === 'string') {
            etiquetasNombres = [nota.etiquetas];
        }
    }
    
    const capitulosIds = nota.capitulos_ids || [];
    console.log('[abrirPanelEditorNotas] nota.capitulos_ids:', nota.capitulos_ids);
    
    const isEditMode = modo === 'edit';
    
    // Renderizar el contenido del panel
    editorPanel.innerHTML = `
        <div class="notes-editor-header">
            <button class="btn-icon" onclick="cerrarPanelEditorNotas()" title="Cerrar">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
            </button>
            <input type="text" id="nota-editor-titulo" class="nota-editor-titulo-input" value="${nota.titulo}" placeholder="Título de la nota">
            <div class="nota-editor-mode-toggle">
                <button class="mode-btn ${isEditMode ? '' : 'active'}" data-mode="view" onclick="switchNotaEditorMode('view')">Ver</button>
                <button class="mode-btn ${isEditMode ? 'active' : ''}" data-mode="edit" onclick="switchNotaEditorMode('edit')">Editar</button>
            </div>
        </div>
        
        <div class="notes-editor-section">
            <!-- Botón de etiquetas con icono y lista de cajas -->
            <div style="flex: 1; display: flex; align-items: center; gap: 8px;">
                <button type="button" class="btn btn-secondary btn-icon-only" onclick="mostrarModalEtiquetasNotas()" title="Editar etiquetas">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 18px; height: 18px;">
                        <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path>
                        <line x1="7" y1="7" x2="7.01" y2="7"></line>
                    </svg>
                </button>
                <div id="nota-editor-panel-etiquetas-chips" style="display: flex; gap: 4px; flex-wrap: wrap; flex: 1;">
                    ${etiquetasNombres.length > 0 ? etiquetasNombres.map(et => `<span class="etiqueta-chip">${et}</span>`).join('') : '<span style="color: var(--text-muted); font-size: 12px;">Sin etiquetas</span>'}
                </div>
            </div>
            
            <!-- Botón de capítulos con icono y lista de cajas -->
            <div style="flex: 1; display: flex; align-items: center; gap: 8px;">
                <button type="button" class="btn btn-secondary btn-icon-only" onclick="mostrarModalCapitulos('editar')" title="Editar capítulos">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 18px; height: 18px;">
                        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
                        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
                    </svg>
                </button>
                <div id="nota-editor-panel-capitulos-chips" style="display: flex; gap: 4px; flex-wrap: wrap; flex: 1;">
                    ${capitulosIds.length > 0 ? 'Cargando capítulos...' : '<span style="color: var(--text-muted); font-size: 12px;">Sin capítulos</span>'}
                </div>
            </div>
        </div>
        
        <div class="notes-editor-content">
            <div id="nota-editor-edit-container" class="nota-editor-container ${isEditMode ? '' : 'hidden'}">
                <textarea id="nota-editor-contenido" class="nota-editor-textarea" placeholder="Escribe tu nota en Markdown...">${nota.contenido || ''}</textarea>
            </div>
            <div id="nota-editor-view-container" class="nota-editor-container ${isEditMode ? 'hidden' : ''}">
                ${etiquetasNombres.length > 0 ? `<div class="nota-editor-view-etiquetas">${etiquetasNombres.map(et => `<span class="etiqueta-chip" style="background-color: var(--etiqueta-${et.toLowerCase().replace(/\s+/g, '-')}-color, var(--bg-secondary)); color: var(--etiqueta-${et.toLowerCase().replace(/\s+/g, '-')}-text, var(--text-secondary)); border-color: var(--etiqueta-${et.toLowerCase().replace(/\s+/g, '-')}-border, var(--border-color));">${et}</span>`).join('')}</div>` : ''}
                <div id="nota-editor-preview" class="nota-editor-preview markdown-body">${nota.contenido ? marked.parse(nota.contenido) : '<p style="color: var(--text-muted);">Sin contenido</p>'}</div>
            </div>
        </div>
        <div class="notes-editor-footer">
            <div class="notes-editor-actions">
                <button class="btn btn-icon-only danger" onclick="eliminarNotaEditor()" title="Eliminar">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="3 6 5 6 21 6"></polyline>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                    </svg>
                </button>
                <button class="btn btn-icon-only primary" onclick="guardarNotaEditada()" title="Guardar y cerrar">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path>
                        <polyline points="17 21 17 13 7 13 7 21"></polyline>
                        <polyline points="7 3 7 8 15 8"></polyline>
                    </svg>
                </button>
            </div>
        </div>
    `;
    
    // Guardar la nota actual globalmente
    window.notaEditandoActual = nota;
    window.capitulosNotaEditando = capitulosIds;
    
    // Actualizar las listas de etiquetas y capítulos
    await actualizarListasEditorNotas(etiquetasNombres, capitulosIds);
    
    // Ocultar el panel derecho para que el editor de notas quede visible
    const rightSidebar = document.getElementById('right-sidebar');
    if (rightSidebar) {
        rightSidebar.classList.add('hidden');
    }
    
    editorPanel.classList.add('active');
}

function cerrarPanelEditorNotas(sinRecargar = false) {
    const editorPanel = document.getElementById('notas-editor-panel');
    if (editorPanel) {
        editorPanel.classList.remove('active');
    }
    
    // Volver a mostrar el panel de notas
    const rightSidebar = document.getElementById('right-sidebar');
    if (rightSidebar) {
        rightSidebar.classList.remove('hidden');
    }
    
    // Limpiar estado global
    window.notaEditandoActual = null;
    window.capitulosNotaEditando = [];
    
    if (!sinRecargar) {
        cargarNotas();
    }
}

function switchNotaEditorMode(mode) {
    const editContainer = document.getElementById('nota-editor-edit-container');
    const viewContainer = document.getElementById('nota-editor-view-container');
    const buttons = document.querySelectorAll('.nota-editor-mode-toggle .mode-btn');
    
    buttons.forEach(btn => {
        btn.classList.toggle('active', btn.dataset.mode === mode);
    });
    
    if (mode === 'edit') {
        editContainer.classList.remove('hidden');
        viewContainer.classList.add('hidden');
    } else {
        editContainer.classList.add('hidden');
        viewContainer.classList.remove('hidden');
        actualizarPreviewNotaEditor();
    }
}

function actualizarPreviewNotaEditor() {
    const contenido = document.getElementById('nota-editor-contenido')?.value || '';
    const preview = document.getElementById('nota-editor-preview');
    
    if (preview) {
        if (contenido) {
            preview.innerHTML = marked.parse(contenido);
        } else {
            preview.innerHTML = '<p style="color: var(--text-muted);">Sin contenido</p>';
        }
    }
}

async function guardarNotaEditada() {
    const nota = window.notaEditandoActual;
    if (!nota) return;
    
    const titulo = document.getElementById('nota-editor-titulo')?.value.trim();
    const contenido = document.getElementById('nota-editor-contenido')?.value.trim();
    
    // Obtener etiquetas del contenedor en el panel
    const etiquetasContainer = document.getElementById('nota-editor-panel-etiquetas-chips');
    const etiquetasChips = etiquetasContainer?.querySelectorAll('.etiqueta-chip') || [];
    const etiquetas = Array.from(etiquetasChips).map(chip => chip.textContent);
    
    if (!titulo) {
        mostrarNotificacion('Ingresa un título para la nota', 'warning');
        return;
    }
    
    try {
        const res = await fetch('/api/notas/guardar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id: nota.id,
                titulo,
                contenido,
                etiquetas,
                capitulos_ids: window.capitulosNotaEditando || []
            })
        });
        
        const data = await res.json();
        
        if (data.status === 'success') {
            mostrarNotificacion('Nota guardada', 'success');
            // Actualizar el estado de la nota actual
            window.notaEditandoActual = {
                ...window.notaEditandoActual,
                titulo,
                contenido,
                etiquetas,
                capitulos_ids: window.capitulosNotaEditando || []
            };
            
            cerrarPanelEditorNotas(true); // No recargar aquí
            // Recargar la lista una sola vez para mostrar los cambios
            cargarNotas();
        } else {
            mostrarNotificacion(data.message || 'Error al guardar nota', 'error');
        }
    } catch (error) {
        console.error('Error al guardar nota:', error);
        mostrarNotificacion('Error al guardar nota', 'error');
    }
}

async function eliminarNotaEditor() {
    const nota = window.notaEditandoActual;
    if (!nota) return;
    
    if (!confirm('¿Eliminar esta nota? Esta acción no se puede deshacer.')) {
        return;
    }
    
    try {
        const res = await fetch('/api/notas/eliminar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: nota.id })
        });
        
        const data = await res.json();
        
        if (data.status === 'success') {
            mostrarNotificacion('Nota eliminada', 'success');
            cerrarPanelEditorNotas(true); // No recargar aquí
            // Recargar la lista una sola vez para mostrar los cambios
            cargarNotas();
        } else {
            mostrarNotificacion(data.message || 'Error al eliminar nota', 'error');
        }
    } catch (error) {
        console.error('Error al eliminar nota:', error);
        mostrarNotificacion('Error al eliminar nota', 'error');
    }
}

async function actualizarListasEditorNotas(etiquetasNombres, capitulosIds) {
    // Actualizar lista de etiquetas en el panel (con cajas)
    const etiquetasChipsPanel = document.getElementById('nota-editor-panel-etiquetas-chips');
    if (etiquetasChipsPanel) {
        if (etiquetasNombres.length > 0) {
            etiquetasChipsPanel.innerHTML = etiquetasNombres.map(et => `<span class="etiqueta-chip">${et}</span>`).join('');
        } else {
            etiquetasChipsPanel.innerHTML = '<span style="color: var(--text-muted); font-size: 12px;">Sin etiquetas</span>';
        }
    }
    
    // Actualizar lista de capítulos en el panel (con cajas)
    const capitulosChipsPanel = document.getElementById('nota-editor-panel-capitulos-chips');
    if (capitulosChipsPanel) {
        if (capitulosIds.length > 0) {
            const capitulosNombres = await obtenerNombresCapitulos(capitulosIds);
            capitulosChipsPanel.innerHTML = capitulosNombres.map(cap => `<span class="etiqueta-chip">${cap}</span>`).join('');
        } else {
            capitulosChipsPanel.innerHTML = '<span style="color: var(--text-muted); font-size: 12px;">Sin capítulos</span>';
        }
    }
}

async function obtenerNombresCapitulos(capitulosIds) {
    try {
        const res = await fetch('/api/capitulos/lista-db');
        const data = await res.json();
        
        if (data.status === 'success') {
            const idToName = {};
            data.capitulos.forEach(cap => {
                idToName[cap.id] = cap.titulo || cap.ruta.split('/').pop().replace('.html', '');
            });
            
            return capitulosIds.map(id => idToName[id] || `Capítulo ${id}`);
        }
    } catch (error) {
        console.error('Error al obtener nombres de capítulos:', error);
    }
    
    return capitulosIds.map(id => `Capítulo ${id}`);
}

// Estado temporal para capítulos seleccionados en nota nueva
let capitulosNotaNueva = [];
let capitulosNotaEditando = [];

async function mostrarModalCapitulos(tipo) {
    // Obtener datos frescos del servidor para asegurar que tenemos los últimos capítulos
    if (tipo === 'editar' && window.notaEditandoActual && window.notaEditandoActual.id) {
        try {
            const res = await fetch(`/api/notas/${window.notaEditandoActual.id}`);
            if (res.ok) {
                const nota = await res.json();
                if (nota.capitulos_ids) {
                    window.capitulosNotaEditando = [...nota.capitulos_ids];
                    console.log('[DEBUG mostrarModalCapitulos] Capitulos actualizados desde servidor:', window.capitulosNotaEditando);
                }
            }
        } catch (error) {
            console.error('Error al obtener capitulos actualizados:', error);
        }
    }
    
    if (tipo === 'nueva') {
        await cargarCapitulosEnModalSeleccion(capitulosNotaNueva);
    } else if (tipo === 'editar') {
        // Usar window.capitulosNotaEditando si existe (nuevo editor de notas), sino usar la variable global
        const capitulos = window.capitulosNotaEditando || capitulosNotaEditando;
        await cargarCapitulosEnModalSeleccion(capitulos);
    }
    document.getElementById('modal-seleccionar-capitulos')?.classList.add('active');
}

async function cargarCapitulosEnModalSeleccion(capitulosSeleccionados = []) {
    try {
        console.log('Cargando capítulos en modal. Capítulos seleccionados:', capitulosSeleccionados);

        // Primero obtener capítulos de la DB para tener el mapeo de IDs
        const resDB = await fetch('/api/capitulos/lista-db');
        const dataDB = await resDB.json();

        // Crear mapa de ruta -> ID de capítulo
        const rutaToId = {};
        if (dataDB.status === 'success') {
            dataDB.capitulos.forEach(cap => {
                rutaToId[cap.ruta] = cap.id;
            });
        }
        console.log('Mapa ruta->ID:', rutaToId);

        // Obtener lista de archivos del sistema de archivos (como la biblioteca)
        const res = await fetch('/api/capitulos/listar');
        const data = await res.json();

        if (data.status === 'success') {
            const container = document.getElementById('seleccionar-capitulos-container');
            container.innerHTML = '';

            // Filtrar solo archivos .html
            const archivos = data.items.filter(item => !item.es_carpeta && item.nombre.endsWith('.html'));

            archivos.forEach(archivo => {
                const capituloId = rutaToId[archivo.ruta] || null;
                const item = document.createElement('div');
                item.className = 'capitulo-item';

                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.id = `capitulo-select-${archivo.ruta}`;
                checkbox.value = archivo.ruta;
                checkbox.dataset.capituloId = capituloId || '';
                // Marcar si está en capitulosSeleccionados por ID
                checkbox.checked = capituloId ? capitulosSeleccionados.includes(capituloId) : false;
                console.log(`Archivo: ${archivo.ruta}, ID: ${capituloId}, Checked: ${checkbox.checked}`);
                checkbox.onchange = () => toggleCapituloSeleccionado(archivo.ruta, capituloId);

                const label = document.createElement('label');
                label.htmlFor = `capitulo-select-${archivo.ruta}`;
                label.className = 'capitulo-item-label';
                label.textContent = archivo.nombre.replace('.html', '');

                item.appendChild(checkbox);
                item.appendChild(label);
                container.appendChild(item);
            });

            if (archivos.length === 0) {
                container.innerHTML = '<p style="padding: 12px; color: var(--text-muted);">No hay capítulos disponibles</p>';
            }
        }
    } catch (error) {
        console.error('Error al cargar capítulos:', error);
    }
}

async function toggleCapituloSeleccionado(ruta, capituloId) {
    console.log('[DEBUG toggleCapituloSeleccionado] ruta:', ruta, 'capituloId:', capituloId);
    console.log('[DEBUG toggleCapituloSeleccionado] window.notaEditandoActual:', !!window.notaEditandoActual, 'window.capitulosNotaEditando:', window.capitulosNotaEditando);
    console.log('[DEBUG toggleCapituloSeleccionado] window.capitulosNotaNueva:', window.capitulosNotaNueva);
    const checkbox = document.getElementById(`capitulo-select-${ruta}`);
    const isChecked = checkbox.checked;

    // Si no hay capituloId, crear uno en la DB
    let finalCapituloId = capituloId;
    if (!finalCapituloId && isChecked) {
        try {
            const resCrear = await fetch('/api/capitulos/crear-desde-archivo', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ruta })
            });
            const dataCrear = await resCrear.json();
            if (dataCrear.status === 'success') {
                finalCapituloId = dataCrear.capitulo_id;
                // Actualizar el checkbox con el nuevo ID
                checkbox.dataset.capituloId = finalCapituloId;
            } else {
                console.error('Error al crear capítulo:', dataCrear.message);
                mostrarNotificacion('Error al vincular capítulo', 'error');
                checkbox.checked = false;
                return;
            }
        } catch (error) {
            console.error('Error al crear capítulo:', error);
            mostrarNotificacion('Error al vincular capítulo', 'error');
            checkbox.checked = false;
            return;
        }
    }

    // Determinar si es edición o creación
    if (window.notaEditandoActual) {
        // Caso: Editando nota existente
        console.log('[DEBUG toggleCapituloSeleccionado] Modo: EDICIÓN');
        if (!window.capitulosNotaEditando) {
            window.capitulosNotaEditando = [];
        }
        
        if (isChecked) {
            // Agregar el capítulo seleccionado
            if (finalCapituloId && !window.capitulosNotaEditando.includes(finalCapituloId)) {
                window.capitulosNotaEditando.push(finalCapituloId);
            }
        } else {
            // Quitar el capítulo desmarcado
            if (finalCapituloId) {
                window.capitulosNotaEditando = window.capitulosNotaEditando.filter(id => id !== finalCapituloId);
            }
        }
        
        console.log('[DEBUG toggleCapituloSeleccionado] capitulos edición actualizados:', window.capitulosNotaEditando);
        
        // Actualizar los chips en el panel dinámico del editor de notas
        const panelChips = document.getElementById('nota-editor-panel-capitulos-chips');
        if (panelChips && window.capitulosNotaEditando.length > 0) {
            const capitulosNombres = await obtenerNombresCapitulos(window.capitulosNotaEditando);
            panelChips.innerHTML = capitulosNombres.map(cap => `<span class="etiqueta-chip">${cap}</span>`).join('');
        } else if (panelChips) {
            panelChips.innerHTML = '<span style="color: var(--text-muted); font-size: 12px;">Sin capítulos</span>';
        }
        
        // Guardar automáticamente en el servidor
        try {
            const res = await fetch('/api/notas/guardar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    id: window.notaEditandoActual.id,
                    titulo: window.notaEditandoActual.titulo,
                    contenido: window.notaEditandoActual.contenido,
                    etiquetas: window.notaEditandoActual.etiquetas || [],
                    capitulos_ids: window.capitulosNotaEditando || []
                })
            });
            const data = await res.json();
            if (data.status === 'success') {
                console.log('[DEBUG toggleCapituloSeleccionado] Guardado automático exitoso');
            } else {
                console.error('[DEBUG toggleCapituloSeleccionado] Error al guardar:', data.message);
            }
        } catch (error) {
            console.error('[DEBUG toggleCapituloSeleccionado] Error al guardar automáticamente:', error);
        }
    } else {
        // Caso: Creando nota nueva
        console.log('[DEBUG toggleCapituloSeleccionado] Modo: CREACIÓN');
        if (!window.capitulosNotaNueva) {
            window.capitulosNotaNueva = [];
        }
        
        if (isChecked) {
            // Agregar el capítulo seleccionado
            if (finalCapituloId && !window.capitulosNotaNueva.includes(finalCapituloId)) {
                window.capitulosNotaNueva.push(finalCapituloId);
            }
        } else {
            // Quitar el capítulo desmarcado
            if (finalCapituloId) {
                window.capitulosNotaNueva = window.capitulosNotaNueva.filter(id => id !== finalCapituloId);
            }
        }
        
        console.log('[DEBUG toggleCapituloSeleccionado] capitulos nueva nota actualizados:', window.capitulosNotaNueva);
        
        // Actualizar contador
        actualizarContadorCapitulos('nueva');
    }
    
    // Actualizar el contador correspondiente
    actualizarContadorCapitulos(window.notaEditandoActual ? 'editando' : 'nueva');
}

// Funciones para modales de notas
function mostrarModalNuevaNota() {
    cargarEtiquetasEnModal('nota-etiquetas-container');
    // Limpiar estado temporal
    window.capitulosNotaNueva = [];
    actualizarContadorCapitulos('nueva');
    document.getElementById('modal-nueva-nota').classList.add('active');
}

async function crearNuevaNota() {
    console.log('🚀 [DEBUG crearNuevaNota] Iniciando función');
    
    const titulo = document.getElementById('nota-titulo').value.trim();
    const contenido = document.getElementById('nota-contenido').value.trim();
    
    console.log('🔍 [DEBUG crearNuevaNota] Título y contenido obtenidos');
    console.log('  Título:', titulo);
    console.log('  Contenido:', contenido);
    
    // Debug del container de etiquetas
    const container = document.getElementById('nota-etiquetas-container');
    console.log('🔍 [DEBUG crearNuevaNota] Container:', container);
    if (container) {
        console.log('🔍 [DEBUG crearNuevaNota] Container HTML:', container.innerHTML.substring(0, 300));
        const allButtons = container.querySelectorAll('.filtro-nota-btn');
        console.log('🔍 [DEBUG crearNuevaNota] Total botones:', allButtons.length);
        const activeButtons = container.querySelectorAll('.filtro-nota-btn.active');
        console.log('🔍 [DEBUG crearNuevaNota] Botones activos:', activeButtons.length);
    }
    
    console.log('🔍 [DEBUG crearNuevaNota] A punto de llamar a obtenerEtiquetasSeleccionadas');
    let etiquetas = [];
    
    // Verificar si la función existe
    if (typeof obtenerEtiquetasSeleccionadas === 'function') {
        console.log('✅ [DEBUG crearNuevaNota] obtenerEtiquetasSeleccionadas existe, llamando...');
        try {
            etiquetas = obtenerEtiquetasSeleccionadas('nota-etiquetas-container');
            console.log('✅ [DEBUG crearNuevaNota] obtenerEtiquetasSeleccionadas ejecutado correctamente');
        } catch (error) {
            console.error('❌ [DEBUG crearNuevaNota] Error al llamar a obtenerEtiquetasSeleccionadas:', error.message);
            console.error('❌ [DEBUG crearNuevaNota] Stack trace:', error.stack);
        }
    } else {
        console.error('❌ [DEBUG crearNuevaNota] obtenerEtiquetasSeleccionadas NO existe o no es una función');
        console.error('❌ [DEBUG crearNuevaNota] typeof obtenerEtiquetasSeleccionadas:', typeof obtenerEtiquetasSeleccionadas);
    }
    
    console.log('🔍 [DEBUG crearNuevaNota] Resultado de obtenerEtiquetasSeleccionadas:', etiquetas);
    
    const capitulos_ids = window.capitulosNotaNueva || [];

    console.log('🔍 DEBUG - Datos para crear nota:');
    console.log('  Título:', titulo);
    console.log('  Contenido:', contenido);
    console.log('  Etiquetas:', etiquetas);
    console.log('  Capítulos IDs:', capitulos_ids);
    console.log('  window.capitulosNotaNueva:', window.capitulosNotaNueva);

    if (!titulo) {
        mostrarNotificacion('Ingresa un título para la nota', 'warning');
        return;
    }

    try {
        const bodyData = {
            titulo,
            contenido,
            etiquetas,
            capitulos_ids: capitulos_ids,
            usuario_id: estado.usuario ? estado.usuario.id : null
        };
        
        console.log('🔍 DEBUG - Body enviado:', JSON.stringify(bodyData, null, 2));

        const res = await fetch('/api/notas/crear', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(bodyData)
        });

        const data = await res.json();

        if (data.status === 'success') {
            await cargarNotas();
            // Actualizar el estado con la nota recién creada
            if (data.nota) {
                window.notaEditandoActual = data.nota;
                window.capitulosNotaEditando = data.nota.capitulos_ids || [];
            }
            document.getElementById('modal-nueva-nota').classList.remove('active');
            document.getElementById('nota-titulo').value = '';
            document.getElementById('nota-contenido').value = '';
            window.capitulosNotaNueva = []; // Limpiar estado temporal
            actualizarContadorCapitulos('nueva');
            mostrarNotificacion('Nota creada', 'success');
        } else {
            mostrarNotificacion(data.message || 'Error al crear nota', 'error');
        }
    } catch (error) {
        console.error('Error al crear nota:', error);
        mostrarNotificacion('Error al crear nota', 'error');
    }
}


function actualizarContadorCapitulos(tipo) {
    const contador = document.getElementById(`capitulos-contador-${tipo}`);
    const capitulos = tipo === 'nueva' ? window.capitulosNotaNueva : window.capitulosNotaEditando;
    if (contador) {
        contador.textContent = capitulos ? capitulos.length : 0;
    }
}

// Funciones para modales de etiquetas
function mostrarModalEtiquetasNotas() {
    // Obtener etiquetas actuales del editor de notas (como en código viejo)
    const etiquetasContainer = document.getElementById('nota-editor-panel-etiquetas-chips');
    const etiquetasChips = etiquetasContainer?.querySelectorAll('.etiqueta-chip') || [];
    const etiquetasActuales = Array.from(etiquetasChips).map(chip => chip.textContent);
    
    // Cargar etiquetas en el modal
    cargarEtiquetasEnModal('notas-editor-etiquetas-container', etiquetasActuales);
    document.getElementById('modal-seleccionar-etiquetas-notas')?.classList.add('active');
}

function cerrarModalEtiquetasNotas() {
    // Obtener etiquetas seleccionadas del modal (adaptado para botones)
    const container = document.getElementById('notas-editor-etiquetas-container');
    const activeButtons = container?.querySelectorAll('.filtro-nota-btn.active') || [];
    const etiquetasSeleccionadas = Array.from(activeButtons).map(btn => btn.dataset.etiqueta);
    
    // Actualizar los chips en el panel dinámico del editor de notas (como en código viejo)
    const panelChips = document.getElementById('nota-editor-panel-etiquetas-chips');
    if (panelChips) {
        if (etiquetasSeleccionadas.length > 0) {
            panelChips.innerHTML = etiquetasSeleccionadas.map(et => `<span class="etiqueta-chip">${et}</span>`).join('');
        } else {
            panelChips.innerHTML = '<span style="color: var(--text-muted); font-size: 12px;">Sin etiquetas</span>';
        }
    }
    
    // Actualizar las etiquetas en el modo ver si existe (como en código viejo)
    const viewContainer = document.getElementById('nota-editor-view-container');
    if (viewContainer) {
        const viewEtiquetas = viewContainer.querySelector('.nota-editor-view-etiquetas');
        if (viewEtiquetas) {
            if (etiquetasSeleccionadas.length > 0) {
                viewEtiquetas.innerHTML = etiquetasSeleccionadas.map(et => `<span class="etiqueta-chip" style="background-color: var(--etiqueta-${et.toLowerCase().replace(/\s+/g, '-')}-color, var(--bg-secondary)); color: var(--etiqueta-${et.toLowerCase().replace(/\s+/g, '-')}-text, var(--text-secondary)); border-color: var(--etiqueta-${et.toLowerCase().replace(/\s+/g, '-')}-border, var(--border-color));">${et}</span>`).join('');
            } else {
                viewEtiquetas.innerHTML = '';
            }
        }
    }
    
    // Actualizar el estado de la nota que se está editando (como en código viejo)
    if (window.notaEditandoActual) {
        window.notaEditandoActual.etiquetas = etiquetasSeleccionadas;
        
        // Guardar las etiquetas en la nota automáticamente
        guardarEtiquetasNotaEditada(etiquetasSeleccionadas);
    }
    
    // Cerrar el modal
    document.getElementById('modal-seleccionar-etiquetas-notas')?.classList.remove('active');
}

async function guardarEtiquetasNotaEditada(etiquetas) {
    if (!window.notaEditandoActual) {
        console.error('No hay nota editando para guardar etiquetas');
        return;
    }
    
    try {
        const res = await fetch('/api/notas/guardar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id: window.notaEditandoActual.id,
                titulo: window.notaEditandoActual.titulo,
                contenido: window.notaEditandoActual.contenido,
                etiquetas,
                capitulos_ids: window.capitulosNotaEditando || []
            })
        });
        
        const data = await res.json();
        if (data.status === 'success') {
            // Actualizar estado local
            window.notaEditandoActual.etiquetas = etiquetas;
            // Actualizar preview si está en modo ver
            actualizarPreviewNotaEditor();
        }
    } catch (error) {
        console.error('Error al guardar etiquetas:', error);
    }
}

async function vincularNotaACapitulo(notaId) {
    cerrarMenuNota();

    const capituloId = estado.capituloActualId;
    if (!capituloId) {
        mostrarNotificacion('No hay un capítulo actual seleccionado', 'warning');
        return;
    }

    try {
        // Obtener la nota actual
        const res = await fetch(`/api/notas/${notaId}`);
        const nota = await res.json();

        if (!res.ok || !nota) {
            mostrarNotificacion('Nota no encontrada', 'error');
            return;
        }

        console.log('DEBUG - nota.capitulos_ids:', nota.capitulos_ids);
        console.log('DEBUG - nota.capitulos_ids tipo:', typeof nota.capitulos_ids);

        const capitulosIds = nota.capitulos_ids || [];
        const estaVinculada = capitulosIds.includes(capituloId);

        let nuevosCapitulos;
        if (estaVinculada) {
            // Desvincular: quitar el capítulo actual
            nuevosCapitulos = capitulosIds.filter(id => id !== capituloId);
        } else {
            // Vincular: agregar el capítulo actual
            nuevosCapitulos = [...capitulosIds, capituloId];
        }

        // Convertir etiquetas a array de strings si es necesario
        let etiquetas = nota.etiquetas || [];
        if (Array.isArray(nota.etiquetas)) {
            etiquetas = nota.etiquetas.map(e => typeof e === 'string' ? e : e.nombre);
        } else if (typeof nota.etiquetas === 'string') {
            etiquetas = [nota.etiquetas];
        }

        const bodyData = {
            id: notaId,
            titulo: nota.titulo,
            contenido: nota.contenido,
            etiquetas: etiquetas,
            capitulos_ids: nuevosCapitulos
        };
        console.log('DEBUG - Datos enviados al backend:', bodyData);

        const resGuardar = await fetch('/api/notas/guardar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(bodyData)
        });

        const data = await resGuardar.json();
        if (data.status === 'success') {
            mostrarNotificacion(estaVinculada ? 'Nota desvinculada del capítulo' : 'Nota vinculada al capítulo', 'success');
            await cargarNotas();
        } else {
            mostrarNotificacion(data.message || 'Error al vincular nota', 'error');
        }
    } catch (error) {
        console.error('Error al vincular nota:', error);
        mostrarNotificacion('Error al vincular nota', 'error');
    }
}

// Toggle vincular/desvincular nota del capítulo actual
async function toggleVincularNota(notaId) {
    await vincularNotaACapitulo(notaId);
}

async function eliminarNotaDesdeMenu(notaId) {
    if (!confirm('¿Eliminar esta nota? Esta acción no se puede deshacer.')) {
        return;
    }

    try {
        const res = await fetch('/api/notas/eliminar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: notaId })
        });

        const data = await res.json();

        if (data.status === 'success') {
            mostrarNotificacion('Nota eliminada', 'success');
            await cargarNotas();
        } else if (res.status === 404) {
            // Nota no existe, simplemente recargar la lista
            mostrarNotificacion('Nota no encontrada, recargando lista...', 'info');
            await cargarNotas();
        } else {
            mostrarNotificacion(data.message || 'Error al eliminar nota', 'error');
        }
    } catch (error) {
        console.error('Error al eliminar nota:', error);
        mostrarNotificacion('Error al eliminar nota', 'error');
    }
}

// Exportar funciones adicionales
window.abrirEditorNota = abrirEditorNota;
window.abrirEditorNotaVer = abrirEditorNotaVer;
window.abrirEditorNotaEditar = abrirEditorNotaEditar;
window.abrirPanelEditorNotas = abrirPanelEditorNotas;
window.cerrarPanelEditorNotas = cerrarPanelEditorNotas;
window.switchNotaEditorMode = switchNotaEditorMode;
window.actualizarPreviewNotaEditor = actualizarPreviewNotaEditor;
window.guardarNotaEditada = guardarNotaEditada;
window.eliminarNotaEditor = eliminarNotaEditor;
window.actualizarListasEditorNotas = actualizarListasEditorNotas;
window.obtenerNombresCapitulos = obtenerNombresCapitulos;
window.mostrarModalCapitulos = mostrarModalCapitulos;
window.cargarCapitulosEnModalSeleccion = cargarCapitulosEnModalSeleccion;
window.toggleCapituloSeleccionado = toggleCapituloSeleccionado;
window.mostrarModalNuevaNota = mostrarModalNuevaNota;
window.crearNuevaNota = crearNuevaNota;
window.obtenerEtiquetasSeleccionadas = obtenerEtiquetasSeleccionadas;
window.actualizarContadorCapitulos = actualizarContadorCapitulos;
window.mostrarModalEtiquetasNotas = mostrarModalEtiquetasNotas;
window.cerrarModalEtiquetasNotas = cerrarModalEtiquetasNotas;
window.guardarEtiquetasNotaEditada = guardarEtiquetasNotaEditada;
window.vincularNotaACapitulo = vincularNotaACapitulo;
window.toggleVincularNota = toggleVincularNota;
window.eliminarNotaDesdeMenu = eliminarNotaDesdeMenu;

function irAComentarioEnPanel(marcadorId) {
    // Cambiar a la pestaña de comentarios si no está activa
    const comentariosTab = document.querySelector('.right-sidebar-tab[data-tab="comentarios"]');
    if (comentariosTab) {
        comentariosTab.click();
    }
    
    // Buscar el comentario en el panel por marcadorId
    const comentarioItem = document.querySelector(`.comment-item[data-marcador-id="${marcadorId}"]`);
    if (comentarioItem) {
        // Scroll al comentario
        comentarioItem.scrollIntoView({ behavior: 'smooth', block: 'center' });
        
        // Resaltar temporalmente
        const estiloOriginal = comentarioItem.style.backgroundColor;
        comentarioItem.style.backgroundColor = '#fff3cd';
        comentarioItem.style.borderColor = '#ffc107';
        
        setTimeout(() => {
            comentarioItem.style.backgroundColor = estiloOriginal;
            comentarioItem.style.borderColor = '';
        }, 2000);
    } else {
        mostrarNotificacion('Comentario no encontrado en el panel', 'warning');
    }
}

function mostrarIconoComentario(editor, texto) {
    const icon = document.getElementById('comment-icon');
    if (!icon) return;

    // Tiptap no usa iframe, obtenemos la selección directamente del DOM
    const selection = window.getSelection();
    if (!selection.rangeCount) return;

    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();

    // Calcular posición: extremo izquierdo del icono en centro de la selección
    const iconLeft = rect.left + (rect.width / 2);
    const iconTop = rect.top - 35; // 35px arriba de la selección

    // Asegurarnos de que el icono esté en el body
    document.body.appendChild(icon);

    icon.style.display = 'block';
    icon.style.position = 'fixed';
    icon.style.left = iconLeft + 'px';
    icon.style.top = iconTop + 'px';
    icon.style.zIndex = '1000';
    
    icon.onclick = function(e) {
        console.log('Click en icono de comentario');
        e.preventDefault();
        e.stopPropagation();

        estadoComentario.textoSeleccionado = texto;
        const contenido = editor.getText();
        estadoComentario.posicionInicio = contenido.indexOf(texto);
        estadoComentario.posicionFin = estadoComentario.posicionInicio + texto.length;

        console.log('Buscando modal-nuevo-comentario');
        const modalOverlay = document.getElementById('modal-nuevo-comentario');
        console.log('Modal encontrado:', modalOverlay);

        if (modalOverlay) {
            modalOverlay.classList.add('active');
            document.getElementById('comentario-texto').value = '';
            document.getElementById('comentario-texto').focus();
        } else {
            console.error('Modal overlay no encontrado');
        }

        ocultarIconoComentario();
    };
}

function ocultarIconoComentario() {
    const icon = document.getElementById('comment-icon');
    if (icon) {
        icon.style.display = 'none';
    }
}

function cerrarModalComentario() {
    const modalOverlay = document.getElementById('modal-nuevo-comentario');
    if (modalOverlay) {
        modalOverlay.classList.remove('active');
    }
    document.getElementById('comentario-texto').value = '';
    estadoComentario = {
        textoSeleccionado: '',
        posicionInicio: null,
        posicionFin: null
    };
}

async function guardarComentario() {
    const comentario = document.getElementById('comentario-texto').value.trim();
    if (!comentario) {
        mostrarNotificacion('Escribe un comentario', 'warning');
        return;
    }

    const tiptapWrapper = window.tiptapEditor;
    if (!tiptapWrapper) {
        mostrarNotificacion('Editor no disponible', 'error');
        return;
    }
    
    const editor = tiptapWrapper.getEditor();
    if (!editor) {
        mostrarNotificacion('Editor no disponible', 'error');
        return;
    }

    try {
        // Generar un ID único para el marcador del comentario
        const marcadorId = 'comentario-marcador-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
        
        // Guardar el estado de editabilidad
        const eraEditable = editor.isEditable;
        
        // Si no es editable (modo visualización), hacerlo temporalmente editable
        if (!eraEditable) {
            editor.setEditable(true);
        }
        
        // Envolver el texto seleccionado con el mark de comentario
        editor.chain().focus().setMark('commentMark', { commentId: marcadorId }).run();
        
        // Restaurar el estado de editabilidad
        if (!eraEditable) {
            editor.setEditable(false);
        }
        
        // Obtener el contenido HTML del editor
        const contenidoHTML = editor.getHTML();
        
        const res = await fetch('/api/comentarios/crear', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                textoOriginal: estadoComentario.textoSeleccionado,
                comentario: comentario,
                posicionInicio: 0,
                posicionFin: 0,
                vinculoCapitulo: estado.capituloActual,
                autor: estado.usuario ? estado.usuario.nombre : 'Usuario',
                usuario_id: estado.usuario ? estado.usuario.id : null,
                marcadorId: marcadorId
            })
        });

        const data = await res.json();
        
        if (data.status === 'success') {
            cerrarModalComentario();
            cargarComentarios();
            mostrarNotificacion('Comentario guardado', 'success');
        } else {
            mostrarNotificacion(`Error: ${data.message}`, 'error');
            // Si falla, remover el mark
            if (!eraEditable) {
                editor.setEditable(true);
            }
            editor.chain().focus().unsetMark('commentMark').run();
            if (!eraEditable) {
                editor.setEditable(false);
            }
        }
    } catch (error) {
        console.error('Error al guardar comentario:', error);
        mostrarNotificacion('Error al guardar comentario', 'error');
    }
}

async function cargarComentarios() {
    if (!estado.capituloActual) return;

    try {
        const res = await fetch(`/api/comentarios/listar/${encodeURIComponent(estado.capituloActual)}`);
        const data = await res.json();

        if (data.status === 'success') {
            renderizarComentarios(data.comentarios);
            
            // Solo aplicar estilos para comentarios resueltos, no re-aplicar marcadores
            const tiptapWrapper = window.tiptapEditor;
            if (tiptapWrapper && data.comentarios && data.comentarios.length > 0) {
                const editor = tiptapWrapper.getEditor();
                if (editor) {
                    data.comentarios.forEach(com => {
                        if (com.estado === 'resuelto' && com.marcadorId) {
                            // Aplicar estilo verde si está resuelto
                            setTimeout(() => {
                                const elemento = editor.view.dom.querySelector(`[data-comment-id="${com.marcadorId}"]`);
                                if (elemento) {
                                    elemento.style.backgroundColor = '#d4edda';
                                    elemento.style.borderBottomColor = '#28a745';
                                }
                            }, 100);
                        }
                    });
                }
            }
        }
    } catch (error) {
        console.error('Error al cargar comentarios:', error);
    }
}

function renderizarComentarios(comentarios) {
    const contenedor = document.getElementById('comments-lista');
    if (!contenedor) return;

    contenedor.innerHTML = '';

    if (comentarios.length === 0) {
        contenedor.innerHTML = '<div class="empty-state"><p>Sin comentarios</p></div>';
        return;
    }

    // Ordenar comentarios por posición del texto en el documento
    const tiptapWrapper = window.tiptapEditor;
    let contenidoTexto = '';
    
    if (tiptapWrapper) {
        const editor = tiptapWrapper.getEditor();
        if (editor) {
            contenidoTexto = editor.getText();
        }
    }

    // Calcular posición de cada comentario en el texto
    const comentariosConPosicion = comentarios.map(com => {
        let posicion = -1;
        if (com.textoOriginal && contenidoTexto) {
            posicion = contenidoTexto.indexOf(com.textoOriginal);
        }
        return { ...com, posicion };
    });

    // Ordenar por posición (los que no tienen texto van al final)
    comentariosConPosicion.sort((a, b) => {
        if (a.posicion === -1 && b.posicion === -1) return 0;
        if (a.posicion === -1) return 1;
        if (b.posicion === -1) return -1;
        return a.posicion - b.posicion;
    });

    comentariosConPosicion.forEach(com => {
        const item = document.createElement('div');
        item.className = 'comment-item';
        item.dataset.comentarioId = com.id;
        item.dataset.marcadorId = com.marcadorId;
        item.dataset.textoOriginal = com.textoOriginal;
        item.style.cursor = 'pointer';

        // Formato para comentarios normales
        item.innerHTML = `
            <div class="comment-header">
                <span class="comment-author">${com.usuario_nombre || com.autor || 'Usuario'}</span>
                <span class="comment-date">${new Date(com.fechaCreacion).toLocaleDateString()}</span>
            </div>
            <div class="comment-content">${com.comentario}</div>
            <div class="comment-actions">
                <button class="btn-icon" onclick="event.stopPropagation(); editarComentario(${com.id})" title="Editar">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 16px; height: 16px;">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                    </svg>
                </button>
                <button class="btn-icon success ${com.estado === 'resuelto' ? 'active' : ''}" onclick="event.stopPropagation(); toggleResolverComentario(${com.id}, '${com.estado || 'pendiente'}')" title="${com.estado === 'resuelto' ? 'Marcar como pendiente' : 'Marcar como resuelto'}">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 16px; height: 16px;">
                        <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                </button>
                <button class="btn-icon danger" onclick="event.stopPropagation(); eliminarComentario(${com.id})" title="Eliminar">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 16px; height: 16px;">
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                </button>
            </div>
        `;

        // Al hacer clic en el comentario, ir al texto en el editor usando el marcador
        item.addEventListener('click', function() {
            // No navegar si el comentario está en modo edición
            if (item.dataset.editando === 'true') {
                return;
            }
            
            if (com.marcadorId) {
                irAlTextoComentario(com.marcadorId, com.textoOriginal);
            } else {
                mostrarNotificacion('Este comentario no tiene un marcador válido. Puede ser un comentario antiguo.', 'warning');
            }
        });

        contenedor.appendChild(item);
    });
}

function irAlTextoComentario(marcadorId, textoOriginal) {
    const tiptapWrapper = window.tiptapEditor;
    if (!tiptapWrapper) return;

    const editor = tiptapWrapper.getEditor();
    if (!editor) return;

    // Buscar el elemento con el marcador
    const elemento = editor.view.dom.querySelector(`[data-comment-id="${marcadorId}"]`);
    if (elemento) {
        // Crear un rango para el elemento
        const range = document.createRange();
        range.selectNodeContents(elemento);
        
        // Seleccionar el texto
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        
        // Hacer scroll al elemento
        elemento.scrollIntoView({ behavior: 'smooth', block: 'center' });
        
        // Resaltar temporalmente
        const estiloOriginal = elemento.style.backgroundColor;
        elemento.style.backgroundColor = '#fff3cd';
        elemento.style.borderBottomColor = '#ffc107';
        elemento.style.borderBottomWidth = '4px';
        
        setTimeout(() => {
            elemento.style.backgroundColor = estiloOriginal;
            elemento.style.borderBottomColor = '';
            elemento.style.borderBottomWidth = '';
        }, 2000);
    } else {
        // Fallback: buscar el texto en el documento
        const contenido = editor.getText();
        const posicion = contenido.indexOf(textoOriginal);
        
        if (posicion !== -1) {
            const resolvedPos = editor.state.doc.resolve(posicion);
            const selection = editor.state.tr.setSelection(
                editor.state.selection.constructor.near(resolvedPos)
            );
            
            const tr = selection.scrollIntoView();
            editor.view.dispatch(tr);
        } else {
            mostrarNotificacion('Texto del comentario no encontrado en el documento', 'warning');
        }
    }
}

function editarComentario(id) {
    // Obtener el comentario actual
    const comentarioItem = document.querySelector(`.comment-item[data-comentario-id="${id}"]`);
    if (!comentarioItem) return;

    // Evitar edición múltiple
    if (estadoComentario.editando) {
        mostrarNotificacion('Ya hay un comentario en edición', 'warning');
        return;
    }

    estadoComentario.editando = true;
    comentarioItem.dataset.editando = 'true';

    const contentDiv = comentarioItem.querySelector('.comment-content');
    const actionsDiv = comentarioItem.querySelector('.comment-actions');
    
    if (!contentDiv || !actionsDiv) return;

    const originalContent = contentDiv.textContent;

    // Crear formulario de edición
    contentDiv.innerHTML = `
        <textarea class="form-textarea" style="width: 100%; min-height: 80px; resize: vertical;">${originalContent}</textarea>
        <div style="margin-top: 8px; display: flex; gap: 8px;">
            <button class="btn btn-sm btn-primary" onclick="guardarEdicionComentario(${id}, this)">Guardar</button>
            <button class="btn btn-sm btn-secondary" onclick="cancelarEdicionComentario(${id}, this)">Cancelar</button>
        </div>
    `;

    // Ocultar acciones originales
    actionsDiv.style.display = 'none';

    // Enfocar el textarea
    const textarea = contentDiv.querySelector('textarea');
    if (textarea) {
        textarea.focus();
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    }
}

async function guardarEdicionComentario(id, button) {
    const comentarioItem = document.querySelector(`.comment-item[data-comentario-id="${id}"]`);
    if (!comentarioItem) return;

    const textarea = comentarioItem.querySelector('textarea');
    if (!textarea) return;

    const nuevoContenido = textarea.value.trim();
    if (!nuevoContenido) {
        mostrarNotificacion('El comentario no puede estar vacío', 'warning');
        return;
    }

    try {
        const res = await fetch('/api/comentarios/actualizar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id: id,
                comentario: nuevoContenido
            })
        });

        const data = await res.json();
        if (data.status === 'success') {
            mostrarNotificacion('Comentario actualizado', 'success');
            cargarComentarios();
        } else {
            mostrarNotificacion(data.message || 'Error al actualizar comentario', 'error');
            const contentDiv = comentarioItem.querySelector('.comment-content');
            contentDiv.innerHTML = originalContent;
        }
    } catch (error) {
        console.error('Error al actualizar comentario:', error);
        mostrarNotificacion('Error al actualizar comentario', 'error');
        const contentDiv = comentarioItem.querySelector('.comment-content');
        contentDiv.innerHTML = originalContent;
    }
    
    estadoComentario.editando = false;
}

function cancelarEdicionComentario(id, button) {
    const comentarioItem = document.querySelector(`.comment-item[data-comentario-id="${id}"]`);
    if (!comentarioItem) return;

    comentarioItem.dataset.editando = 'false';
    estadoComentario.editando = false;
    
    // Recargar comentarios para restaurar el estado original
    cargarComentarios();
}

async function toggleResolverComentario(id, estadoActual) {
    const nuevoEstado = estadoActual === 'resuelto' ? 'pendiente' : 'resuelto';
    
    try {
        const res = await fetch('/api/comentarios/actualizar-estado', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id: id,
                estado: nuevoEstado
            })
        });

        const data = await res.json();
        if (data.status === 'success') {
            cargarComentarios();
            mostrarNotificacion(nuevoEstado === 'resuelto' ? 'Comentario resuelto' : 'Comentario marcado como pendiente', 'success');
        } else {
            mostrarNotificacion(data.message || 'Error al actualizar comentario', 'error');
        }
    } catch (error) {
        console.error('Error al actualizar estado del comentario:', error);
        mostrarNotificacion('Error al actualizar estado del comentario', 'error');
    }
}

async function eliminarComentario(id) {
    if (!confirm('¿Estás seguro de que quieres eliminar este comentario?')) {
        return;
    }

    try {
        const res = await fetch('/api/comentarios/eliminar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: id })
        });
        
        const data = await res.json();
        if (data.status === 'success') {
            cargarComentarios();
            mostrarNotificacion('Comentario eliminado', 'success');
        } else {
            mostrarNotificacion(`Error: ${data.message}`, 'error');
        }
    } catch (error) {
        console.error('Error al eliminar comentario:', error);
        mostrarNotificacion('Error al eliminar comentario', 'error');
    }
}

// ==================== SISTEMA DE BÚSQUEDA ====================
let panelSearchResults = [];
let panelSearchIndex = -1;
let searchHighlightMark = null;

function inicializarBusquedaPanel() {
    const searchInput = document.getElementById('panel-search-input');
    const caseCheckbox = document.getElementById('panel-search-case');
    const wholeCheckbox = document.getElementById('panel-search-whole');
    const regexCheckbox = document.getElementById('panel-search-regex');
    const prevBtn = document.getElementById('panel-search-prev');
    const nextBtn = document.getElementById('panel-search-next');

    // Event listeners
    searchInput?.addEventListener('input', (e) => {
        // Buscar automáticamente mientras se escribe
        // PERO mantener el foco en el campo de búsqueda
        const searchValue = e.target.value.trim();
        
        if (searchValue.length > 0) {
            // Usar setTimeout para evitar pérdida de foco
            setTimeout(() => {
                // Verificar que el campo todavía tenga foco antes de buscar
                if (document.activeElement === e.target) {
                    realizarBusquedaPanel();
                }
            }, 100); // Pequeño retraso para mantener foco
        } else {
            limpiarBusquedaPanel();
        }
    });
    
    caseCheckbox?.addEventListener('change', realizarBusquedaPanel);
    wholeCheckbox?.addEventListener('change', realizarBusquedaPanel);
    regexCheckbox?.addEventListener('change', realizarBusquedaPanel);
    prevBtn?.addEventListener('click', buscarAnteriorPanel);
    nextBtn?.addEventListener('click', buscarSiguientePanel);
    
    // Atajos de teclado
    searchInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            buscarSiguientePanel();
        } else if (e.key === 'F3') {
            e.preventDefault();
            if (e.shiftKey) {
                buscarAnteriorPanel();
            } else {
                buscarSiguientePanel();
            }
        }
    });
}

function realizarBusquedaPanel() {
    const searchText = document.getElementById('panel-search-input')?.value || '';
    const tiptapWrapper = window.tiptapEditor;
    
    if (!searchText || !tiptapWrapper) {
        limpiarBusquedaPanel();
        return;
    }

    const editor = tiptapWrapper.getEditor();
    if (!editor) {
        limpiarBusquedaPanel();
        return;
    }

    const caseSensitive = document.getElementById('panel-search-case')?.checked || false;
    const wholeWord = document.getElementById('panel-search-whole')?.checked || false;
    const useRegex = document.getElementById('panel-search-regex')?.checked || false;

    let searchPattern;
    try {
        if (useRegex) {
            searchPattern = new RegExp(searchText, caseSensitive ? 'g' : 'gi');
        } else {
            let escapedText = searchText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            if (wholeWord) {
                escapedText = `\\b${escapedText}\\b`;
            }
            searchPattern = new RegExp(escapedText, caseSensitive ? 'g' : 'gi');
        }
    } catch (error) {
        actualizarResultadosPanel(0, 'Expresión regular inválida');
        return;
    }

    // Buscar en el documento usando el método más robusto de Tiptap
    panelSearchResults = [];
    const doc = editor.state.doc;
    
    // Obtener el texto completo del documento UNA SOLA VEZ
    const fullText = doc.textContent;
    
    // Buscar todas las coincidencias en el texto completo
    let match;
    while ((match = searchPattern.exec(fullText)) !== null) {
        const from = match.index;
        const to = searchPattern.lastIndex;
        
        // Verificar que la posición sea válida
        if (from >= 0 && to <= fullText.length && from < to) {
            panelSearchResults.push({
                from: from,
                to: to,
                text: match[0],
                context: obtenerContexto(fullText, from, match[0].length)
            });
        }
    }

    panelSearchIndex = -1;
    actualizarResultadosPanel(panelSearchResults.length);
    renderizarResultadosPanel();

    // NO seleccionar automáticamente el primer resultado
    // Solo mostrar resultados, mantener foco en buscador
    console.log('[SEARCH DEBUG] Resultados encontrados:', panelSearchResults.length, 'sin auto-selección');
}

function obtenerContexto(fullText, from, length, contextLength = 50) {
    const start = Math.max(0, from - contextLength);
    const end = Math.min(fullText.length, from + length + contextLength);
    
    const before = fullText.substring(start, from);
    const match = fullText.substring(from, from + length);
    const after = fullText.substring(from + length, end);
    
    return {
        before: before,
        match: match,
        after: after,
        full: before + match + after
    };
}

function renderizarResultadosPanel() {
    const resultsList = document.getElementById('panel-search-results');
    if (!resultsList) return;

    if (panelSearchResults.length === 0) {
        resultsList.innerHTML = '<div class="empty-state"><p>No se encontraron resultados</p></div>';
        return;
    }

    const resultsHTML = panelSearchResults.map((result, index) => {
        const isActive = index === panelSearchIndex;
        const highlightedContext = resaltarTextoBusqueda(result.context, result.text);
        
        return `
            <div class="search-result-item ${isActive ? 'active' : ''}" 
                 data-index="${index}" 
                 onclick="irAResultadoPanel(${index})">
                <div class="search-result-text">
                    <div class="search-result-context">${highlightedContext}</div>
                    <div class="search-result-position">Posición: ${result.from}</div>
                </div>
            </div>
        `;
    }).join('');

    resultsList.innerHTML = resultsHTML;
}

function resaltarTextoBusqueda(context, searchText) {
    if (!context || !searchText) return '';
    
    const escapedText = searchText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(${escapedText})`, 'gi');
    
    return context.full.replace(regex, '<mark>$1</mark>');
}

function actualizarResultadosPanel(count, error = null) {
    const countElement = document.getElementById('panel-search-count');
    const prevBtn = document.getElementById('panel-search-prev');
    const nextBtn = document.getElementById('panel-search-next');

    if (countElement) {
        countElement.textContent = error || `${count} resultado${count !== 1 ? 's' : ''}`;
    }

    if (prevBtn && nextBtn) {
        prevBtn.disabled = count === 0;
        nextBtn.disabled = count === 0;
    }
}

function buscarSiguientePanel() {
    if (panelSearchResults.length === 0) return;

    panelSearchIndex = (panelSearchIndex + 1) % panelSearchResults.length;
    irAResultadoPanel(panelSearchIndex);
}

function buscarAnteriorPanel() {
    if (panelSearchResults.length === 0) return;

    panelSearchIndex = panelSearchIndex <= 0 ? panelSearchResults.length - 1 : panelSearchIndex - 1;
    irAResultadoPanel(panelSearchIndex);
}

function navegarResultadoPanel(direction) {
    if (panelSearchResults.length === 0) return;

    const newIndex = panelSearchIndex + direction;
    if (newIndex >= 0 && newIndex < panelSearchResults.length) {
        irAResultadoPanel(newIndex);
    }
}

function irAResultadoPanel(index) {
    if (index < 0 || index >= panelSearchResults.length) return;

    panelSearchIndex = index;
    const result = panelSearchResults[index];
    const tiptapWrapper = window.tiptapEditor;

    console.log('Navegando a resultado:', result); // Debug

    if (!tiptapWrapper) return;

    const editor = tiptapWrapper.getEditor();
    if (!editor) return;

    try {
        // Aplicar corrección de offset para selección precisa
        aplicarSeleccionConCorreccionOffset(editor, result);

        // Mantener el foco en el editor
        editor.view.focus();

        // Actualizar UI
        renderizarResultadosPanel();

        console.log('Navegación exitosa a resultado:', index);
    } catch (error) {
        console.error('Error al navegar a resultado:', error);
    }
}

function aplicarSeleccionConCorreccionOffset(editor, result) {
    const searchText = result.text;
    const editorElement = editor.view.dom;
    
    // Usar TreeWalker para encontrar el nodo correcto con corrección de offset
    const walker = document.createTreeWalker(
        editorElement,
        NodeFilter.SHOW_TEXT,
        null,
        false
    );
    
    let currentPos = 0;
    let foundNode = null;
    let foundOffset = 0;
    
    while (walker.nextNode()) {
        const node = walker.currentNode;
        const nodeText = node.textContent;
        const nodeLength = nodeText.length;
        
        if (currentPos + nodeLength >= result.from) {
            foundNode = node;
            foundOffset = result.from - currentPos;
            console.log('Nodo candidato:', nodeText.substring(0, 50));
            console.log('Posición actual:', currentPos, 'Longitud nodo:', nodeLength);
            console.log('Offset calculado:', foundOffset);
            break;
        }
        currentPos += nodeLength;
    }
    
    if (foundNode) {
        console.log('Nodo encontrado:', foundNode);
        console.log('Offset:', foundOffset);
        console.log('Texto del nodo:', foundNode.textContent);
        console.log('Texto en offset:', foundNode.textContent.substring(foundOffset, foundOffset + searchText.length));
        
        // Verificar que el texto en el offset coincida
        const textAtOffset = foundNode.textContent.substring(foundOffset, foundOffset + searchText.length);
        if (textAtOffset !== searchText) {
            console.warn('El texto no coincide exactamente:', textAtOffset, 'vs', searchText);
            
            // Buscar coincidencia exacta en el nodo (búsqueda más robusta)
            let exactIndex = foundNode.textContent.indexOf(searchText, foundOffset);
            if (exactIndex === -1) {
                // Si no encuentra desde el offset, buscar desde el principio del nodo
                exactIndex = foundNode.textContent.indexOf(searchText);
            }
            
            if (exactIndex !== -1) {
                foundOffset = exactIndex;
                console.log('Offset corregido:', foundOffset);
                console.log('Texto corregido:', foundNode.textContent.substring(foundOffset, foundOffset + searchText.length));
            } else {
                console.warn('No se encontró coincidencia exacta en este nodo');
                // Buscar en nodos siguientes
                let found = false;
                while (walker.nextNode() && !found) {
                    const nextNode = walker.currentNode;
                    const nextIndex = nextNode.textContent.indexOf(searchText);
                    if (nextIndex !== -1) {
                        foundNode = nextNode;
                        foundOffset = nextIndex;
                        found = true;
                        console.log('Encontrado en nodo siguiente:', foundOffset);
                    }
                }
            }
        }
        
        // Crear rango y seleccionar usando la API de Tiptap
        try {
            // Convertir la posición del nodo a posición del documento
            const nodePos = encontrarPosicionDocumento(editor, foundNode);
            if (nodePos !== -1) {
                const from = nodePos + foundOffset;
                const to = from + searchText.length;
                
                console.log('Posiciones finales:', { from, to });
                
                // Seleccionar usando la API de Tiptap
                const selection = editor.state.tr.setSelection(
                    editor.state.selection.constructor.create(
                        editor.state.doc,
                        from,
                        to
                    )
                );
                
                // Aplicar selección y scroll
                const tr = selection.scrollIntoView();
                editor.view.dispatch(tr);
                
                console.log('Selección aplicada con éxito');
            } else {
                console.warn('No se pudo encontrar la posición del documento para el nodo');
                // Fallback: usar el método original
                const resolvedPos = editor.state.doc.resolve(result.from);
                const fallbackSelection = editor.state.tr.setSelection(
                    editor.state.selection.constructor.near(resolvedPos)
                );
                editor.view.dispatch(fallbackSelection.scrollIntoView());
            }
        } catch (error) {
            console.error('Error al seleccionar con corrección de offset:', error);
            // Fallback: usar el método original
            const resolvedPos = editor.state.doc.resolve(result.from);
            const fallbackSelection = editor.state.tr.setSelection(
                editor.state.selection.constructor.near(resolvedPos)
            );
            editor.view.dispatch(fallbackSelection.scrollIntoView());
        }
    } else {
        console.warn('No se encontró nodo para la posición:', result.from);
        // Fallback: usar el método original
        const resolvedPos = editor.state.doc.resolve(result.from);
        const fallbackSelection = editor.state.tr.setSelection(
            editor.state.selection.constructor.near(resolvedPos)
        );
        editor.view.dispatch(fallbackSelection.scrollIntoView());
    }
}

function encontrarPosicionDocumento(editor, targetNode) {
    // Encontrar la posición del documento para un nodo DOM específico
    let pos = 0;
    let found = false;
    
    editor.state.doc.descendants((node, nodePos) => {
        if (!found && node.isText) {
            // Verificar si este nodo de texto corresponde al nodo DOM
            const domNode = editor.view.nodeDOM(nodePos);
            if (domNode === targetNode) {
                pos = nodePos;
                found = true;
                return false; // Detener la búsqueda
            }
        }
    });
    
    return found ? pos : -1;
}

function resaltarResultadoBusqueda(editor, result) {
    // Esta función ya no se usa, usamos selección directa en irAResultadoPanel
    console.log('Resaltado mediante selección directa');
}

function limpiarResaltadoBusqueda(editor) {
    // Esta función ya no se usa, no hay resaltado persistente que limpiar
    console.log('Limpieza de resaltado (no necesario con selección directa)');
}

function limpiarBusquedaPanel() {
    panelSearchResults = [];
    panelSearchIndex = -1;
    actualizarResultadosPanel(0);
    renderizarResultadosPanel();
    
    // Limpiar resaltado del editor
    const tiptapWrapper = window.tiptapEditor;
    if (tiptapWrapper) {
        const editor = tiptapWrapper.getEditor();
        if (editor) {
            limpiarResaltadoBusqueda(editor);
        }
    }
}

// ==================== SISTEMA DE TEMAS ====================
const temasPredefinidos = {
    claro: {
        bg: '#ffffff',
        text: '#2c2c2c',
        accent: '#4a90a4',
        border: '#d8d8d0',
        sidebar: '#f5f5f0',
        // Colores del editor
        editorBg: '#e8e8e0',
        page: '#ffffff',
        editorText: '#2c2c2c',
        toolbar: '#f5f5f0',
        toolbarText: '#333333'
    },
    oscuro: {
        bg: '#1a1a1a',
        text: '#e0e0e0',
        accent: '#64b5f6',
        border: '#404040',
        sidebar: '#2d2d2d',
        // Colores del editor
        editorBg: '#2a2a2a',
        page: '#1a1a1a',
        editorText: '#e0e0e0',
        toolbar: '#2d2d2d',
        toolbarText: '#cccccc'
    }
};

function aplicarTema(tema) {
    const root = document.documentElement;
    root.setAttribute('data-theme', tema);
    
    // Guardar tema en localStorage
    localStorage.setItem('ll-writer-tema', tema);
    
    // Limpiar estilos inline
    root.style.removeProperty('--bg-primary');
    root.style.removeProperty('--bg-secondary');
    root.style.removeProperty('--text-primary');
    root.style.removeProperty('--text-secondary');
    root.style.removeProperty('--accent-color');
    root.style.removeProperty('--border-color');
    root.style.removeProperty('--sidebar-bg');
    
    // Aplicar colores del tema si es predefinido
    if (temasPredefinidos[tema]) {
        aplicarTemaPersonalizado(temasPredefinidos[tema]);
    }
    
    mostrarNotificacion(`Tema "${tema}" aplicado`, 'success');
}

function aplicarTemaPersonalizado(colores) {
    const root = document.documentElement;
    root.setAttribute('data-theme', 'personalizado');

    if (colores.bg) {
        root.style.setProperty('--bg-primary', colores.bg);
        // Calcular colores derivados del fondo
        root.style.setProperty('--bg-secondary', ajustarBrillo(colores.bg, -5));
        root.style.setProperty('--bg-tertiary', ajustarBrillo(colores.bg, -10));
        root.style.setProperty('--hover-bg', ajustarBrillo(colores.bg, -8));
    }

    if (colores.text) {
        root.style.setProperty('--text-primary', colores.text);
        // Calcular colores derivados del texto
        root.style.setProperty('--text-secondary', ajustarBrillo(colores.text, 30));
        root.style.setProperty('--text-muted', ajustarBrillo(colores.text, 60));
    }

    if (colores.accent) {
        root.style.setProperty('--accent-color', colores.accent);
        // Calcular colores derivados del acento
        root.style.setProperty('--accent-hover', ajustarBrillo(colores.accent, 10));
    }

    if (colores.border) {
        root.style.setProperty('--border-color', colores.border);
    }

    if (colores.sidebar) {
        root.style.setProperty('--sidebar-bg', colores.sidebar);
        // Calcular colores derivados del panel lateral
        root.style.setProperty('--sidebar-border', ajustarBrillo(colores.sidebar, -10));
    }

    // Nuevos colores del editor
    if (colores.editorBg) {
        root.style.setProperty('--editor-bg', colores.editorBg);
        // Sincronizar page-bg con editor-bg para que ambos fondos sean iguales
        root.style.setProperty('--page-bg', colores.editorBg);
        // Sincronizar scrollbar-track con editor-bg para que el scrollbar coincida con la página
        root.style.setProperty('--scrollbar-track', colores.editorBg);
    }

    if (colores.page) {
        root.style.setProperty('--page-bg', colores.page);
        // Sincronizar editor-bg con page-bg para que ambos fondos sean iguales
        root.style.setProperty('--editor-bg', colores.page);
        // Sincronizar scrollbar-track con page-bg para que el scrollbar coincida con la página
        root.style.setProperty('--scrollbar-track', colores.page);
    }

    if (colores.editorText) {
        root.style.setProperty('--editor-text', colores.editorText);
    }

    if (colores.toolbar) {
        root.style.setProperty('--toolbar-bg', colores.toolbar);
        root.style.setProperty('--toolbar-border', ajustarBrillo(colores.toolbar, -10));
    }

    if (colores.toolbarText) {
        root.style.setProperty('--toolbar-text', colores.toolbarText);
    }
}

// Función auxiliar para ajustar el brillo de un color hexadecimal
function ajustarBrillo(color, percent) {
    // Convertir hex a RGB
    const num = parseInt(color.replace('#', ''), 16);
    const r = (num >> 16) + Math.round((255 - (num >> 16)) * percent / 100);
    const g = ((num >> 8) & 0x00FF) + Math.round((255 - ((num >> 8) & 0x00FF)) * percent / 100);
    const b = (num & 0x0000FF) + Math.round((255 - (num & 0x0000FF)) * percent / 100);

    // Asegurar que los valores estén en el rango 0-255
    const newR = Math.min(255, Math.max(0, r));
    const newG = Math.min(255, Math.max(0, g));
    const newB = Math.min(255, Math.max(0, b));

    // Convertir de vuelta a hex
    return '#' + ((newR << 16) | (newG << 8) | newB).toString(16).padStart(6, '0');
}

function renderizarPresets(presets = {}) {
    const contenedor = document.getElementById('presets-container');
    if (!contenedor) return;
    
    contenedor.innerHTML = '';
    
    // Combinar temas predefinidos con personalizados
    const todosLosTemas = { ...temasPredefinidos, ...presets };
    
    Object.entries(todosLosTemas).forEach(([nombre, colores]) => {
        const esPredefinido = temasPredefinidos.hasOwnProperty(nombre);
        const temaActual = localStorage.getItem('ll-writer-tema') || 'claro';
        
        const preset = document.createElement('div');
        preset.className = `theme-option ${temaActual === nombre ? 'active' : ''}`;
        preset.dataset.theme = nombre;
        
        preset.innerHTML = `
            <div class="settings-item-preview" style="background: ${colores.bg}; color: ${colores.text}; border: 1px solid ${colores.border};">
                <div style="padding: 8px; font-size: 10px;">Aa</div>
            </div>
            <div class="settings-item-name">${nombre.charAt(0).toUpperCase() + nombre.slice(1)}</div>
            ${!esPredefinido ? `
                <div class="theme-actions">
                    <button class="theme-delete-btn" data-theme="${nombre}" title="Eliminar tema">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 14px; height: 14px;">
                            <polyline points="3,6 5,6 21,6"></polyline>
                            <path d="m19,6v14a2,2 0 0,1 -2,2H7a2,2 0 0,1 -2,-2V6m3,0V4a2,2 0 0,1 2,-2h4a2,2 0 0,1 2,2v2"></path>
                        </svg>
                    </button>
                </div>
            ` : ''}
        `;
        
        // Event listener para aplicar tema
        preset.addEventListener('click', (e) => {
            if (!e.target.closest('.theme-delete-btn')) {
                aplicarTema(nombre);
                // Actualizar estado activo
                document.querySelectorAll('.theme-option').forEach(opt => opt.classList.remove('active'));
                preset.classList.add('active');
            }
        });
        
        // Event listener para eliminar tema personalizado
        const deleteBtn = preset.querySelector('.theme-delete-btn');
        if (deleteBtn) {
            deleteBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                eliminarTemaPersonalizado(nombre);
            });
        }
        
        contenedor.appendChild(preset);
    });
}

function eliminarTemaPersonalizado(nombre) {
    console.log(`🗑️ Intentando eliminar tema: "${nombre}"`);
    console.log(`🔍 Tipo de nombre: ${typeof nombre}, Longitud: ${nombre.length}`);
    console.log(`🔍 Nombre trim: "${nombre.trim()}"`);
    
    if (confirm(`¿Eliminar tema "${nombre}"?`)) {
        // Eliminar de la configuración
        fetch('/api/configuracion/tema/eliminar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nombre: nombre })
        })
        .then(res => res.json())
        .then(data => {
            console.log('🗑️ Respuesta eliminación tema:', data);
            if (data && data.status === 'success') {
                mostrarNotificacion(`Tema "${nombre}" eliminado`, 'success');
                // Recargar configuración y presets actualizados
                cargarConfiguracionModal().then(config => {
                    console.log('🔄 Configuración recargada:', config);
                    renderizarPresets(config.presets || {});
                });
            } else {
                const errorMsg = data?.message || 'Error al eliminar tema';
                console.error('❌ Error eliminación tema:', errorMsg);
                mostrarNotificacion(errorMsg, 'error');
            }
        })
        .catch(error => {
            console.error('Error al eliminar tema:', error);
            mostrarNotificacion('Error al eliminar tema', 'error');
        });
    }
}

function guardarTemaPersonalizado() {
    const nombre = prompt('Nombre del nuevo tema:') || 'Mi Tema';
    const colores = {
        bg: document.getElementById('color-bg').value,
        text: document.getElementById('color-text').value,
        accent: document.getElementById('color-accent').value,
        border: document.getElementById('color-border').value,
        sidebar: document.getElementById('color-sidebar').value
    };
    
    fetch('/api/configuracion/tema/guardar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre, colores })
    })
    .then(res => res.json())
    .then(data => {
        if (data.status === 'success') {
            mostrarNotificacion(`Tema "${nombre}" guardado`, 'success');
            // Recargar configuración y presets actualizados
            cargarConfiguracionModal().then(config => {
                renderizarPresets(config.presets || {});
            });
        } else {
            mostrarNotificacion('Error al guardar tema', 'error');
        }
    })
    .catch(error => {
        console.error('Error al guardar tema:', error);
        mostrarNotificacion('Error al guardar tema', 'error');
    });
}

// ==================== MODAL DE CONFIGURACIÓN ====================
function mostrarModalConfiguracion() {
    console.log('⚙️ mostrarModalConfiguracion llamado');
    console.log('🔍 Debug: Iniciando función mostrarModalConfiguracion');
    
    // Verificar que el modal existe
    const modal = document.getElementById('modal-configuracion');
    if (!modal) {
        console.error('❌ Debug: modal-configuracion no encontrado en el DOM');
        mostrarNotificacion('Error: Modal de configuración no encontrado', 'error');
        return;
    }
    
    console.log('🔍 Debug: modal-configuracion encontrado, clases actuales:', modal.className);
    
    // Abrir el modal
    modal.classList.add('active');
    console.log('🔍 Debug: Clase "active" agregada, nuevas clases:', modal.className);
    console.log('✅ Debug: Modal debería estar visible ahora');
    
    // Cargar etiquetas en configuración
    cargarEtiquetasConfiguracion();

    // Inicializar sistema de imagen de fondo
    inicializarFondoSombras();

    // Cargar configuración existente
    cargarConfiguracionModal();
}

function cargarConfiguracionModal() {
    // Cargar configuración del servidor
    return fetch('/api/configuracion/obtener')
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success') {
                const configuracion = data.configuracion;
                
                // Cargar preferencias
                document.getElementById('config-auto-save').value = configuracion.autoSaveInterval / 1000 || 30;
                document.getElementById('config-max-versions').value = configuracion.maxVersions || 10;
                document.getElementById('config-estado-paneles').value = configuracion.estadoPaneles || 'visibles';
                document.getElementById('config-panel-izquierdo').value = configuracion.panelIzquierdo || 'visible';
                document.getElementById('config-panel-derecho').value = configuracion.panelDerecho || 'visible';
                document.getElementById('config-panel-notas').value = configuracion.panelNotas || 'visible';
                
                // Cargar metadatos
                if (configuracion.metadata) {
                    document.getElementById('config-titulo').value = configuracion.metadata.titulo || '';
                    document.getElementById('config-autor').value = configuracion.metadata.autor || '';
                    document.getElementById('config-sinopsis').value = configuracion.metadata.sinopsis || '';
                    document.getElementById('config-idioma').value = configuracion.metadata.idioma || 'es';
                    document.getElementById('config-derechos').value = configuracion.metadata.derechos || '';
                }
                
                // Cargar temas
                renderizarPresets(configuracion.presets || {});
                
                // Cargar configuración de imagen de fondo
                if (configuracion.bgImage) {
                    document.getElementById('config-bg-image').value = configuracion.bgImage;
                } else {
                    // Establecer warm_shadows como valor por defecto
                    document.getElementById('config-bg-image').value = 'warm_shadows';
                }
                if (configuracion.bgOpacity) {
                    document.getElementById('config-bg-opacity').value = configuracion.bgOpacity;
                    document.getElementById('config-bg-opacity-value').textContent = configuracion.bgOpacity + '%';
                }
                if (configuracion.bgBlend) {
                    document.getElementById('config-bg-blend').value = configuracion.bgBlend;
                }
                
                // Aplicar configuración de fondo actual
                aplicarFondoSombras();
                
                // Configurar edición en tiempo real
                configurarEdicionTemasEnTiempoReal();
                
                // Retornar configuración para uso en otros lugares
                return configuracion;
            }
        })
        .catch(error => {
            console.error('Error al cargar configuración:', error);
            return null;
        });
}

function configurarEdicionTemasEnTiempoReal() {
    // Sincronizar color pickers con inputs hex - COMPLETO con todos los colores
    const colorInputs = [
        { color: 'color-bg', hex: 'color-bg-hex' },
        { color: 'color-text', hex: 'color-text-hex' },
        { color: 'color-accent', hex: 'color-accent-hex' },
        { color: 'color-border', hex: 'color-border-hex' },
        { color: 'color-sidebar', hex: 'color-sidebar-hex' },
        { color: 'color-editor-bg', hex: 'color-editor-bg-hex' },
        { color: 'color-page', hex: 'color-page-hex' },
        { color: 'color-editor-text', hex: 'color-editor-text-hex' },
        { color: 'color-toolbar', hex: 'color-toolbar-hex' },
        { color: 'color-toolbar-text', hex: 'color-toolbar-text-hex' }
    ];
    
    colorInputs.forEach(({ color, hex }) => {
        const colorInput = document.getElementById(color);
        const hexInput = document.getElementById(hex);
        
        if (colorInput && hexInput) {
            // Color picker → Hex
            colorInput.addEventListener('input', () => {
                hexInput.value = colorInput.value;
                aplicarTemaPersonalizado({
                    bg: document.getElementById('color-bg').value,
                    text: document.getElementById('color-text').value,
                    accent: document.getElementById('color-accent').value,
                    border: document.getElementById('color-border').value,
                    sidebar: document.getElementById('color-sidebar').value,
                    editorBg: document.getElementById('color-editor-bg')?.value,
                    page: document.getElementById('color-page')?.value,
                    editorText: document.getElementById('color-editor-text')?.value,
                    toolbar: document.getElementById('color-toolbar')?.value,
                    toolbarText: document.getElementById('color-toolbar-text')?.value
                });
            });
            
            // Hex → Color picker
            hexInput.addEventListener('input', () => {
                if (/^#[0-9A-Fa-f]{6}$/.test(hexInput.value)) {
                    colorInput.value = hexInput.value;
                    aplicarTemaPersonalizado({
                        bg: document.getElementById('color-bg').value,
                        text: document.getElementById('color-text').value,
                        accent: document.getElementById('color-accent').value,
                        border: document.getElementById('color-border').value,
                        sidebar: document.getElementById('color-sidebar').value,
                        editorBg: document.getElementById('color-editor-bg')?.value,
                        page: document.getElementById('color-page')?.value,
                        editorText: document.getElementById('color-editor-text')?.value,
                        toolbar: document.getElementById('color-toolbar')?.value,
                        toolbarText: document.getElementById('color-toolbar-text')?.value
                    });
                }
            });
        }
    });
}

// ==================== SISTEMA DE IMAGEN DE FONDO ====================
function inicializarFondoSombras() {
    const bgImageSelect = document.getElementById('config-bg-image');
    const customBgUpload = document.getElementById('custom-bg-upload');
    const bgOpacitySlider = document.getElementById('config-bg-opacity');
    const bgOpacityValue = document.getElementById('config-bg-opacity-value');
    const bgBlendSelect = document.getElementById('config-bg-blend');

    // Inicializar fondo al cargar (visible por defecto con warm_shadows)

    // Cargar imágenes disponibles desde el servidor
    cargarImagenesFondo();

    if (bgImageSelect) {
        // Mostrar/ocultar input de subida
        bgImageSelect.addEventListener('change', () => {
            if (customBgUpload) {
                customBgUpload.style.display = bgImageSelect.value === 'custom' ? 'block' : 'none';
            }
            aplicarFondoSombras();
        });

        // Aplicar cambios de opacidad
        if (bgOpacitySlider && bgOpacityValue) {
            bgOpacitySlider.addEventListener('input', () => {
                bgOpacityValue.textContent = bgOpacitySlider.value + '%';
                aplicarFondoSombras();
            });
        }

        // Aplicar cambios de modo de fusión
        if (bgBlendSelect) {
            bgBlendSelect.addEventListener('change', aplicarFondoSombras);
        }

        // Manejar subida de imagen personalizada
        const bgUploadInput = document.getElementById('config-bg-image-upload');
        if (bgUploadInput) {
            bgUploadInput.addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (file) {
                    const reader = new FileReader();
                    reader.onload = (event) => {
                        // Guardar la imagen como data URL en localStorage
                        localStorage.setItem('customBgImage', event.target.result);
                        aplicarFondoSombras();
                    };
                    reader.readAsDataURL(file);
                }
            });
        }
    }
}

async function cargarImagenesFondo() {
    try {
        const response = await fetch('/api/images/listar');
        const data = await response.json();
        
        if (data.status === 'success' && data.images) {
            const bgImageSelect = document.getElementById('config-bg-image');
            if (!bgImageSelect) return;
            
            // Insertar opciones antes de "Personalizada"
            const customOption = bgImageSelect.querySelector('option[value="custom"]');
            
            data.images.forEach(img => {
                const option = document.createElement('option');
                option.value = img.name;
                option.dataset.extension = img.extension;
                option.textContent = img.name.replace(/_/g, ' ').replace(/-/g, ' ');
                if (customOption && customOption.parentNode) {
                    customOption.parentNode.insertBefore(option, customOption);
                }
            });
        }
    } catch (error) {
        console.error('Error al cargar imágenes de fondo:', error);
    }
}

function aplicarFondoSombras() {
    const bgImageSelect = document.getElementById('config-bg-image');
    const bgOpacitySlider = document.getElementById('config-bg-opacity');
    const bgBlendSelect = document.getElementById('config-bg-blend');

    // Si el select no tiene opciones cargadas, no hacer nada (mantener el fondo actual)
    if (bgImageSelect && bgImageSelect.options.length <= 2) {
        console.log('🌅 Select sin opciones, manteniendo fondo actual');
        return;
    }

    const bgImage = bgImageSelect?.value || 'warm_shadows';
    const opacity = (bgOpacitySlider?.value || 30) / 100;
    const blendMode = bgBlendSelect?.value || 'multiply';

    let imageUrl = '';

    if (bgImage === 'custom') {
        imageUrl = localStorage.getItem('customBgImage') || '';
    } else if (bgImage !== 'none') {
        // Obtener la extensión de la imagen seleccionada
        const selectedOption = bgImageSelect?.querySelector(`option[value="${bgImage}"]`);
        const extension = selectedOption?.dataset.extension || 'png';
        imageUrl = `url(../images/${bgImage}.${extension})`;
    }

    // Ocultar/mostrar el fondo (solo si hay opciones cargadas)
    if (!imageUrl) {
        document.body.classList.add('bg-image-hidden');
    } else {
        document.body.classList.remove('bg-image-hidden');
        document.body.style.setProperty('--bg-image-url', imageUrl);
    }
    
    document.body.style.setProperty('--bg-opacity', opacity.toString());
    document.body.style.setProperty('--bg-blend', blendMode);
}

function guardarConfiguracion() {
    const metadata = {
        titulo: document.getElementById('config-titulo').value,
        autor: document.getElementById('config-autor').value,
        sinopsis: document.getElementById('config-sinopsis').value,
        idioma: document.getElementById('config-idioma').value,
        derechos: document.getElementById('config-derechos').value
    };

    // Obtener configuración de imagen de fondo
    const bgImageSelect = document.getElementById('config-bg-image');
    const bgOpacitySlider = document.getElementById('config-bg-opacity');
    const bgBlendSelect = document.getElementById('config-bg-blend');

    const settings = {
        autoSaveInterval: parseInt(document.getElementById('config-auto-save').value) || 30,
        maxVersions: parseInt(document.getElementById('config-max-versions').value) || 10,
        tema: 'claro', // Por defecto
        presets: {},
        // Configuración de paneles
        estadoPaneles: document.getElementById('config-estado-paneles').value || 'visibles',
        panelIzquierdo: document.getElementById('config-panel-izquierdo').value || 'visible',
        panelDerecho: document.getElementById('config-panel-derecho').value || 'visible',
        panelNotas: document.getElementById('config-panel-notas').value || 'visible',
        // Configuración de imagen de fondo
        bgImage: bgImageSelect?.value || 'warm_shadows',
        bgOpacity: parseInt(bgOpacitySlider?.value || 30),
        bgBlend: bgBlendSelect?.value || 'multiply'
    };

    // Guardar metadatos
    fetch('/api/metadata/guardar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(metadata)
    })
    .then(res => res.json())
    .then(data => {
        if (data.status === 'success') {
            console.log('✅ Metadatos guardados');
        }
    })
    .catch(error => {
        console.error('Error al guardar metadatos:', error);
    });

    // Guardar configuración
    fetch('/api/configuracion/guardar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings)
    })
    .then(res => res.json())
    .then(data => {
        if (data.status === 'success') {
            console.log('✅ Configuración guardada');
            document.getElementById('modal-configuracion').classList.remove('active');
            mostrarNotificacion('Configuración guardada', 'success');
            
            // Aplicar configuración de paneles si cambió
            if (window.aplicarEstadoInicialPaneles) {
                window.aplicarEstadoInicialPaneles();
            }
        } else {
            mostrarNotificacion('Error al guardar configuración', 'error');
        }
    })
    .catch(error => {
        console.error('Error al guardar configuración:', error);
        mostrarNotificacion('Error al guardar configuración', 'error');
    });
}

// ==================== APLICAR ESTADO INICIAL DE PANELES ====================
function aplicarEstadoInicialPaneles() {
    // Obtener configuración de paneles
    const settings = window.estado?.settings || {};
    const estadoPaneles = settings.estadoPaneles || 'visibles';
    const panelIzquierdo = settings.panelIzquierdo || 'visible';
    const panelDerecho = settings.panelDerecho || 'visible';
    const panelNotas = settings.panelNotas || 'visible';

    console.log('🎛️ Aplicando estado inicial de paneles:', {
        estadoPaneles,
        panelIzquierdo,
        panelDerecho,
        panelNotas
    });

    // Aplicar estado según configuración
    if (estadoPaneles === 'ocultos') {
        // Ocultar todos los paneles
        ocultarPanel('.sidebar');
        ocultarPanel('.right-sidebar');
        ocultarPanel('.notes-sidebar');
    } else if (estadoPaneles === 'visibles') {
        // Mostrar paneles según configuración individual
        if (panelIzquierdo === 'visible') {
            mostrarPanel('.sidebar');
        } else {
            ocultarPanel('.sidebar');
        }
        if (panelDerecho === 'visible') {
            mostrarPanel('.right-sidebar');
        } else {
            ocultarPanel('.right-sidebar');
        }
        if (panelNotas === 'visible') {
            mostrarPanel('.notes-sidebar');
        } else {
            ocultarPanel('.notes-sidebar');
        }
    } else if (estadoPaneles === 'recordar') {
        // Recordar último estado desde localStorage
        const estadoGuardado = localStorage.getItem('ll-writer-estado-paneles');
        if (estadoGuardado) {
            const estado = JSON.parse(estadoGuardado);
            if (estado.sidebar === 'visible') {
                mostrarPanel('.sidebar');
            } else {
                ocultarPanel('.sidebar');
            }
            if (estado.rightSidebar === 'visible') {
                mostrarPanel('.right-sidebar');
            } else {
                ocultarPanel('.right-sidebar');
            }
            if (estado.notesSidebar === 'visible') {
                mostrarPanel('.notes-sidebar');
            } else {
                ocultarPanel('.notes-sidebar');
            }
        } else {
            // Si no hay estado guardado, usar configuración individual
            if (panelIzquierdo === 'visible') {
                mostrarPanel('.sidebar');
            } else {
                ocultarPanel('.sidebar');
            }
            if (panelDerecho === 'visible') {
                mostrarPanel('.right-sidebar');
            } else {
                ocultarPanel('.right-sidebar');
            }
            if (panelNotas === 'visible') {
                mostrarPanel('.notes-sidebar');
            } else {
                ocultarPanel('.notes-sidebar');
            }
        }
    }

    // Actualizar clases del workspace
    if (typeof updateWorkspaceClasses === 'function') {
        updateWorkspaceClasses();
    }
}

function mostrarPanel(selector) {
    const panel = document.querySelector(selector);
    if (panel) {
        panel.classList.add('open');
        panel.style.setProperty('transform', 'translateX(0)', 'important');
        panel.style.setProperty('opacity', '1', 'important');
        panel.style.setProperty('pointer-events', 'auto', 'important');
        panel.style.setProperty('z-index', '1000', 'important');
    }
}

function ocultarPanel(selector) {
    const panel = document.querySelector(selector);
    if (panel) {
        panel.classList.remove('open');
        if (selector === '.sidebar') {
            panel.style.setProperty('transform', 'translateX(-100%)', 'important');
        } else {
            panel.style.setProperty('transform', 'translateX(100%)', 'important');
        }
        panel.style.setProperty('opacity', '0', 'important');
        panel.style.setProperty('pointer-events', 'none', 'important');
        panel.style.setProperty('z-index', '999', 'important');
    }
}

function guardarEstadoPaneles() {
    const estado = {
        sidebar: document.querySelector('.sidebar').classList.contains('open') ? 'visible' : 'oculto',
        rightSidebar: document.querySelector('.right-sidebar').classList.contains('open') ? 'visible' : 'oculto',
        notesSidebar: document.querySelector('.notes-sidebar').classList.contains('open') ? 'visible' : 'oculto'
    };
    localStorage.setItem('ll-writer-estado-paneles', JSON.stringify(estado));
}

// ==================== EVENT LISTENERS PARA BOTONES ====================
document.addEventListener('DOMContentLoaded', function() {
    // Botones de la topbar
    const btnDistractionFree = document.getElementById('btn-distraction-free');
    if (btnDistractionFree) {
        btnDistractionFree.addEventListener('click', function() {
            console.log('🎯 Click en btn-distraction-free');
            // Toggle modo sin distracción
            document.body.classList.toggle('distraction-free-mode');
            const isActive = document.body.classList.contains('distraction-free-mode');
            btnDistractionFree.classList.toggle('active', isActive);
            mostrarNotificacion(isActive ? 'Modo sin distracción activado' : 'Modo sin distracción desactivado', 'info');
        });
        console.log('✅ Event listener btn-distraction-free agregado');
    }
    
    const btnToggleRightSidebar = document.getElementById('btn-toggle-right-sidebar');
    if (btnToggleRightSidebar) {
        btnToggleRightSidebar.addEventListener('click', function() {
            console.log('📱 Click en btn-toggle-right-sidebar');
            const sidebar = document.querySelector('.right-sidebar');
            if (sidebar) {
                const isOpen = sidebar.classList.contains('open');
                
                if (isOpen) {
                    // Ocultar panel derecho
                    sidebar.classList.remove('open');
                    sidebar.style.setProperty('transform', 'translateX(100%)', 'important');
                    sidebar.style.setProperty('opacity', '0', 'important');
                    sidebar.style.setProperty('pointer-events', 'none', 'important');
                    mostrarNotificacion('Panel derecho oculto', 'info');
                } else {
                    // Mostrar panel derecho
                    sidebar.classList.add('open');
                    sidebar.style.setProperty('transform', 'translateX(0)', 'important');
                    sidebar.style.setProperty('opacity', '1', 'important');
                    sidebar.style.setProperty('pointer-events', 'auto', 'important');
                    mostrarNotificacion('Panel derecho visible', 'info');
                }
                
                // Actualizar clases del workspace
                updateWorkspaceClasses();
            }
        });
        console.log('✅ Event listener btn-toggle-right-sidebar agregado');
    }
    
    const btnVistaPagina = document.getElementById('btn-vista-pagina');
    if (btnVistaPagina) {
        btnVistaPagina.addEventListener('click', function() {
            console.log('👁 Click en btn-vista-pagina');
            // Toggle vista página
            document.body.classList.toggle('page-view-mode');
            const isActive = document.body.classList.contains('page-view-mode');
            btnVistaPagina.classList.toggle('active', isActive);
            mostrarNotificacion(isActive ? 'Vista página activada' : 'Vista página desactivada', 'info');
        });
        console.log('✅ Event listener btn-vista-pagina agregado');
    }
    
    const btnConfiguracion = document.getElementById('btn-configuracion');
    if (btnConfiguracion) {
        btnConfiguracion.addEventListener('click', function() {
            console.log('⚙️ Click en btn-configuracion');
            console.log('🔍 Debug: window.mostrarModalConfiguracion existe?', typeof window.mostrarModalConfiguracion === 'function');
            console.log('🔍 Debug: modal-configuracion existe?', document.getElementById('modal-configuracion') !== null);
            
            // Abrir modal de configuración
            if (typeof window.mostrarModalConfiguracion === 'function') {
                console.log('🔍 Debug: Llamando a window.mostrarModalConfiguracion()');
                try {
                    window.mostrarModalConfiguracion();
                    console.log('✅ Debug: mostrarModalConfiguracion ejecutado sin errores');
                } catch (error) {
                    console.error('❌ Debug: Error en mostrarModalConfiguracion:', error);
                    mostrarNotificacion('Error al abrir configuración: ' + error.message, 'error');
                }
            } else {
                console.error('❌ Debug: mostrarModalConfiguracion no está disponible');
                mostrarNotificacion('Configuración no disponible', 'warning');
            }
        });
        console.log('✅ Event listener btn-configuracion agregado');
    } else {
        console.error('❌ btn-configuracion no encontrado en el DOM');
    }
    
    const btnToggleNotesSidebar = document.getElementById('btn-toggle-notes-sidebar');
    if (btnToggleNotesSidebar) {
        btnToggleNotesSidebar.addEventListener('click', function() {
            console.log('📱 Click en btn-toggle-notes-sidebar');
            const sidebar = document.querySelector('.notes-sidebar');
            if (sidebar) {
                const isOpen = sidebar.classList.contains('open');
                
                // Solución híbrida: CSS + JavaScript
                if (isOpen) {
                    // Ocultar: remover clase 'open' y forzar estilos inline
                    sidebar.classList.remove('open');
                    sidebar.style.setProperty('transform', 'translateX(100%)', 'important');
                    sidebar.style.setProperty('opacity', '0', 'important');
                    sidebar.style.setProperty('pointer-events', 'none', 'important');
                    sidebar.style.setProperty('z-index', '999', 'important');
                    btnToggleNotesSidebar.classList.remove('active');
                } else {
                    // Mostrar: agregar clase 'open' y forzar estilos inline
                    sidebar.classList.add('open');
                    sidebar.style.setProperty('transform', 'translateX(0)', 'important');
                    sidebar.style.setProperty('opacity', '1', 'important');
                    sidebar.style.setProperty('pointer-events', 'auto', 'important');
                    sidebar.style.setProperty('z-index', '1000', 'important');
                    btnToggleNotesSidebar.classList.add('active');
                }
                
                mostrarNotificacion('Panel de notas ' + (isOpen ? 'oculto' : 'visible'), 'info');
            }
        });
        console.log('✅ Event listener btn-toggle-notes-sidebar agregado');
    }
    
    // Botones que controlan las barras laterales
    // Función para actualizar clases del workspace
    function updateWorkspaceClasses() {
        const workspace = document.querySelector('.workspace');
        const leftSidebar = document.querySelector('.sidebar');
        const rightSidebar = document.querySelector('.right-sidebar');
        
        if (!workspace || !leftSidebar || !rightSidebar) return;
        
        const leftOpen = leftSidebar.classList.contains('open');
        const rightOpen = rightSidebar.classList.contains('open');
        
        // Limpiar todas las clases de workspace
        workspace.classList.remove('sidebar-open', 'right-sidebar-open', 'both-sidebars-open', 'sidebar-hidden', 'right-sidebar-hidden', 'both-sidebars-hidden');
        
        // Agregar clases según el estado de los paneles
        if (leftOpen && rightOpen) {
            workspace.classList.add('both-sidebars-open');
        } else if (leftOpen) {
            workspace.classList.add('sidebar-open');
        } else if (rightOpen) {
            workspace.classList.add('right-sidebar-open');
        } else {
            workspace.classList.add('both-sidebars-hidden');
        }
    }
    
    // Exportar updateWorkspaceClasses después de su definición
    window.updateWorkspaceClasses = updateWorkspaceClasses;
    
    // Event listener para guardar tema personalizado
    const btnGuardarTema = document.getElementById('btn-guardar-tema');
    if (btnGuardarTema) {
        btnGuardarTema.addEventListener('click', guardarTemaPersonalizado);
        console.log('✅ Event listener btn-guardar-tema agregado');
    }
    
    const btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
    if (btnToggleSidebar) {
        btnToggleSidebar.addEventListener('click', function() {
            console.log('📱 Click en btn-toggle-sidebar');
            const sidebar = document.querySelector('.sidebar');
            if (sidebar) {
                const isOpen = sidebar.classList.contains('open');
                
                if (isOpen) {
                    // Ocultar panel izquierdo
                    sidebar.classList.remove('open');
                    sidebar.style.setProperty('transform', 'translateX(-100%)', 'important');
                    sidebar.style.setProperty('opacity', '0', 'important');
                    sidebar.style.setProperty('pointer-events', 'none', 'important');
                    mostrarNotificacion('Panel izquierdo oculto', 'info');
                } else {
                    // Mostrar panel izquierdo
                    sidebar.classList.add('open');
                    sidebar.style.setProperty('transform', 'translateX(0)', 'important');
                    sidebar.style.setProperty('opacity', '1', 'important');
                    sidebar.style.setProperty('pointer-events', 'auto', 'important');
                    mostrarNotificacion('Panel izquierdo visible', 'info');
                }
                
                // Actualizar clases del workspace
                updateWorkspaceClasses();
            }
        });
        console.log('✅ Event listener btn-toggle-sidebar agregado');
    }
    
    // Botón para mostrar/ocultar ambos paneles
    const btnToggleBothSidebars = document.getElementById('btn-toggle-both-sidebars');
    if (btnToggleBothSidebars) {
        btnToggleBothSidebars.addEventListener('click', function() {
            console.log('📱 Click en btn-toggle-both-sidebars');
            const leftSidebar = document.querySelector('.sidebar');
            const rightSidebar = document.querySelector('.right-sidebar');
            
            if (leftSidebar && rightSidebar) {
                const leftOpen = leftSidebar.classList.contains('open');
                const rightOpen = rightSidebar.classList.contains('open');
                
                if (leftOpen || rightOpen) {
                    // Ocultar ambos paneles
                    leftSidebar.classList.remove('open');
                    leftSidebar.style.setProperty('transform', 'translateX(-100%)', 'important');
                    leftSidebar.style.setProperty('opacity', '0', 'important');
                    leftSidebar.style.setProperty('pointer-events', 'none', 'important');
                    
                    rightSidebar.classList.remove('open');
                    rightSidebar.style.setProperty('transform', 'translateX(100%)', 'important');
                    rightSidebar.style.setProperty('opacity', '0', 'important');
                    rightSidebar.style.setProperty('pointer-events', 'none', 'important');
                    
                    mostrarNotificacion('Ambos paneles ocultos', 'info');
                } else {
                    // Mostrar ambos paneles
                    leftSidebar.classList.add('open');
                    leftSidebar.style.setProperty('transform', 'translateX(0)', 'important');
                    leftSidebar.style.setProperty('opacity', '1', 'important');
                    leftSidebar.style.setProperty('pointer-events', 'auto', 'important');
                    
                    rightSidebar.classList.add('open');
                    rightSidebar.style.setProperty('transform', 'translateX(0)', 'important');
                    rightSidebar.style.setProperty('opacity', '1', 'important');
                    rightSidebar.style.setProperty('pointer-events', 'auto', 'important');
                    
                    mostrarNotificacion('Ambos paneles visibles', 'info');
                }
                
                // Actualizar clases del workspace
                updateWorkspaceClasses();
            }
        });
        console.log('✅ Event listener btn-toggle-both-sidebars agregado');
    }
});

// ==================== EVENT LISTENERS PARA BOTONES ====================
document.addEventListener('DOMContentLoaded', () => {
    // Event listeners para botones
    const btnNuevoCapitulo = document.getElementById('btn-nuevo-capitulo');
    if (btnNuevoCapitulo) {
        btnNuevoCapitulo.addEventListener('click', () => {
            mostrarModalNuevoCapitulo();
        });
        console.log('✅ Event listener btn-nuevo-capitulo agregado');
    } else {
        console.error('❌ btn-nuevo-capitulo no encontrado');
    }
    
    // Botón nueva carpeta
    const btnNuevaCarpeta = document.getElementById('btn-nueva-carpeta');
    if (btnNuevaCarpeta) {
        btnNuevaCarpeta.addEventListener('click', function() {
            mostrarModalNuevaCarpeta();
        });
        console.log('✅ Event listener btn-nueva-carpeta agregado');
    } else {
        console.error('❌ btn-nueva-carpeta no encontrado');
    }
    
    // Botón nueva nota
    const btnNuevaNota = document.getElementById('btn-nueva-nota');
    if (btnNuevaNota) {
        btnNuevaNota.addEventListener('click', function() {
            mostrarModalNuevaNota();
        });
        console.log('✅ Event listener btn-nueva-nota agregado');
    } else {
        console.error('❌ btn-nueva-nota no encontrado');
    }
    
        
    // Cerrar modales con botón de cerrar
    document.querySelectorAll('.modal-close').forEach(btn => {
        btn.addEventListener('click', () => {
            const overlay = btn.closest('.modal-overlay');
            if (overlay) {
                overlay.classList.remove('active');
            }
        });
    });
    console.log('✅ Event listeners para botones de cerrar modales agregados');
});
