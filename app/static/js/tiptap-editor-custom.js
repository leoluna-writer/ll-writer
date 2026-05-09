// ==================== DRAG & DROP PARA IMÁGENES ====================
function setupImageDragDrop() {
    const editorElement = document.getElementById('editor');
    if (!editorElement) return;
    
    // Prevenir comportamiento por defecto del navegador
    editorElement.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
    });
    
    editorElement.addEventListener('drop', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        
        const files = Array.from(e.dataTransfer.files);
        const imageFiles = files.filter(file => file.type.startsWith('image/'));
        
        if (imageFiles.length === 0) {
            console.log('📁 No se encontraron archivos de imagen');
            return;
        }
        
        console.log('🖼️ Procesando imágenes:', imageFiles.map(f => f.name));
        
        for (const file of imageFiles) {
            try {
                await insertImageFile(file);
            } catch (error) {
                console.error('❌ Error al insertar imagen:', error);
                mostrarNotificacion(`Error al insertar ${file.name}`, 'error');
            }
        }
    });
}

async function insertImageFile(file) {
    const editor = window.tiptapEditor.getEditor();
    if (!editor) return;
    
    // Convertir archivo a base64
    const base64 = await fileToBase64(file);
    const mimeType = file.type;
    
    // Crear URL de datos
    const dataUrl = `data:${mimeType};base64,${base64}`;
    
    console.log('📸 Insertando imagen:', file.name, 'Tipo:', mimeType, 'Tamaño:', file.size);
    
    // Insertar imagen en el editor
    editor.chain()
        .focus()
        .setImage({ src: dataUrl, alt: file.name })
        .run();
    
    mostrarNotificación(`Imagen ${file.name} insertada`, 'success');
}

function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => {
            // Remover el prefijo "data:mime/type;base64," para obtener solo el base64
            const base64 = reader.result.split(',')[1];
            resolve(base64);
        };
        reader.onerror = error => reject(error);
    });
}

// Inicializar drag & drop cuando el editor esté listo
document.addEventListener('DOMContentLoaded', () => {
    // Esperar a que Tiptap se inicialice
    setTimeout(() => {
        setupImageDragDrop();
        console.log('🖼️ Funcionalidad de imágenes configurada');
    }, 1000);
});

