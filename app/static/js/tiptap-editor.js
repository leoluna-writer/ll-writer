// Usar variables globales en lugar de imports para compatibilidad
// import { Editor, Extension, Mark } from '@tiptap/core'
// import StarterKit from '@tiptap/starter-kit'
// import Placeholder from '@tiptap/extension-placeholder'
// import TextAlign from '@tiptap/extension-text-align'
// import FontFamily from '@tiptap/extension-font-family'
// import { TextStyle } from '@tiptap/extension-text-style'
// import Image from '@tiptap/extension-image'

// Esperar a que las dependencias globales estén disponibles
function waitForTiptapDependencies() {
    return new Promise((resolve, reject) => {
        const maxWaitTime = 10000; // 10 segundos
        const checkInterval = 100; // Revisar cada 100ms
        let waitTime = 0;
        
        const checkDependencies = () => {
            waitTime += checkInterval;
            
            if (
                window.tiptapCore &&
                window.tiptapStarterKit &&
                window.tiptapExtensionPlaceholder &&
                window.tiptapExtensionTextAlign &&
                window.tiptapExtensionFontFamily &&
                window.tiptapExtensionTextStyle &&
                window.tiptapExtensionImage
            ) {
                resolve();
            } else if (waitTime >= maxWaitTime) {
                reject(new Error('Timeout waiting for Tiptap dependencies'));
            } else {
                setTimeout(checkDependencies, checkInterval);
            }
        };
        
        checkDependencies();
    });
}

// Extensión personalizada para imágenes centradas
const CenteredImage = window.tiptapCore?.Extension?.create({
    name: 'centeredImage',
    
    addOptions() {
        return {
            HTMLAttributes: {},
        }
    },
    
    group: 'block',
    content: 'image',
    isolating: true,
    
    parseHTML() {
        return [
            {
                tag: 'div[data-type="centered-image"]',
            },
        ]
    },
    
    renderHTML({ HTMLAttributes }) {
        return ['div', { 
            'data-type': 'centered-image', 
            class: 'image-centered-container',
            ...HTMLAttributes 
        }, 0]
    },
    
    addCommands() {
        return {
            centerImage: (attributes) => ({ commands, state }) => {
                // Buscar la primera imagen en el documento
                let imageNode = null;
                let imagePos = null;
                
                state.doc.descendants((node, pos) => {
                    if (node.type.name === 'image') {
                        imageNode = node;
                        imagePos = pos;
                        return false;
                    }
                    return true;
                });
                
                if (!imageNode || !imagePos) {
                    return false;
                }
                
                // Obtener atributos de la imagen
                const imageAttrs = imageNode.attrs;
                
                // Crear nodo de imagen centrada
                const centeredImageNode = state.schema.nodes.centeredImage.create(
                    { HTMLAttributes: this.options.HTMLAttributes },
                    state.schema.nodes.image.create(imageAttrs)
                );
                
                // Reemplazar la imagen con el contenedor centrado
                return commands.replaceRangeWith(
                    imagePos,
                    imagePos + imageNode.nodeSize,
                    centeredImageNode
                );
            }
        }
    }
});

let editor = null;

// Cache de snapshots HTML por capítulo para historial
// Cada capítulo tiene su propio stack de snapshots para undo/redo
const chapterHistory = {};

// Capítulo actual para el historial
let currentHistoryChapter = null;

// Índice actual en el stack de snapshots del capítulo
let currentSnapshotIndex = -1;

// Historial temporal para notas/comentarios (se limpia al cerrar modales)
const temporalHistory = {
    enabled: false,
    snapshots: [],
    currentIndex: -1,
};

// Debounce para guardar snapshots (evita guardar en cada keystroke)
let saveSnapshotTimeout = null;

// Flag para evitar guardar snapshot inmediatamente después de undo/redo
let skipNextSnapshot = false;

// Extensión Mark para comentarios
const CommentMark = window.tiptapCore?.Mark?.create({
    name: 'commentMark',
    
    addAttributes() {
        return {
            commentId: {
                default: null,
                parseHTML: element => element.getAttribute('data-comment-id'),
                renderHTML: attributes => {
                    if (!attributes.commentId) {
                        return {};
                    }
                    return {
                        'data-comment-id': attributes.commentId,
                    };
                },
            },
        };
    },
    
    parseHTML() {
        return [
            {
                tag: 'span[data-comment-id]',
            },
        ];
    },
    
    renderHTML({ HTMLAttributes }) {
        return ['span', HTMLAttributes, 0];
    },
    
    addCSS() {
        return `
            span[data-comment-id] {
                background-color: #fff3cd;
                border-bottom: 2px solid #ffc107;
                padding: 2px;
                cursor: pointer;
                transition: all 0.2s ease;
            }
            span[data-comment-id]:hover {
                background-color: #ffeb3b;
                border-bottom-width: 4px;
            }
        `;
    },
});

// Extensión Mark para efecto cinemático
const CinematicMark = window.tiptapCore?.Mark?.create({
    name: 'cinematicMark',

    addAttributes() {
        return {
            cinematic: {
                default: null,
                parseHTML: element => element.getAttribute('data-cinematic'),
                renderHTML: attributes => {
                    if (!attributes.cinematic) {
                        return {};
                    }
                    return {
                        'data-cinematic': attributes.cinematic,
                        'class': 'cinematic-text',
                    };
                },
            },
        };
    },

    parseHTML() {
        return [
            {
                tag: 'span[data-cinematic]',
            },
        ];
    },

    renderHTML({ HTMLAttributes }) {
        return ['span', HTMLAttributes, 0];
    },
});

