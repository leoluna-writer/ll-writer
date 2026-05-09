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
    selectedItems: new Set()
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
function actualizarEstadoGuardado(estado) {
    const estadoGuardadoElement = document.getElementById('estado-guardado');
    if (estadoGuardadoElement) {
        estadoGuardadoElement.className = `estado-guardado ${estado}`;
        estadoGuardadoElement.textContent = estado === 'guardado' ? '✓ Guardado' : 
                                          estado === 'guardando' ? '⏳ Guardando...' : 
                                          estado === 'error' ? '✗ Error al guardar' : '';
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
    li.dataset.tipo = item.es_carpeta ? 'carpeta' : 'archivo';
    li.dataset.nombre = item.nombre;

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
    nameSpan.textContent = item.es_carpeta ? item.nombre : item.nombre.replace('.html', '');
    nameSpan.dataset.ruta = item.ruta;
    nameSpan.dataset.nombreOriginal = item.es_carpeta ? item.nombre : item.nombre.replace('.html', '');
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
        subList.id = `tree-${item.ruta.replace(/\//g, '-')}`;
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
            if (e.target !== checkbox) toggleCarpeta(item.ruta, li);
        });
        content.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            iniciarRenombradoInline(nameSpan);
        });
    } else {
        content.addEventListener('click', (e) => {
            if (e.target !== checkbox) abrirCapituloBiblioteca(item.ruta);
        });
        content.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            iniciarRenombradoInline(nameSpan);
        });
    }

    return li;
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

// ==================== ACCIONES EN LOTE ====================
async function eliminarSeleccionados() {
    const rutas = Array.from(bibliotecaEstado.selectedItems);
    if (rutas.length === 0) return;

    const mensaje = rutas.length === 1
        ? `¿Eliminar "${rutas[0].split('/').pop().replace('.html', '')}"?`
        : `¿Eliminar ${rutas.length} elemento(s)? Esta acción no se puede deshacer.`;

    if (!confirm(mensaje)) return;

    let eliminados = 0;
    let errores = 0;

    for (const ruta of rutas) {
        try {
            const esCarpeta = ruta.endsWith('/') || !ruta.includes('.');
            const res = await fetch('/api/capitulos/eliminar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ruta })
            });
            const data = await res.json();

            if (data.status === 'success') {
                eliminados++;
            } else {
                errores++;
            }
        } catch (error) {
            console.error(`Error al eliminar ${ruta}:`, error);
            errores++;
        }
    }

    limpiarSeleccion();
    await cargarArbolCapitulos();

    if (errores === 0) {
        mostrarNotificacion(`${eliminados} elemento(s) eliminado(s)`, 'success');
    } else {
        mostrarNotificacion(`${eliminados} eliminado(s), ${errores} error(es)`, 'warning');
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
                    body: JSON.stringify({ ruta, destino })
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

    // Solo duplicar archivos, no carpetas
    const archivos = rutas.filter(r => r.endsWith('.html'));
    if (archivos.length === 0) {
        mostrarNotificacion('Solo se pueden duplicar archivos .html', 'warning');
        return;
    }

    let duplicados = 0;
    let errores = 0;

    for (const ruta of archivos) {
        try {
            await duplicarItem(ruta, false);
            duplicados++;
        } catch (error) {
            console.error(`Error al duplicar ${ruta}:`, error);
            errores++;
        }
    }

    limpiarSeleccion();
    await cargarArbolCapitulos();

    if (errores === 0) {
        mostrarNotificacion(`${duplicados} archivo(s) duplicado(s)`, 'success');
    } else {
        mostrarNotificacion(`${duplicados} duplicado(s), ${errores} error(es)`, 'warning');
    }
}