// AGGRESSIVE OVERRIDE: Prevenir aplicación destructiva de estilos
function overrideStyleApplication() {
    const styleSelect = document.getElementById('style-select');
    if (!styleSelect) return;
    
    // Remover event listeners existentes
    const newStyleSelect = styleSelect.cloneNode(true);
    styleSelect.parentNode.replaceChild(newStyleSelect, styleSelect);
    
    // Agregar nuestro propio event listener que preserva blockquotes
    newStyleSelect.addEventListener('change', (e) => {
        const value = e.target.value;
        console.log('🛡️ OVERRIDE: Aplicando estilo con protección de blockquote:', value);
        
        if (!value || !window.tiptapEditor) return;
        
        const editor = window.tiptapEditor.getEditor();
        if (!editor) return;
        
        try {
            // Verificar si estamos dentro de un blockquote portada-centered-container
            const { from, to } = editor.state.selection;
            const doc = editor.state.doc;
            
            let isInPortadaBlockquote = false;
            
            doc.descendants((node, pos) => {
                if (node.type.name === 'blockquote' && 
                    node.attrs.class && 
                    node.attrs.class.includes('portada-centered-container')) {
                    
                    if (from >= pos && to <= pos + node.nodeSize) {
                        isInPortadaBlockquote = true;
                        return false;
                    }
                }
            });
            
            if (isInPortadaBlockquote) {
                console.log('🛡️ OVERRIDE: Detectado blockquote - aplicando estilo con comandos Tiptap seguros');
                
                // LOGGING COMPLETO: Ver estado actual del DOM
                console.log('🔍 DEBUG: Estado actual del editor:');
                console.log('🔍 HTML completo:', editor.getHTML());
                console.log('🔍 Selección:', { from, to, empty: from === to });
                
                try {
                    // ENFOQUE SEGURO: Usar comandos Tiptap que no destruyen blockquotes
                    // Solo usar updateAttributes SIN setParagraph
                    
                    console.log('🔍 DEBUG: Intentando aplicar estilo con updateAttributes seguro');
                    
                    // Aplicar el estilo directamente al contenido seleccionado sin cambiar la estructura
                    const success = editor.chain()
                        .focus()
                        .updateAttributes('paragraph', { class: value })
                        .run();
                    
                    console.log('🔍 DEBUG: Resultado de updateAttributes:', success);
                    console.log('🔍 DEBUG: HTML después de updateAttributes:', editor.getHTML());
                    
                    // Verificar si funcionó
                    const newHTML = editor.getHTML();
                    if (newHTML.includes(`class="${value}"`) || newHTML.includes(`class='${value}'`)) {
                        console.log('✅ OVERRIDE: Estilo aplicado exitosamente preservando blockquote');
                        if (typeof mostrarNotificacion === 'function') {
                            mostrarNotificacion(`Estilo aplicado: .${value} (portada preservada)`, 'success');
                        }
                        return;
                    } else {
                        console.log('⚠️ DEBUG: updateAttributes no funcionó - intentando método alternativo');
                        
                        // Método alternativo: seleccionar todo el contenido del blockquote y aplicar estilo
                        const blockquoteHTML = editor.view.dom.querySelector('blockquote.portada-centered-container');
                        if (blockquoteHTML) {
                            const paragraphs = blockquoteHTML.querySelectorAll('p');
                            console.log('🔍 DEBUG: Párrafos encontrados:', paragraphs.length);
                            
                            let modified = false;
                            paragraphs.forEach((p, index) => {
                                console.log(`🔍 DEBUG: Párrafo ${index}:`, p.outerHTML);
                                
                                // Para cada párrafo, seleccionarlo y aplicar estilo
                                const pFrom = editor.view.posAtDOM(p, 0);
                                const pTo = pFrom + p.textContent.length;
                                
                                console.log(`🔍 DEBUG: Posiciones párrafo ${index}:`, { pFrom, pTo });
                                
                                if (pFrom < pTo) {
                                    console.log(`🔍 DEBUG: Aplicando estilo a párrafo ${index}`);
                                    editor.chain()
                                        .focus()
                                        .setTextSelection({ from: pFrom, to: pTo })
                                        .updateAttributes('paragraph', { class: value })
                                        .run();
                                    modified = true;
                                }
                            });
                            
                            console.log('🔍 DEBUG: HTML final después de método alternativo:', editor.getHTML());
                            
                            if (modified) {
                                console.log('✅ OVERRIDE: Estilo aplicado con método alternativo preservando blockquote');
                                if (typeof mostrarNotificacion === 'function') {
                                    mostrarNotificacion(`Estilo aplicado: .${value} (portada preservada)`, 'success');
                                }
                                return;
                            }
                        }
                    }
                    
                } catch (error) {
                    console.error('❌ DEBUG: Error en comandos Tiptap seguros:', error);
                }
                
                console.error('❌ DEBUG: No se pudo aplicar el estilo preservando blockquote');
            }
            
            // Si no estamos en blockquote, aplicar el estilo normalmente
            console.log('🛡️ OVERRIDE: No hay blockquote - aplicando estilo normalmente');
            
            try {
                // Aplicar estilo usando comandos Tiptap estándar
                editor.chain().focus().setParagraph().run();
                editor.chain().focus().updateAttributes('paragraph', { class: value }).run();
                console.log(`✅ OVERRIDE: Estilo ${value} aplicado normalmente`);
                
                if (typeof mostrarNotificacion === 'function') {
                    mostrarNotificacion(`Estilo aplicado: .${value}`, 'success');
                }
            } catch (error) {
                console.error('❌ OVERRIDE: Error aplicando estilo normalmente:', error);
            }
            
        } catch (error) {
            console.error('🛡️ OVERRIDE: Error:', error);
        }
    });
}