// Extensión Span para permitir tags span con atributos personalizados
const SpanExtension = window.tiptapCore?.Mark?.create({
    name: 'span',
    
    addAttributes() {
        return {
            'data-cinematic': {
                default: null,
                parseHTML: element => element.getAttribute('data-cinematic'),
                renderHTML: attributes => {
                    if (!attributes['data-cinematic']) return {};
                    return { 'data-cinematic': attributes['data-cinematic'] };
                },
            },
            'class': {
                default: null,
                parseHTML: element => element.getAttribute('class'),
                renderHTML: attributes => {
                    if (!attributes['class']) return {};
                    return { 'class': attributes['class'] };
                },
            },
            'data-content': {
                default: null,
                parseHTML: element => element.getAttribute('data-content'),
                renderHTML: attributes => {
                    if (!attributes['data-content']) return {};
                    return { 'data-content': attributes['data-content'] };
                },
            },
        };
    },
    
    parseHTML() {
        return [
            {
                tag: 'span',
            },
        ];
    },
    
    renderHTML({ HTMLAttributes }) {
        return ['span', HTMLAttributes, 0];
    },
});

// Extensión personalizada para aplicar clases CSS a párrafos
const CustomStyle = window.tiptapCore?.Extension?.create({
    name: 'customStyle',
    
    addGlobalAttributes() {
        return [
            {
                types: ['heading', 'paragraph'],
                attributes: {
                    class: {
                        default: null,
                        parseHTML: element => element.getAttribute('class'),
                        renderHTML: attributes => {
                            if (!attributes.class) return {};
                            return { class: attributes.class };
                        },
                    },
                    'data-anim-delay': {
                        default: null,
                        parseHTML: element => element.getAttribute('data-anim-delay'),
                        renderHTML: attributes => {
                            if (!attributes['data-anim-delay']) return {};
                            return { 'data-anim-delay': attributes['data-anim-delay'] };
                        },
                    },
                    'data-anim-duration': {
                        default: null,
                        parseHTML: element => element.getAttribute('data-anim-duration'),
                        renderHTML: attributes => {
                            if (!attributes['data-anim-duration']) return {};
                            return { 'data-anim-duration': attributes['data-anim-duration'] };
                        },
                    },
                    'data-anim-name': {
                        default: null,
                        parseHTML: element => element.getAttribute('data-anim-name'),
                        renderHTML: attributes => {
                            if (!attributes['data-anim-name']) return {};
                            return { 'data-anim-name': attributes['data-anim-name'] };
                        },
                    },
                },
            },
            {
                types: ['blockquote'],
                attributes: {
                    class: {
                        default: null,
                    },
                },
            },
        ];
    },
    
    addCommands() {
        return {
            setCustomStyle: (className) => ({ commands }) => {
                return commands.updateAttributes('paragraph', { class: className })
            },
            setHeadingStyle: (level, className) => ({ commands }) => {
                return commands.toggleHeading({ level, class: className })
            },
        }
    },
})

// Inicializar editor Tiptap
async function initTiptapEditor() {
    try {
        // Esperar a que las dependencias estén disponibles
        await waitForTiptapDependencies();
        
        const editorElement = document.getElementById('editor');
        if (!editorElement) {
            console.error('Elemento #editor no encontrado');
            return;
        }

        editor = new window.tiptapCore.Editor({
        element: editorElement,
        extensions: [
            window.tiptapStarterKit.configure({
                history: false,
            }),
            // Extensión para deshabilitar atajos de teclado de undo/redo de ProseMirror
            window.tiptapCore?.Extension?.create({
                name: 'disableUndoRedo',
                addKeyboardShortcuts() {
                    return {
                        'Mod-z': () => {
                            window.tiptapEditor.customUndo();
                            return true;
                        },
                        'Mod-y': () => {
                            window.tiptapEditor.customRedo();
                            return true;
                        },
                        'Mod-Shift-z': () => {
                            window.tiptapEditor.customRedo();
                            return true;
                        },
                    };
                },
            }),
            window.tiptapExtensionTextStyle,
            CommentMark,
            CinematicMark,
            SpanExtension,
            window.tiptapExtensionTextAlign.configure({
                types: ['heading', 'paragraph'],
            }),
            window.tiptapExtensionPlaceholder.configure({
                placeholder: 'Escribe tu historia aquí...',
            }),
            window.tiptapExtensionFontFamily.configure({
                types: ['textStyle'],
            }),
            window.tiptapExtensionImage.configure({
                inline: true,
                allowBase64: true,
                HTMLAttributes: {
                    class: 'editor-image',
                },
            }),
            CenteredImage,
            CustomStyle,
        ],
        content: '',
        autofocus: true,
        editorProps: {
            attributes: {
                style: 'font-family: "Baskervville", Georgia, serif; font-size: 16px;',
            },
        },
        onUpdate: ({ editor }) => {
            // Debounce el guardado de snapshots para evitar guardar en cada keystroke
            clearTimeout(saveSnapshotTimeout);
            saveSnapshotTimeout = setTimeout(() => {
                // Guardar snapshot en el historial correspondiente
                if (temporalHistory.enabled) {
                    // Historial temporal para notas/comentarios
                    const currentHTML = editor.getHTML();
                    if (temporalHistory.snapshots.length === 0 || 
                        temporalHistory.snapshots[temporalHistory.snapshots.length - 1] !== currentHTML) {
                        // Si estamos en medio del stack, descartar snapshots después del índice actual
                        if (temporalHistory.currentIndex < temporalHistory.snapshots.length - 1) {
                            temporalHistory.snapshots = temporalHistory.snapshots.slice(0, temporalHistory.currentIndex + 1);
                        }
                        temporalHistory.snapshots.push(currentHTML);
                        temporalHistory.currentIndex = temporalHistory.snapshots.length - 1;
                    }
                } else if (currentHistoryChapter) {
                    // Historial de capítulo
                    saveChapterSnapshot(currentHistoryChapter);
                }
            }, 500);
            
            // Notificar cambios para auto-save
            if (window.estadoGlobal) {
                window.estadoGlobal.tiptapEditor = editor;
                if (window.verificarModificaciones) {
                    window.verificarModificaciones();
                }
                if (window.programarGuardadoAuto) {
                    window.programarGuardadoAuto();
                } else if (window.guardarCapitulo) {
                    window.guardarCapitulo();
                }
            }
            // Actualizar contador de palabras
            if (window.actualizarContadorPalabras) {
                window.actualizarContadorPalabras();
            }
        },
        onSelectionUpdate: ({ editor }) => {
            // Actualizar select de estilos según el nodo seleccionado
            updateStyleSelect(editor);
        },
    });

    console.log('Editor Tiptap inicializado');
    return editor;
    } catch (error) {
        console.error('Error al inicializar el editor Tiptap:', error);
        return null;
    }
}