async function toggleCarpeta(ruta, liElement) {
    const subListId = `tree-${ruta.replace(/\//g, '-')}`;
    const subList = document.getElementById(subListId);
    const expandIcon = liElement.querySelector('.tree-expand');

    if (!subList) return;

    if (subList.style.display === 'none') {
        // Expandir
        subList.style.display = 'block';
        expandIcon.innerHTML = '▼';

        // Cargar contenido si está vacío
        if (subList.children.length === 0) {
            try {
                const res = await fetch(`/api/capitulos/listar/${ruta}`);
                const data = await res.json();

                if (data.status === 'success') {
                    renderizarArbol(data.items, subList);
                }
            } catch (error) {
                console.error('Error al cargar subcarpeta:', error);
            }
        }
    } else {
        // Contraer
        subList.style.display = 'none';
        expandIcon.innerHTML = '▶';
    }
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
    
    console.log('🔍 DragOver en:', li.dataset.ruta);
    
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

    // Remover clase visual e indicadores
    document.querySelectorAll('.dragover').forEach(el => el.classList.remove('dragover'));
    document.querySelectorAll('.drop-indicator').forEach(el => el.remove());

    const origenRuta = obtenerOrigenRutaDrag(e);
    if (!origenRuta) return;
    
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
    
    // Determinar la acción según la posición y el tipo de target
    if (targetItem.es_carpeta && isOverElement) {
        await moverItem(origenRuta, targetItem.ruta);
        return;
    }
    
    if (targetItem.es_carpeta && isNearTop) {
        await reordenarEnPosicion(origenRuta, targetItem.ruta, 'before');
        return;
    }
    
    if (targetItem.es_carpeta && isNearBottom) {
        await reordenarEnPosicion(origenRuta, targetItem.ruta, 'after');
        return;
    }
    
    if (!targetItem.es_carpeta) {
        if (isNearTop) {
            await reordenarEnPosicion(origenRuta, targetItem.ruta, 'before');
        } else if (isNearBottom) {
            await reordenarEnPosicion(origenRuta, targetItem.ruta, 'after');
        } else {
            await reordenarEnPosicion(origenRuta, targetItem.ruta, 'after');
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
        
        if (!res.ok) {
            const errorData = await res.json();
            mostrarNotificacion(errorData.message || 'Error al mover', 'error');
            return;
        }

        const data = await res.json();

        if (data.status === 'success') {
            mostrarNotificacion('Movido correctamente', 'success');
            await cargarArbolCapitulos();
        } else {
            mostrarNotificacion(data.message || 'Error al mover', 'error');
        }
    } catch (error) {
        console.error('Error al mover:', error);
        mostrarNotificacion('Error al mover', 'error');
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
    
    // Fallback global para capturar drops que no se procesaron en elementos individuales
    window.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (!dragItemBiblioteca) return;
    });

    window.addEventListener('drop', async (e) => {
        if (!dragItemBiblioteca) return;
        
        const targetElement = e.target.closest('.tree-item');
        if (!targetElement) return;
        
        // Evitar soltar sobre sí mismo o sus hijos
        if (targetElement.dataset.ruta === dragItemBiblioteca.ruta) return;
        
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
    if (bibliotecaEstado.capituloActual) {
        await guardarCapituloBiblioteca(true);
    }

    try {
        const res = await fetch(`/api/capitulos/cargar/${ruta}`);
        const data = await res.json();

        if (data.status === 'success') {
            bibliotecaEstado.capituloActual = ruta;
            // Guardar capitulo_id en el estado global de editor.js
            if (typeof estado !== 'undefined') {
                estado.capituloActual = ruta;
                estado.capituloActualId = data.capitulo_id;
                console.log('DEBUG: Capítulo cargado desde biblioteca - ruta:', ruta, 'capitulo_id:', data.capitulo_id);
            }
            if (window.tiptapEditor) {
                window.tiptapEditor.setContent(data.contenido, ruta);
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

async function moverItem(origen, destino) {
    try {
        const res = await fetch('/api/capitulos/mover', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ origen: origen, destino: destino })
        });

        const data = await res.json();

        if (data.status === 'success') {
            mostrarNotificacion('Movido correctamente', 'success');
            await cargarArbolCapitulos();
        } else {
            mostrarNotificacion(data.message || 'Error al mover', 'error');
        }
    } catch (error) {
        console.error('Error al mover:', error);
        mostrarNotificacion('Error al mover', 'error');
    }

    document.getElementById('modal-mover-carpeta').classList.remove('active');
}

// ==================== GUARDAR CAPÍTULO ====================
async function guardarCapituloBiblioteca(crearVersion = false) {
    if (!bibliotecaEstado.capituloActual) return;

    actualizarEstadoGuardado('guardando');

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
            })
        });

        const data = await res.json();

        if (data.status === 'success') {
            actualizarEstadoGuardado('guardado');
        } else {
            actualizarEstadoGuardado('error');
            mostrarNotificacion('Error al guardar', 'error');
        }
    } catch (error) {
        console.error('Error al guardar:', error);
        actualizarEstadoGuardado('error');
    }
}