// COPIA DE updateStyleSelect para hacerla globalmente disponible
function updateStyleSelect(editor) {
    const styleSelect = document.getElementById('style-select');
    const fontFamilySelect = document.getElementById('font-family-select');
    if (!styleSelect || !editor) return;
    
    const { from } = editor.state.selection;
    const $pos = editor.state.doc.resolve(from);
    
    console.log('🔍 DEBUG updateStyleSelect: Iniciando');
    console.log('🔍 DEBUG updateStyleSelect: Posición:', from);
    
    // Encontrar el nodo padre (paragraph o heading)
    let depth = $pos.depth;
    let node = null;
    let nodeType = null;
    
    while (depth >= 0) {
        const currentNode = $pos.node(depth);
        if (currentNode && (currentNode.type.name === 'paragraph' || currentNode.type.name === 'heading' || currentNode.type.name === 'blockquote')) {
            node = currentNode;
            nodeType = currentNode.type.name;
            break;
        }
        depth--;
    }
    
    console.log('🔍 DEBUG updateStyleSelect: Nodo encontrado:', node);
    console.log('🔍 DEBUG updateStyleSelect: Tipo de nodo:', nodeType);
    
    if (!node) {
        console.log('🔍 DEBUG updateStyleSelect: No hay nodo - limpiando select');
        styleSelect.value = '';
        if (fontFamilySelect) fontFamilySelect.value = '';
        return;
    }
    
    const attrs = node.attrs;
    const className = attrs.class || '';
    
    console.log('🔍 DEBUG updateStyleSelect: Clase del nodo:', className);
    console.log('🔍 DEBUG updateStyleSelect: Atributos completos:', attrs);
    
    // SISTEMA DINÁMICO: Buscar estilo coincidente en las opciones del selector
    let styleValue = '';
    const availableOptions = Array.from(styleSelect.options).map(opt => opt.value);
    
    console.log('🔍 DEBUG updateStyleSelect: Opciones disponibles:', availableOptions);
    
    // Para headings, usar lógica especial
    if (nodeType === 'heading') {
        if (className.includes('style-h1')) styleValue = 'h1';
        else if (className.includes('style-h2')) styleValue = 'h2';
        else if (className.includes('style-h3')) styleValue = 'h3';
        else if (attrs.level === 1) styleValue = 'h1';
        else if (attrs.level === 2) styleValue = 'h2';
        else if (attrs.level === 3) styleValue = 'h3';
    } else if (nodeType === 'blockquote') {
        styleValue = 'blockquote';
    } else {
        // BÚSQUEDA DINÁMICA para párrafos
        console.log('🔍 DEBUG updateStyleSelect: Buscando coincidencia dinámica para clase:', className);
        
        // Buscar coincidencia exacta primero
        if (availableOptions.includes(className)) {
            styleValue = className;
            console.log('🔍 DEBUG updateStyleSelect: Coincidencia exacta encontrada:', styleValue);
        } else {
            // Buscar coincidencia parcial (clase contenida en opción)
            const matchedOption = availableOptions.find(option => {
                if (option === '') return false;
                return className.includes(option) || option.includes(className);
            });
            
            if (matchedOption) {
                styleValue = matchedOption;
                console.log('🔍 DEBUG updateStyleSelect: Coincidencia parcial encontrada:', styleValue);
            } else {
                // Si no hay coincidencia, usar 'p' como fallback
                styleValue = 'p';
                console.log('🔍 DEBUG updateStyleSelect: Sin coincidencia, usando fallback "p"');
            }
        }
    }
    
    console.log('🔍 DEBUG updateStyleSelect: StyleValue calculado:', styleValue);
    
    styleSelect.value = styleValue;
    
    console.log('🔍 DEBUG updateStyleSelect: Valor final del select:', styleSelect.value);
    console.log('🔍 DEBUG updateStyleSelect: ¿Coincide?', styleSelect.value === styleValue);
    
    // Detectar fuente del texto seleccionado
    if (fontFamilySelect) {
        const activeFontFamily = editor.getAttributes('textStyle').fontFamily;
        
        if (activeFontFamily) {
            fontFamilySelect.value = activeFontFamily;
        } else {
            // Si no hay fuente en el cursor, buscar en los marks de la posición
            const marks = $pos.marks();
            const fontFamilyMark = marks.find(mark => mark.type.name === 'textStyle' && mark.attrs.fontFamily);
            
            if (fontFamilyMark && fontFamilyMark.attrs.fontFamily) {
                fontFamilySelect.value = fontFamilyMark.attrs.fontFamily;
            }
        }
    }
}

// BACKUP: Listener directo de selección para asegurar que updateStyleSelect se ejecute
function setupSelectionListener() {
    // Esperar a que el editor esté disponible
    const checkEditor = () => {
        if (window.tiptapEditor && window.tiptapEditor.getEditor()) {
            const editor = window.tiptapEditor.getEditor();
            console.log('🔍 BACKUP: Configurando listener directo de selección');
            
            // Agregar listener directo de selección
            editor.on('selectionUpdate', ({ editor }) => {
                console.log('🔍 BACKUP: selectionUpdate detectado - llamando a updateStyleSelect');
                if (typeof updateStyleSelect === 'function') {
                    updateStyleSelect(editor);
                } else {
                    console.error('🔍 BACKUP: updateStyleSelect no está disponible');
                }
            });
            
            // También listener de transacción para cubrir más casos
            editor.on('transaction', ({ transaction }) => {
                if (transaction.docChanged || transaction.selectionSet) {
                    console.log('🔍 BACKUP: transaction detectada - verificando selección');
                    setTimeout(() => {
                        if (typeof updateStyleSelect === 'function') {
                            updateStyleSelect(editor);
                        }
                    }, 10);
                }
            });
            
            console.log('✅ BACKUP: Listeners de selección configurados');
        } else {
            console.log('🔍 BACKUP: Esperando editor disponible...');
            setTimeout(checkEditor, 100);
        }
    };
    
    checkEditor();
}