// Obtener contenido HTML del editor
function obtenerContenido() {
    if (!editor) {
        console.warn('Editor Tiptap no está inicializado');
        return '';
    }
    
    const content = editor.getHTML();
    console.log('Contenido obtenido de Tiptap');
    return content;
}

// Establecer contenido HTML en el editor
function establecerContenido(html, chapterId) {
    if (!editor) {
        console.warn('Editor Tiptap no está inicializado');
        return;
    }
    
    try {
        // Si estamos en modo temporal (notas/comentarios), no guardar historial de capítulo
        if (!temporalHistory.enabled && currentHistoryChapter && currentHistoryChapter !== chapterId) {
            // Guardar snapshot actual del capítulo antes de cambiar
            saveChapterSnapshot(currentHistoryChapter);
        }
        
        // Establecer nuevo contenido
        editor.commands.setContent(html, false);
        
        // Si estamos en modo temporal, usar historial temporal
        if (temporalHistory.enabled) {
            temporalHistory.snapshots = [html];
            temporalHistory.currentIndex = 0;
            currentHistoryChapter = null;
            currentSnapshotIndex = 0;
            console.log('Contenido establecido en modo temporal, historial temporal iniciado');
        } else {
            // Modo capítulo: cargar historial del capítulo destino
            currentHistoryChapter = chapterId || null;
            if (chapterId && chapterHistory[chapterId]) {
                restoreChapterHistory(chapterId);
            } else {
                // Nuevo capítulo o sin historial previo
                chapterHistory[chapterId] = {
                    snapshots: [html],
                    currentIndex: 0,
                };
                currentSnapshotIndex = 0;
                console.log('Nuevo historial iniciado para capítulo:', chapterId);
            }
        }
        
        console.log('Contenido establecido en Tiptap, capítulo:', chapterId);
    } catch (error) {
        console.error('Error al establecer contenido:', error);
    }
}

// Guardar snapshot del estado actual del capítulo
function saveChapterSnapshot(chapterId) {
    if (!editor || !chapterId) return;
    
    // No guardar snapshot inmediatamente después de undo/redo
    if (skipNextSnapshot) {
        console.log('Snapshot saltado (skipNextSnapshot activo)');
        return;
    }
    
    try {
        const currentHTML = editor.getHTML();
        
        console.log('=== SAVE SNAPSHOT ===');
        console.log('Capítulo:', chapterId);
        console.log('Longitud HTML:', currentHTML.length);
        console.log('Primeros 100 caracteres:', currentHTML.substring(0, 100));
        
        if (!chapterHistory[chapterId]) {
            chapterHistory[chapterId] = {
                snapshots: [],
                currentIndex: -1,
            };
        }
        
        const history = chapterHistory[chapterId];
        
        // Si estamos en medio del stack, descartar snapshots después del índice actual
        if (history.currentIndex < history.snapshots.length - 1) {
            history.snapshots = history.snapshots.slice(0, history.currentIndex + 1);
        }
        
        // Agregar nuevo snapshot solo si es diferente del último
        const lastSnapshot = history.snapshots[history.snapshots.length - 1];
        if (!lastSnapshot || lastSnapshot !== currentHTML) {
            history.snapshots.push(currentHTML);
            history.currentIndex = history.snapshots.length - 1;
            
            // Actualizar también el índice global
            currentSnapshotIndex = history.currentIndex;
            
            // Limitar a 50 snapshots para no consumir demasiada memoria
            if (history.snapshots.length > 50) {
                history.snapshots.shift();
                history.currentIndex--;
                currentSnapshotIndex = history.currentIndex;
            }
            
            console.log('Snapshot guardado. Total snapshots:', history.snapshots.length, 'Índice:', history.currentIndex);
        } else {
            console.log('Snapshot duplicado, no se guardó');
        }
    } catch (error) {
        console.error('Error al guardar snapshot:', error);
    }
}