// Exportar estado para uso externo
window.bibliotecaEstado = bibliotecaEstado;
window.cargarArbolCapitulos = cargarArbolCapitulos;
window.abrirCapitulo = abrirCapituloBiblioteca;
window.crearNuevoCapitulo = crearNuevoCapitulo;
window.crearNuevaCarpeta = crearNuevaCarpeta;
window.mostrarModalNuevoCapitulo = mostrarModalNuevoCapitulo;
window.mostrarModalNuevaCarpeta = mostrarModalNuevaCarpeta;
window.mostrarModalRenombrar = mostrarModalRenombrar;
window.renombrarItem = renombrarItem;
window.duplicarItem = duplicarItem;
window.confirmarEliminar = confirmarEliminar;
window.eliminarItem = eliminarItem;
window.moverACarpeta = moverACarpeta;
window.guardarCapitulo = guardarCapituloBiblioteca;
window.mostrarNotificacion = mostrarNotificacion;
window.reordenarCapitulos = reordenarCapitulos;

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
            // Abrir modal de configuración
            if (typeof window.mostrarModalConfiguracion === 'function') {
                window.mostrarModalConfiguracion();
            } else {
                mostrarNotificacion('Configuración no disponible', 'warning');
            }
        });
        console.log('✅ Event listener btn-configuracion agregado');
    }
    
    // Botones que controlan las barras laterales
    const btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
    if (btnToggleSidebar) {
        btnToggleSidebar.addEventListener('click', function() {
            console.log('📱 Click en btn-toggle-sidebar');
            const sidebar = document.querySelector('.sidebar');
            if (sidebar) {
                sidebar.classList.toggle('hidden');
                btnToggleSidebar.classList.toggle('active');
                const isHidden = sidebar.classList.contains('hidden');
                mostrarNotificacion('Barra lateral izquierda ' + (isHidden ? 'oculta' : 'visible'), 'info');
            }
        });
        console.log('✅ Event listener btn-toggle-sidebar agregado');
    }
    
    const btnToggleNotesSidebar = document.getElementById('btn-toggle-notes-sidebar');
    if (btnToggleNotesSidebar) {
        btnToggleNotesSidebar.addEventListener('click', function() {
            console.log('📱 Click en btn-toggle-notes-sidebar');
            const sidebar = document.querySelector('.notes-sidebar');
            if (sidebar) {
                sidebar.classList.toggle('visible');
                btnToggleNotesSidebar.classList.toggle('active');
                mostrarNotificacion('Panel de notas ' + (sidebar.classList.contains('visible') ? 'visible' : 'oculto'), 'info');
            }
        });
        console.log('✅ Event listener btn-toggle-notes-sidebar agregado');
    }
    
    // Botones de la biblioteca
    const btnNuevoCapitulo = document.getElementById('btn-nuevo-capitulo');
    if (btnNuevoCapitulo) {
        btnNuevoCapitulo.addEventListener('click', function() {
            console.log('🔘 Click en btn-nuevo-capitulo');
            if (typeof window.mostrarModalNuevoCapitulo === 'function') {
                window.mostrarModalNuevoCapitulo();
            } else {
                console.error('❌ mostrarModalNuevoCapitulo no está disponible');
            }
        });
        console.log('✅ Event listener btn-nuevo-capitulo agregado');
    } else {
        console.error('❌ btn-nuevo-capitulo no encontrado');
    }
    
    const btnNuevaCarpeta = document.getElementById('btn-nueva-carpeta');
    if (btnNuevaCarpeta) {
        btnNuevaCarpeta.addEventListener('click', function() {
            console.log('🔘 Click en btn-nueva-carpeta');
            if (typeof window.mostrarModalNuevaCarpeta === 'function') {
                window.mostrarModalNuevaCarpeta();
            } else {
                console.error('❌ mostrarModalNuevaCarpeta no está disponible');
            }
        });
        console.log('✅ Event listener btn-nueva-carpeta agregado');
    } else {
        console.error('❌ btn-nueva-carpeta no encontrado');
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