// FUNCIÓN DE DETECCIÓN SEGURA (solo lectura, sin modificar nada)
function isInPortadaBlockquote(editor) {
    if (!editor || !editor.state) return false;
    
    const { from, to } = editor.state.selection;
    let result = false;
    
    try {
        // Verificar si CUALQUIER PARTE de la selección está en blockquote
        editor.state.doc.descendants((node, pos) => {
            if (node.type.name === 'blockquote' && 
                node.attrs.class && 
                node.attrs.class.includes('portada-centered-container')) {
                
                const nodeStart = pos;
                const nodeEnd = pos + node.nodeSize;
                
                // Verificar si hay superposición
                if ((from >= nodeStart && from <= nodeEnd) || 
                    (to >= nodeStart && to <= nodeEnd) ||
                    (from <= nodeStart && to >= nodeEnd)) {
                    result = true;
                    return false; // Detener búsqueda
                }
            }
        });
    } catch (error) {
        console.error('🔍 Error en detección de blockquote:', error);
        return false;
    }
    
    return result;
}

// Event listeners
document.addEventListener('DOMContentLoaded', () => {
    console.log('🔍 Configurando toolbar personalizado');
    
    // AGREGAR MONITOREO NO INVASIVO (solo para detectar)
    setTimeout(() => {
        const styleSelect = document.getElementById('style-select');
        if (styleSelect) {
            // Agregar listener solo para LOGGING, sin modificar comportamiento
            styleSelect.addEventListener('change', (e) => {
                const value = e.target.value;
                console.log('🔍 Style change detectado:', value);
                
                if (window.tiptapEditor) {
                    const editor = window.tiptapEditor.getEditor();
                    if (editor) {
                        const inBlockquote = isInPortadaBlockquote(editor);
                        console.log('🔍 ¿Está en blockquote portada?', inBlockquote);
                        
                        if (inBlockquote) {
                            console.log('🔍 ESTÁ EN BLOCKQUOTE - sistema original podría destruirlo');
                        } else {
                            console.log('🔍 Texto normal - sistema original debería funcionar');
                        }
                    }
                }
            });
            
            console.log('🔍 Monitoreo no invasivo agregado');
        }
    }, 1000); // Dar tiempo al sistema original que cargue
    
    // NO aplicar cambios que puedan romper el sistema
    // setTimeout(overrideStyleApplication, 100);
    // setTimeout(setupSelectionListener, 200);
    
    // Configurar botones de la barra de herramientas
    const toolbar = document.getElementById('editor-toolbar');
    console.log('🔍 Buscando toolbar con id="editor-toolbar"', toolbar);
    
    // Si no encuentra el toolbar, buscar por otros métodos
    if (!toolbar) {
        console.log('⚠️ Toolbar no encontrado por ID, buscando alternativas...');
        const toolbarByClass = document.querySelector('.toolbar');
        const toolbarByRole = document.querySelector('[role="toolbar"]');
        console.log('🔍 Toolbar por clase:', toolbarByClass);
        console.log('🔍 Toolbar por role:', toolbarByRole);
    }
    
    if (toolbar) {
        console.log('✅ Toolbar encontrado, agregando event listener');
        toolbar.addEventListener('click', (e) => {
            console.log('🖱️ Click en toolbar detectado');
            const button = e.target.closest('.toolbar-btn');
            
            // Prevenir que el bundle.js también procese este evento
            if (button && button.dataset.command === 'align-page-center') {
                e.stopPropagation();
                e.stopImmediatePropagation();
                console.log('🛑 Evento detenido para evitar procesamiento duplicado');
            }
            console.log('🔍 Botón encontrado:', button);
            if (!button) {
                console.log('❌ Sin botón');
                return;
            }
            
            const command = button.dataset.command;
            console.log('🎯 Comando detectado:', command);
            
            switch (command) {
                // Centering commands removed
            }
        });
    } else {
        console.error('❌ No se encontró el toolbar');
    }
});