// Restaurar historial del capítulo
function restoreChapterHistory(chapterId) {
    if (!chapterId || !chapterHistory[chapterId]) return;
    
    const history = chapterHistory[chapterId];
    // Usar el índice guardado o el último snapshot si no existe
    currentSnapshotIndex = history.currentIndex >= 0 ? history.currentIndex : history.snapshots.length - 1;
    
    console.log('Historial restaurado para capítulo:', chapterId, 'snapshots:', history.snapshots.length, 'índice:', currentSnapshotIndex);
}

// Undo personalizado usando snapshots
function customUndo() {
    console.log('=== UNDO ===');
    console.log('temporalHistory.enabled:', temporalHistory.enabled);
    console.log('currentHistoryChapter:', currentHistoryChapter);
    console.log('currentSnapshotIndex:', currentSnapshotIndex);
    
    let undoExecuted = false;
    
    if (temporalHistory.enabled) {
        // Undo en modo temporal
        console.log('Undo en modo temporal');
        console.log('temporalHistory.currentIndex:', temporalHistory.currentIndex);
        console.log('temporalHistory.snapshots.length:', temporalHistory.snapshots.length);
        if (temporalHistory.currentIndex > 0) {
            temporalHistory.currentIndex--;
            const snapshot = temporalHistory.snapshots[temporalHistory.currentIndex];
            console.log('Restaurando snapshot temporal. Longitud:', snapshot.length);
            console.log('Primeros 100 caracteres:', snapshot.substring(0, 100));
            editor.commands.setContent(snapshot, false);
            console.log('Undo temporal ejecutado, nuevo índice:', temporalHistory.currentIndex);
            undoExecuted = true;
        } else {
            console.log('No hay más snapshots temporales para deshacer');
        }
    } else if (currentHistoryChapter && chapterHistory[currentHistoryChapter]) {
        // Undo en modo capítulo
        console.log('Undo en modo capítulo:', currentHistoryChapter);
        const history = chapterHistory[currentHistoryChapter];
        console.log('Snapshots disponibles:', history.snapshots.length);
        console.log('Índice actual:', currentSnapshotIndex);
        if (currentSnapshotIndex > 0) {
            currentSnapshotIndex--;
            history.currentIndex = currentSnapshotIndex;
            const snapshot = history.snapshots[currentSnapshotIndex];
            console.log('Restaurando snapshot del capítulo. Longitud:', snapshot.length);
            console.log('Primeros 100 caracteres:', snapshot.substring(0, 100));
            editor.commands.setContent(snapshot, false);
            console.log('Undo capítulo ejecutado, nuevo índice:', currentSnapshotIndex);
            undoExecuted = true;
        } else {
            console.log('No hay más snapshots de capítulo para deshacer');
        }
    } else {
        console.log('No hay historial disponible para undo');
        console.log('chapterHistory keys:', Object.keys(chapterHistory));
    }
    
    // Evitar guardar snapshot inmediatamente después de undo/redo
    if (undoExecuted) {
        skipNextSnapshot = true;
        setTimeout(() => { skipNextSnapshot = false; }, 1000);
    }
}

// Redo personalizado usando snapshots
function customRedo() {
    let redoExecuted = false;
    
    if (temporalHistory.enabled) {
        // Redo en modo temporal
        if (temporalHistory.currentIndex < temporalHistory.snapshots.length - 1) {
            temporalHistory.currentIndex++;
            editor.commands.setContent(temporalHistory.snapshots[temporalHistory.currentIndex], false);
            redoExecuted = true;
        }
    } else if (currentHistoryChapter && chapterHistory[currentHistoryChapter]) {
        // Redo en modo capítulo
        const history = chapterHistory[currentHistoryChapter];
        if (currentSnapshotIndex < history.snapshots.length - 1) {
            currentSnapshotIndex++;
            history.currentIndex = currentSnapshotIndex;
            editor.commands.setContent(history.snapshots[currentSnapshotIndex], false);
            redoExecuted = true;
        }
    }
    
    // Evitar guardar snapshot inmediatamente después de undo/redo
    if (redoExecuted) {
        skipNextSnapshot = true;
        setTimeout(() => { skipNextSnapshot = false; }, 1000);
    }
}

// Habilitar historial temporal (para notas/comentarios)
function enableTemporalHistory() {
    temporalHistory.enabled = true;
    temporalHistory.snapshots = [];
    temporalHistory.currentIndex = -1;
    console.log('Historial temporal habilitado');
}

// Deshabilitar historial temporal (al cerrar modal)
function disableTemporalHistory() {
    temporalHistory.enabled = false;
}

// Restaurar capítulo actual (usado al cerrar modales temporales)
function restoreCurrentChapter() {
if (!currentHistoryChapter || !chapterHistory[currentHistoryChapter]) {
    console.warn('No hay capítulo actual para restaurar');
    return;
}

const history = chapterHistory[currentHistoryChapter];
const lastSnapshot = history.snapshots[history.currentIndex];

if (lastSnapshot) {
    editor.commands.setContent(lastSnapshot, false);
    currentSnapshotIndex = history.currentIndex;
    console.log('Capítulo restaurado:', currentHistoryChapter, 'índice:', currentSnapshotIndex);
}
}

// Limpiar todos los historiales de capítulos
function clearAllHistory() {
console.log('=== LIMPIANDO TODOS LOS HISTORIALES ===');
console.log('Historiales antes:', Object.keys(chapterHistory));

// Limpiar objeto de historiales
for (const key in chapterHistory) {
    delete chapterHistory[key];
}

// Resetear índices
currentHistoryChapter = null;
currentSnapshotIndex = -1;

// Limpiar historial temporal
temporalHistory.enabled = false;
temporalHistory.snapshots = [];
temporalHistory.currentIndex = -1;

console.log('Historiales después:', Object.keys(chapterHistory));
console.log('Historiales limpiados completamente');
}

// Obtener conteo de palabras
function obtenerConteoPalabras() {
    if (!editor) return 0;
    const text = editor.getText();
    return text.trim().split(/\s+/).filter(w => w.length > 0).length;
}

// Exportar funciones para usar desde otros archivos
window.tiptapEditor = {
    init: initTiptapEditor,
    getContent: obtenerContenido,
    setContent: establecerContenido,
    saveChapterSnapshot,
    restoreChapterHistory,
    restoreCurrentChapter,
    clearAllHistory,
    enableTemporalHistory,
    disableTemporalHistory,
    customUndo,
    customRedo,
    getWordCount: obtenerConteoPalabras,
    getEditor: () => editor,
    setEditable: (editable) => editor?.setEditable(editable),
    toggleBold: () => editor?.chain().focus().toggleBold().run(),
    toggleItalic: () => editor?.chain().focus().toggleItalic().run(),
    undo: customUndo,
    redo: customRedo,
    enableTemporalHistory: enableTemporalHistory,
    disableTemporalHistory: disableTemporalHistory,
    restoreCurrentChapter: restoreCurrentChapter,
    saveSnapshot: () => saveChapterSnapshot(currentHistoryChapter),
};

// Función para actualizar el select de estilos según el nodo seleccionado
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
    
    // Mapear clases a valores del select
    let styleValue = '';
    
    if (nodeType === 'heading') {
        if (className.includes('style-h1')) styleValue = 'h1';
        else if (className.includes('style-h2')) styleValue = 'h2';
        else if (className.includes('style-h3')) styleValue = 'h3';
        else if (attrs.level === 1) styleValue = 'h1';
        else if (attrs.level === 2) styleValue = 'h2';
        else if (attrs.level === 3) styleValue = 'h3';
    } else if (nodeType === 'paragraph') {
        if (className.includes('style-p1')) styleValue = 'p1';
        else if (className.includes('style-p2')) styleValue = 'p2';
        else if (className.includes('style-p3')) styleValue = 'p3';
        else if (className.includes('style-p4')) styleValue = 'p4';
        else if (className.includes('style-quote')) styleValue = 'blockquote';
        else if (className.includes('style-caption')) styleValue = 'caption';
        // Soporte para clases de portada
        else if (className.includes('portada')) {
            console.log('🔍 DEBUG updateStyleSelect: Detectada clase portada');
            styleValue = 'portada';
        }
        else if (className.includes('portada2')) {
            console.log('🔍 DEBUG updateStyleSelect: Detectada clase portada2');
            styleValue = 'portada';
        }
        else if (className.includes('portada3')) {
            console.log('🔍 DEBUG updateStyleSelect: Detectada clase portada3');
            styleValue = 'portada';
        }
        else styleValue = 'p';
    } else if (nodeType === 'blockquote') {
        styleValue = 'blockquote';
    }
    
    console.log('🔍 DEBUG updateStyleSelect: StyleValue calculado:', styleValue);
    console.log('🔍 DEBUG updateStyleSelect: Opciones disponibles en select:', Array.from(styleSelect.options).map(opt => opt.value));
    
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
            } else {
                fontFamilySelect.value = '';
            }
        }
    }
}

// Menú contextual para insertar em dash
function setupContextMenu() {
    const editorElement = document.getElementById('editor');
    console.log('Setting up context menu, editor element:', editorElement);
    if (editorElement) {
        editorElement.addEventListener('contextmenu', (e) => {
            console.log('Contextmenu event triggered');
            e.preventDefault();

            // Verificar el modo del editor usando el estado global
            const modoEditor = window.estadoGlobal?.modoEditor || 'edicion';
            console.log('Modo editor global:', modoEditor);
            
            // Si estamos en modo visualización, no mostrar el menú contextual
            if (modoEditor === 'visualizacion') {
                console.log('Modo visualización detectado, omitiendo menú contextual');
                return;
            }

            // Cerrar menú existente
            const existingMenu = document.getElementById('tiptap-context-menu');
            if (existingMenu) existingMenu.remove();

            // Crear menú contextual
            const menu = document.createElement('div');
            menu.id = 'tiptap-context-menu';
            menu.style.cssText = `
                position: fixed;
                background: white;
                border: 1px solid #ddd;
                border-radius: 4px;
                box-shadow: 0 2px 10px rgba(0,0,0,0.1);
                z-index: 1000;
                min-width: 150px;
            `;

            const menuItem = document.createElement('div');
            menuItem.textContent = 'Insertar em dash (—)';
            menuItem.style.cssText = `
                padding: 8px 12px;
                cursor: pointer;
                font-size: 14px;
                color: #333;
            `;
            menuItem.addEventListener('mouseenter', () => {
                menuItem.style.background = '#f0f0f0';
            });
            menuItem.addEventListener('mouseleave', () => {
                menuItem.style.background = 'white';
            });
            menuItem.addEventListener('click', () => {
                if (editor) {
                    editor.chain().focus().insertContent('—').run();
                }
                menu.remove();
            });

            menu.appendChild(menuItem);
            document.body.appendChild(menu);
            console.log('Menu appended to body');

            // Posicionar menú
            const x = e.clientX;
            const y = e.clientY;
            menu.style.left = x + 'px';
            menu.style.top = y + 'px';

            // Cerrar menú al hacer clic fuera
            const closeMenu = (e) => {
                if (!menu.contains(e.target)) {
                    menu.remove();
                    document.removeEventListener('click', closeMenu);
                }
            };
            setTimeout(() => {
                document.addEventListener('click', closeMenu);
            }, 0);
        });
    }
}

// Event listeners
document.addEventListener('DOMContentLoaded', () => {
    initTiptapEditor();
    setupContextMenu();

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
            console.log('🔍 Botón encontrado:', button);
            if (!button || !editor) {
                console.log('❌ Sin botón o sin editor');
                return;
            }
            
            const command = button.dataset.command;
            console.log('🎯 Comando detectado:', command);
            
            switch (command) {
                case 'bold':
                    editor.chain().focus().toggleBold().run();
                    break;
                case 'italic':
                    editor.chain().focus().toggleItalic().run();
                    break;
                case 'underline':
                    editor.chain().focus().toggleUnderline().run();
                    break;
                case 'undo':
                    editor.chain().focus().undo().run();
                    break;
                case 'redo':
                    editor.chain().focus().redo().run();
                    break;
                case 'align-left':
                    editor.chain().focus().setTextAlign('left').run();
                    break;
                case 'align-center':
                    editor.chain().focus().setTextAlign('center').run();
                    break;
                case 'align-right':
                    editor.chain().focus().setTextAlign('right').run();
                    break;
                case 'align-justify':
                    editor.chain().focus().setTextAlign('justify').run();
                    break;
                case 'align-page-center':
                    console.log('🎯 Botón centrar página presionado');
                    // Usar comandos Tiptap estándar + padding dinámico para centrado vertical real
                    editor.chain()
                        .focus()
                        .setParagraph()                    // Asegurar bloque
                        .setTextAlign('center')             // Centrar horizontal con Tiptap
                        .updateAttributes('paragraph', {       // Estilos Kindle-compatibles
                            style: 'text-align: center !important; page-break-inside: avoid !important;'
                        })
                        .run();
                    
                    // Aplicar padding dinámico para centrado vertical
                    setTimeout(() => {
                        centrarVerticalmenteEnPagina();
                    }, 100);
                    break;
                case 'indent':
                    editor.chain().focus().setParagraph().run();
                    editor.chain().focus().updateAttributes('paragraph', { class: 'style-p1' }).run();
                    break;
                case 'outdent':
                    editor.chain().focus().setParagraph().run();
                    editor.chain().focus().updateAttributes('paragraph', { class: 'style-p2' }).run();
                    break;
                case 'clear-format':
                    editor.chain().focus()
                        .unsetAllMarks()
                        .setParagraph()
                        .setTextAlign('left')
                        .updateAttributes('paragraph', { class: null })
                        .updateAttributes('heading', { class: null })
                        .run();
                    break;
                case 'page-break':
                    editor.chain().focus().insertContent('<hr class="page-break">').run();
                    break;
                case 'divider':
                    editor.chain().focus().insertContent('<p class="divider" style="text-align: center;">***</p>').run();
                    break;
                case 'grammar-check':
                    // Llamar a la función de verificación de gramática
                    console.log('🔍 Intentando llamar checkGrammar...');
                    console.log('   typeof checkGrammar:', typeof checkGrammar);
                    console.log('   window.checkGrammar:', typeof window.checkGrammar);
                    
                    // Definir función checkGrammar si no existe
                    if (typeof checkGrammar !== 'function' && !window.checkGrammar) {
                        window.checkGrammar = function() {
                            console.log('Función checkGrammar placeholder - implementación pendiente');
                            // TODO: Implementar verificación de gramática real
                        };
                    }
                    
                    if (typeof checkGrammar === 'function') {
                        console.log('✅ Llamando checkGrammar (local)');
                        checkGrammar();
                    } else if (window.checkGrammar) {
                        console.log('✅ Llamando window.checkGrammar');
                        window.checkGrammar();
                    } else {
                        console.log('❌ checkGrammar no encontrada');
                    }
                    break;
            }
        });
        
        // Configurar select de estilos
        const styleSelect = document.getElementById('style-select');
        if (styleSelect) {
            // Remover cualquier manejador existente para evitar duplicados
            styleSelect.removeEventListener('change', handleStyleChange);
            
            // Agregar nuestro manejador
            styleSelect.addEventListener('change', handleStyleChange);
            
            // También agregar un manejador directo como fallback
            styleSelect.onchange = handleStyleChange;
        }
        
        // Función manejadora de estilos
        function handleStyleChange(e) {
            const value = e.target.value;
            console.log(`Style-select change triggered. Value: "${value}". Type: ${typeof value}`);
            if (!editor) return;
            
            // Primero limpiar cualquier formato existente
            editor.chain().focus().unsetAllMarks().run();
            editor.chain().focus().setParagraph().run();
            
            switch (value) {
                    case 'h1':
                        editor.chain().focus().toggleHeading({ level: 1 }).run();
                        editor.chain().focus().updateAttributes('heading', { class: 'style-h1' }).run();
                        break;
                    case 'h2':
                        editor.chain().focus().toggleHeading({ level: 2 }).run();
                        editor.chain().focus().updateAttributes('heading', { class: 'style-h2' }).run();
                        break;
                    case 'h3':
                        editor.chain().focus().toggleHeading({ level: 3 }).run();
                        editor.chain().focus().updateAttributes('heading', { class: 'style-h3' }).run();
                        break;
                    case 'p':
                        editor.chain().focus().setParagraph().run();
                        editor.chain().focus().updateAttributes('paragraph', { class: null }).run();
                        break;
                    case 'p1':
                        editor.chain().focus().setParagraph().run();
                        editor.chain().focus().updateAttributes('paragraph', { class: 'style-p1' }).run();
                        break;
                    case 'p2':
                        editor.chain().focus().setParagraph().run();
                        editor.chain().focus().updateAttributes('paragraph', { class: 'style-p2' }).run();
                        break;
                    case 'p3':
                        editor.chain().focus().setParagraph().run();
                        editor.chain().focus().updateAttributes('paragraph', { class: 'style-p3' }).run();
                        break;
                    case 'p4':
                        editor.chain().focus().setParagraph().run();
                        editor.chain().focus().updateAttributes('paragraph', { class: 'style-p4' }).run();
                        break;
                    case 'blockquote':
                        editor.chain().focus().toggleBlockquote().run();
                        editor.chain().focus().updateAttributes('blockquote', { class: 'style-quote' }).run();
                        break;
                    case 'caption':
                        editor.chain().focus().setParagraph().run();
                        editor.chain().focus().updateAttributes('paragraph', { class: 'style-caption' }).run();
                        break;
                    default:
                        // Manejar estilos personalizados (como "portada")
                        console.log(`Aplicando estilo personalizado: ${value}`);
                        try {
                            // Verificar si estamos dentro de un blockquote portada-centered-container
                            const { from, to } = editor.state.selection;
                            const doc = editor.state.doc;
                            
                            let isInPortadaBlockquote = false;
                            
                            // Recorrer los nodos para encontrar blockquote.portada-centered-container
                            doc.descendants((node, pos) => {
                                if (node.type.name === 'blockquote' && 
                                    node.attrs.class && 
                                    node.attrs.class.includes('portada-centered-container')) {
                                    
                                    // Verificar si la selección está dentro de este blockquote
                                    if (from >= pos && to <= pos + node.nodeSize) {
                                        isInPortadaBlockquote = true;
                                        return false; // Detener búsqueda
                                    }
                                }
                            });
                            
                            if (isInPortadaBlockquote) {
                                console.log('🎯 tiptap-editor.js: Detectado blockquote portada - preservando estructura');
                                
                                // ENFOQUE NO DESTRUCTIVO: Manipular directamente el contenido del blockquote
                                try {
                                    const { from, to } = editor.state.selection;
                                    
                                    // Extraer el HTML del blockquote
                                    const blockquoteHTML = editor.view.dom.querySelector('blockquote.portada-centered-container');
                                    if (blockquoteHTML) {
                                        // Modificar directamente los párrafos dentro del blockquote
                                        const paragraphs = blockquoteHTML.querySelectorAll('p');
                                        let modified = false;
                                        
                                        paragraphs.forEach(p => {
                                            // Verificar si este párrafo está dentro de la selección
                                            const pFrom = editor.view.posAtDOM(p, 0);
                                            const pTo = pFrom + p.textContent.length;
                                            
                                            if (from <= pTo && to >= pFrom) {
                                                // Aplicar clase directamente al elemento DOM
                                                p.className = value;
                                                modified = true;
                                            }
                                        });
                                        
                                        if (modified) {
                                            console.log(`✅ Estilo ${value} aplicado directamente al DOM preservando blockquote`);
                                        } else {
                                            // Si no hay párrafos seleccionados, aplicar al primer párrafo
                                            const firstP = blockquoteHTML.querySelector('p');
                                            if (firstP) {
                                                firstP.className = value;
                                                console.log(`✅ Estilo ${value} aplicado al primer párrafo del blockquote`);
                                            }
                                        }
                                    }
                                    
                                } catch (domError) {
                                    console.error('Error en enfoque DOM para tiptap-editor.js:', domError);
                                    
                                    // Fallback: usar updateAttributes sin setParagraph
                                    try {
                                        editor.chain().focus()
                                            .updateAttributes('paragraph', { class: value })
                                            .run();
                                        console.log(`✅ Estilo ${value} aplicado con fallback preservando blockquote`);
                                    } catch (fallbackError) {
                                        console.error('Error en fallback para tiptap-editor.js:', fallbackError);
                                        throw fallbackError;
                                    }
                                }
                            } else {
                                // Aplicar como clase a párrafo normal
                                editor.chain().focus().setParagraph().run();
                                editor.chain().focus().updateAttributes('paragraph', { class: value }).run();
                                console.log(`Estilo ${value} aplicado correctamente`);
                            }
                        } catch (error) {
                            console.error(`Error al aplicar estilo ${value}:`, error);
                            // Fallback: intentar con wrapIn (solo si no estamos en blockquote)
                            try {
                                editor.chain().focus().wrapIn('div', { class: value }).run();
                                console.log(`Estilo ${value} aplicado con wrapIn (fallback)`);
                            } catch (fallbackError) {
                                console.error(`Error en fallback para estilo ${value}:`, fallbackError);
                            }
                        }
                        break;
                }
        }
        
        // Configurar select de fuente
        const fontFamilySelect = document.getElementById('font-family-select');
        if (fontFamilySelect) {
            fontFamilySelect.addEventListener('change', (e) => {
                const fontFamily = e.target.value;
                if (!editor) return;
                editor.chain().focus().setFontFamily(fontFamily).run();
            });
        }
        
        // Listener de selección para mostrar icono de comentario
        editor.on('selectionUpdate', ({ editor }) => {
            // No hacer nada si se está editando un comentario
            if (window.estadoComentario && window.estadoComentario.editando) {
                return;
            }
            
            const { from, to, empty } = editor.state.selection;
            
            if (empty || from === to) {
                // No hay selección, ocultar icono
                if (window.ocultarIconoComentario) {
                    window.ocultarIconoComentario();
                }
                return;
            }
            
            // Hay texto seleccionado
            const selectedText = editor.state.doc.textBetween(from, to, ' ');
            if (selectedText.trim().length > 0 && window.mostrarIconoComentario) {
                window.mostrarIconoComentario(editor, selectedText);
            }
        });
        
        // Listener adicional para modo visualización (editor no editable)
        document.addEventListener('selectionchange', () => {
            // Solo si el editor no es editable (modo visualización)
            if (editor.isEditable) return;
            
            console.log('selectionchange en modo visualización');
            
            // No hacer nada si se está editando un comentario
            if (window.estadoComentario && window.estadoComentario.editando) {
                return;
            }
            
            const selection = window.getSelection();
            if (!selection.rangeCount) return;
            
            const range = selection.getRangeAt(0);
            
            // Verificar si la selección está dentro del editor
            if (!editor.view.dom.contains(range.commonAncestorContainer)) {
                if (window.ocultarIconoComentario) {
                    window.ocultarIconoComentario();
                }
                return;
            }
            
            const selectedText = selection.toString().trim();
            console.log('Texto seleccionado:', selectedText);
            
            if (selectedText.length > 0 && window.mostrarIconoComentario) {
                console.log('Llamando a mostrarIconoComentario');
                window.mostrarIconoComentario(editor, selectedText);
            } else {
                if (window.ocultarIconoComentario) {
                    window.ocultarIconoComentario();
                }
            }
        });
        
        // Prevenir focus del editor mientras se edita un comentario
        editor.view.dom.addEventListener('mousedown', (e) => {
            if (window.estadoComentario && window.estadoComentario.editando) {
                e.preventDefault();
                e.stopPropagation();
                return false;
            }
        });
        
        // Atajos de teclado para undo/redo usando snapshots personalizados
        document.addEventListener('keydown', (e) => {
            if (e.ctrlKey && e.key === 'z' && !e.shiftKey) {
                e.preventDefault();
                customUndo();
            }
            if (e.ctrlKey && (e.key === 'y' || (e.shiftKey && e.key === 'z'))) {
                e.preventDefault();
                customRedo();
            }
        });
        
        // Click handler para textos comentados en el editor
        editor.view.dom.addEventListener('click', (e) => {
            // No hacer nada si se está editando un comentario
            if (window.estadoComentario && window.estadoComentario.editando) {
                e.preventDefault();
                return false;
            }
            
            const target = e.target.closest('[data-comment-id]');
            if (target) {
                const commentId = target.getAttribute('data-comment-id');
                if (window.irAComentarioEnPanel) {
                    window.irAComentarioEnPanel(commentId);
                }
            }
        });
    }
});

// Función para centrar verticalmente en la página usando padding dinámico
function centrarVerticalmenteEnPagina() {
    console.log('🎯 centrarVerticalmenteEnPagina() llamada');
    
    // Buscar el contenedor del editor (ProseMirror)
    const editor = document.querySelector('.ProseMirror');
    if (!editor) {
        console.warn('⚠️ No se encontró el editor .ProseMirror');
        return;
    }
    
    // Buscar el contenedor principal del editor
    const container = editor.closest('.editor-container') || 
                     editor.closest('.tiptap-editor-container') ||
                     editor.parentElement;
    
    if (!container) {
        console.warn('⚠️ No se encontró el contenedor del editor');
        return;
    }
    
    // Obtener dimensiones
    const contenidoHeight = editor.scrollHeight;
    const containerHeight = container.clientHeight || window.innerHeight * 0.8; // Fallback si no hay altura definida
    
    console.log(`📏 Altura contenido: ${contenidoHeight}px, Altura contenedor: ${containerHeight}px`);
    
    // Calcular padding necesario para centrar verticalmente
    const paddingNeeded = Math.max(0, (containerHeight - contenidoHeight) / 2);
    
    console.log(`🎯 Padding calculado: ${paddingNeeded}px`);
    
    // Aplicar padding dinámico
    editor.style.paddingTop = `${paddingNeeded}px`;
    editor.style.paddingBottom = `${paddingNeeded}px`;
    
    // Guardar el padding original para poder restaurarlo después
    if (!editor.dataset.originalPaddingTop) {
        editor.dataset.originalPaddingTop = editor.style.paddingTop || '0';
        editor.dataset.originalPaddingBottom = editor.style.paddingBottom || '0';
    }
    
    console.log('✅ Centrado vertical aplicado');
}

// Función para restaurar el padding original (útil cuando se deselecciona el centrado)
function restaurarPaddingOriginal() {
    const editor = document.querySelector('.ProseMirror');
    if (editor && editor.dataset.originalPaddingTop) {
        editor.style.paddingTop = editor.dataset.originalPaddingTop;
        editor.style.paddingBottom = editor.dataset.originalPaddingBottom;
        console.log('🔄 Padding original restaurado');
    }
}
    
    
