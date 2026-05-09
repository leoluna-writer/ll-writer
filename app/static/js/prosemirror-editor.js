// ProseMirror Editor - LL Writer
// Importar módulos desde CDN (esm.sh) con versiones compatibles
// Usar versiones que dependen de prosemirror-model@1.19.4
import { EditorState, Plugin } from 'https://esm.sh/prosemirror-state@1.4.3?deps=prosemirror-model@1.19.4';
import { EditorView } from 'https://esm.sh/prosemirror-view@1.33.1?deps=prosemirror-model@1.19.4';
import { Schema, DOMParser, DOMSerializer } from 'https://esm.sh/prosemirror-model@1.19.4';
import { schema } from 'https://esm.sh/prosemirror-schema-basic@1.2.2?deps=prosemirror-model@1.19.4';
import { addListNodes } from 'https://esm.sh/prosemirror-schema-list@1.3.0?deps=prosemirror-model@1.19.4';
import { keymap } from 'https://esm.sh/prosemirror-keymap@1.2.2?deps=prosemirror-model@1.19.4';
import { history, undo, redo } from 'https://esm.sh/prosemirror-history@1.4.0?deps=prosemirror-model@1.19.4';
import { baseKeymap, toggleMark, setBlockType, wrapIn } from 'https://esm.sh/prosemirror-commands@1.5.2?deps=prosemirror-model@1.19.4';
import { inputRules, wrappingInputRule, textblockTypeInputRule, InputRule } from 'https://esm.sh/prosemirror-inputrules@1.4.0?deps=prosemirror-model@1.19.4';

// Schema extendido con listas
const mySchema = new Schema({
    nodes: addListNodes(schema.spec.nodes, "paragraph block*", "block"),
    marks: schema.spec.marks
});

// Variable global para la vista del editor
let editorView = null;

// Estado de paginación
let paginationEnabled = localStorage.getItem('prosemirror-pagination') === 'true';

// Configuración básica de plugins sin exampleSetup para evitar conflictos
function buildPlugins() {
    const plugins = [
        history(),
        keymap(baseKeymap),
        keymap({
            "Mod-z": undo,
            "Mod-y": redo,
            "Mod-Shift-z": redo,
            "Mod-b": toggleMark(mySchema.marks.strong),
            "Mod-i": toggleMark(mySchema.marks.em),
            "Mod-u": toggleMark(mySchema.marks.underline || mySchema.marks.em)
        })
    ];
    return plugins;
}

// Input rules para saltos de línea y formateo básico
function buildInputRules() {
    const rules = [];
    // Regla para convertir "1. " en lista ordenada
    // Regla para convertir "- " en lista no ordenada
    // Regla para convertir "> " en blockquote
    return inputRules({ rules });
}

// Inicializar editor
function inicializarEditor() {
    const startDoc = DOMParser.fromSchema(mySchema).parse(document.createElement('div'));
    
    editorView = new EditorView(document.querySelector('#editor'), {
        state: EditorState.create({
            doc: startDoc,
            plugins: buildPlugins()
        }),
        dispatchTransaction(transaction) {
            const newState = editorView.state.apply(transaction);
            editorView.updateState(newState);
            
            // Notificar a editor.js que hubo cambios
            if (transaction.docChanged && window.estadoGlobal) {
                window.estadoGlobal.prosemirrorView = editorView;
                // Trigger auto-save desde editor.js
                if (window.guardarCapitulo) {
                    window.guardarCapitulo();
                }
            }
        }
    });
    
    // Hacer accesible globalmente
    if (window.estadoGlobal) {
        window.estadoGlobal.prosemirrorView = editorView;
    }
    
    console.log('Editor ProseMirror inicializado');
}

// Obtener contenido HTML del editor
function obtenerContenido() {
    // Si la paginación está activa, obtener contenido de las páginas
    if (paginationEnabled) {
        const pagesContainer = document.getElementById('pages-container');
        if (pagesContainer) {
            const pages = pagesContainer.querySelectorAll('.page-content');
            let content = '';
            pages.forEach(page => {
                content += page.innerHTML;
            });
            console.log('Contenido obtenido de páginas paginadas');
            return content;
        }
    }
    
    // Si no hay paginación, obtener contenido de ProseMirror
    if (!editorView) {
        console.warn('EditorView no está inicializado');
        return '';
    }
    
    const content = editorView.dom.innerHTML;
    console.log('Contenido obtenido de ProseMirror');
    return content;
}

// Establecer contenido HTML en el editor
function establecerContenido(html) {
    if (!editorView) {
        console.warn('EditorView no está inicializado');
        return;
    }
    
    try {
        // Si la paginación está activada, desactivarla temporalmente
        if (paginationEnabled) {
            paginationEnabled = false;
            localStorage.setItem('prosemirror-pagination', false);
            updatePaginationButtonStyle();
            
            // Restaurar el DOM del editor
            const editor = document.getElementById('editor');
            const pagesContainer = document.getElementById('pages-container');
            if (pagesContainer) {
                const pages = pagesContainer.querySelectorAll('.page-content');
                let content = '';
                pages.forEach(page => {
                    content += page.innerHTML;
                });
                editor.innerHTML = content;
            }
            
            // Restaurar estilos normales
            editor.style.cssText = `
                flex: 1;
                padding: 40px 50px;
                font-family: 'Linux Libertine O', 'Linux Libertine', serif;
                font-size: 12pt;
                line-height: 1.6;
                overflow-y: auto;
                min-height: 0;
                width: 100%;
                background: white;
            `;
        }
        
        const div = document.createElement('div');
        div.innerHTML = html || '<p></p>';
        const doc = DOMParser.fromSchema(mySchema).parse(div);
        
        const newState = EditorState.create({
            doc: doc,
            plugins: buildPlugins()
        });
        
        editorView.updateState(newState);
        console.log('Contenido establecido en ProseMirror');
    } catch (error) {
        console.error('Error al establecer contenido:', error);
    }
}

// Obtener conteo de palabras
function obtenerConteoPalabras() {
    if (!editorView) return 0;
    const text = editorView.state.doc.textBetween(0, editorView.state.doc.content.size, ' ');
    return text.trim().split(/\s+/).filter(w => w.length > 0).length;
}

// Event listeners
document.addEventListener('DOMContentLoaded', () => {
    inicializarEditor();
    
    // Configurar botones de la barra de herramientas
    const toolbar = document.getElementById('editor-toolbar');
    if (toolbar) {
        toolbar.addEventListener('click', (e) => {
            const button = e.target.closest('.toolbar-btn');
            if (!button || !editorView) return;
            
            const command = button.dataset.command;
            const { state, dispatch } = editorView;
            
            switch (command) {
                case 'bold':
                    toggleMark(mySchema.marks.strong)(state, dispatch);
                    editorView.focus();
                    break;
                case 'italic':
                    toggleMark(mySchema.marks.em)(state, dispatch);
                    editorView.focus();
                    break;
                case 'underline':
                    if (mySchema.marks.underline) {
                        toggleMark(mySchema.marks.underline)(state, dispatch);
                    } else {
                        toggleMark(mySchema.marks.em)(state, dispatch);
                    }
                    editorView.focus();
                    break;
                case 'undo':
                    undo(state, dispatch);
                    editorView.focus();
                    break;
                case 'redo':
                    redo(state, dispatch);
                    editorView.focus();
                    break;
            }
        });
    }
    
    // Configurar toggle de paginación
    const togglePaginationBtn = document.getElementById('toggle-pagination');
    if (togglePaginationBtn) {
        // Aplicar estilo inicial al botón
        updatePaginationButtonStyle();
        
        // No aplicar estado inicial inmediatamente, esperar a que el contenido cargue
        // Si la paginación está activada, aplicarla después de un pequeño retraso
        if (paginationEnabled) {
            setTimeout(() => {
                applyPaginationStyles();
            }, 500);
        }
        
        togglePaginationBtn.addEventListener('click', () => {
            paginationEnabled = !paginationEnabled;
            localStorage.setItem('prosemirror-pagination', paginationEnabled);
            updatePaginationButtonStyle();
            applyPaginationStyles();
            console.log('Paginación:', paginationEnabled ? 'activada' : 'desactivada');
        });
    }
});

// Actualizar estilo del botón de paginación
function updatePaginationButtonStyle() {
    const togglePaginationBtn = document.getElementById('toggle-pagination');
    if (!togglePaginationBtn) return;
    
    if (paginationEnabled) {
        togglePaginationBtn.style.cssText = `
            background-color: #4CAF50;
            color: white;
            border: 2px solid #4CAF50;
        `;
        togglePaginationBtn.title = 'Desactivar paginación';
    } else {
        togglePaginationBtn.style.cssText = `
            background-color: transparent;
            color: inherit;
            border: 1px solid #ccc;
        `;
        togglePaginationBtn.title = 'Activar paginación';
    }
}

// Aplicar estilos de paginación
function applyPaginationStyles() {
    const editor = document.getElementById('editor');
    if (!editor) return;
    
    if (paginationEnabled) {
        // Activar paginación con múltiples páginas editables
        editor.style.cssText = `
            flex: 1;
            padding: 0;
            font-family: 'Linux Libertine O', 'Linux Libertine', serif;
            font-size: 12pt;
            line-height: 1.6;
            overflow-y: auto;
            min-height: 0;
            width: 100%;
            background: #e8e8e0;
        `;
        
        // Obtener contenido del editor ProseMirror
        let currentContent = '';
        if (window.prosemirrorEditor) {
            currentContent = window.prosemirrorEditor.obtenerContenido();
        } else {
            currentContent = editor.innerHTML;
        }
        
        console.log('Contenido obtenido para paginación:', currentContent ? currentContent.substring(0, 100) + '...' : 'vacío');
        
        // Ocultar el editor ProseMirror original
        const prosemirrorContainer = editor.querySelector('.ProseMirror');
        if (prosemirrorContainer) {
            prosemirrorContainer.style.display = 'none';
        }
        
        // Limpiar editor y crear contenedor de páginas
        editor.innerHTML = '';
        
        const pagesContainer = document.createElement('div');
        pagesContainer.id = 'pages-container';
        pagesContainer.style.cssText = `
            display: flex;
            flex-direction: column;
            gap: 20px;
            padding: 20px;
            align-items: center;
        `;
        
        editor.appendChild(pagesContainer);
        
        // Distribuir contenido automáticamente entre páginas
        distributeContentAcrossPages(pagesContainer, currentContent);
        
        // Configurar listeners para actualización en tiempo real
        setupPaginationListeners();
    } else {
        // Restaurar contenido sin paginación
        const pagesContainer = document.getElementById('pages-container');
        let content = '';
        
        if (pagesContainer) {
            const pages = pagesContainer.querySelectorAll('.page-content');
            pages.forEach(page => {
                content += page.innerHTML;
            });
        }
        
        // Limpiar completamente el editor
        editor.innerHTML = '';
        
        // Volver a estilo normal
        editor.style.cssText = `
            flex: 1;
            padding: 40px 50px;
            font-family: 'Linux Libertine O', 'Linux Libertine', serif;
            font-size: 12pt;
            line-height: 1.6;
            overflow-y: auto;
            min-height: 0;
            width: 100%;
            background: white;
        `;
        
        // Restaurar el contenido en ProseMirror
        if (window.prosemirrorEditor && content) {
            window.prosemirrorEditor.establecerContenido(content);
        }
        
        // Mostrar nuevamente el contenedor de ProseMirror
        const prosemirrorContainer = editor.querySelector('.ProseMirror');
        if (prosemirrorContainer) {
            prosemirrorContainer.style.display = '';
        }
    }
}

// Distribuir contenido automáticamente entre páginas
function distributeContentAcrossPages(container, htmlContent) {
    console.log('Iniciando distribución de contenido...');
    
    // Calcular ancho dinámico del editor
    const editor = document.getElementById('editor');
    const editorWidth = editor ? editor.clientWidth - 40 : 800; // Restar padding del contenedor
    
    // Crear contenedor temporal para medir con los mismos estilos que page-content
    const tempContainer = document.createElement('div');
    tempContainer.style.cssText = `
        position: absolute;
        visibility: hidden;
        width: ${editorWidth}px;
        padding: 0;
        font-family: 'Linux Libertine O', 'Linux Libertine', serif;
        font-size: 12pt;
        line-height: 1.6;
    `;
    document.body.appendChild(tempContainer);
    
    // Parsear el HTML en elementos
    tempContainer.innerHTML = htmlContent;
    const elements = Array.from(tempContainer.children);
    
    // Calcular altura de una línea
    const lineElement = document.createElement('div');
    lineElement.textContent = 'Test';
    tempContainer.appendChild(lineElement);
    const lineHeight = lineElement.offsetHeight;
    tempContainer.removeChild(lineElement);
    
    // Calcular altura máxima disponible dinámicamente
    // Altura total de página (1123) - padding top (60) - padding bottom (60) - margin-top (40) - margin-bottom (40)
    // Header y footer son position: absolute, no afectan el flujo del contenido
    const maxPageHeight = 1123 - 120 - 80; // 120 = padding, 80 = margins de pageContent
    
    console.log(`Editor width: ${editorWidth}, Line height: ${lineHeight}, Max page height: ${maxPageHeight}`);
    
    let currentPage = createPage(container, '', 1);
    let currentPageContent = currentPage.querySelector('.page-content');
    let accumulatedHeight = 0; // Altura acumulada del contenido
    
    elements.forEach((element, index) => {
        // Crear clave única para el caché basada en el contenido y tipo de elemento
        const elementKey = `${element.tagName}-${element.className}-${element.textContent.substring(0, 50)}`;
        
        // Usar caché si está disponible
        let elementHeight;
        if (heightCache.has(elementKey)) {
            elementHeight = heightCache.get(elementKey);
        } else {
            // Medir altura del elemento en el contenedor temporal
            tempContainer.innerHTML = '';
            tempContainer.appendChild(element.cloneNode(true));
            elementHeight = tempContainer.scrollHeight;
            heightCache.set(elementKey, elementHeight);
        }
        
        console.log(`Elemento ${index}: altura acumulada=${accumulatedHeight}, altura elemento=${elementHeight}, total=${accumulatedHeight + elementHeight}, max=${maxPageHeight}`);
        
        // Verificar si el elemento cabe en la página actual
        if (accumulatedHeight + elementHeight > maxPageHeight && accumulatedHeight > 0) {
            // No cabe, verificar si se puede dividir
            const remainingSpace = maxPageHeight - accumulatedHeight;
            
            if (remainingSpace > 50 && elementHeight > remainingSpace) {
                // Hay suficiente espacio para dividir el elemento
                console.log(`Dividiendo elemento: espacio restante=${remainingSpace}, altura elemento=${elementHeight}`);
                const splitResult = splitElementByHeight(element, remainingSpace, tempContainer);
                
                if (splitResult.firstPart) {
                    currentPageContent.appendChild(splitResult.firstPart);
                    // Medir la altura real de la primera parte
                    tempContainer.innerHTML = '';
                    tempContainer.appendChild(splitResult.firstPart);
                    const firstPartHeight = tempContainer.scrollHeight;
                    accumulatedHeight += firstPartHeight;
                }
                
                if (splitResult.secondPart) {
                    // Crear nueva página para el resto
                    const pageNumber = container.querySelectorAll('.page').length + 1;
                    currentPage = createPage(container, '', pageNumber);
                    currentPageContent = currentPage.querySelector('.page-content');
                    accumulatedHeight = 0;
                    
                    // Medir altura del segundo parte
                    tempContainer.innerHTML = '';
                    tempContainer.appendChild(splitResult.secondPart);
                    const secondPartHeight = tempContainer.scrollHeight;
                    currentPageContent.appendChild(splitResult.secondPart);
                    accumulatedHeight += secondPartHeight;
                }
            } else {
                // No hay suficiente espacio para dividir, mover elemento completo a nueva página
                console.log('Creando nueva página');
                const pageNumber = container.querySelectorAll('.page').length + 1;
                currentPage = createPage(container, '', pageNumber);
                currentPageContent = currentPage.querySelector('.page-content');
                accumulatedHeight = 0;
                currentPageContent.appendChild(element.cloneNode(true));
                accumulatedHeight += elementHeight;
            }
        } else {
            // Cabe en la página actual
            currentPageContent.appendChild(element.cloneNode(true));
            accumulatedHeight += elementHeight;
        }
    });
    
    // Limpiar contenedor temporal
    document.body.removeChild(tempContainer);
    console.log('Distribución completada');
}

// Dividir un elemento en dos partes basándose en el espacio disponible
function splitElementByHeight(element, availableHeight, tempContainer) {
    const text = element.textContent;
    
    if (text.length <= 10) {
        return { firstPart: null, secondPart: element.cloneNode(true) };
    }
    
    // Si hay saltos de línea explícitos, usar división por líneas
    if (text.includes('\n')) {
        const lines = text.split('\n');
        let bestLineCount = 0;
        let accumulatedText = '';
        
        for (let i = 0; i < lines.length; i++) {
            const testText = accumulatedText + (i > 0 ? '\n' : '') + lines[i];
            
            const testElement = element.cloneNode(false);
            testElement.textContent = testText;
            
            // Medir altura en el contenedor temporal
            tempContainer.innerHTML = '';
            tempContainer.appendChild(testElement);
            const height = tempContainer.scrollHeight;
            
            if (height <= availableHeight) {
                bestLineCount = i + 1;
                accumulatedText = testText;
            } else {
                break;
            }
        }
        
        if (bestLineCount === 0) {
            // Ni siquiera la primera línea cabe, intentar división por caracteres
            return splitElementByCharacters(element, availableHeight, tempContainer);
        }
        
        if (bestLineCount >= lines.length) {
            return { firstPart: element.cloneNode(true), secondPart: null };
        }
        
        const firstPartText = lines.slice(0, bestLineCount).join('\n');
        const secondPartText = lines.slice(bestLineCount).join('\n');
        
        const firstPart = element.cloneNode(false);
        firstPart.textContent = firstPartText;
        
        const secondPart = element.cloneNode(false);
        secondPart.textContent = secondPartText;
        
        return { firstPart, secondPart };
    }
    
    // Si no hay saltos de línea, usar división por palabras/caracteres
    return splitElementByCharacters(element, availableHeight, tempContainer);
}

// Dividir por caracteres como fallback
function splitElementByCharacters(element, availableHeight, tempContainer) {
    const text = element.textContent;
    
    // Usar búsqueda binaria por caracteres
    let left = 0;
    let right = text.length;
    let bestSplit = 0;
    
    while (left < right) {
        const mid = Math.floor((left + right) / 2);
        const testText = text.slice(0, mid);
        
        const testElement = element.cloneNode(false);
        testElement.textContent = testText;
        
        tempContainer.innerHTML = '';
        tempContainer.appendChild(testElement);
        const height = tempContainer.scrollHeight;
        
        if (height <= availableHeight) {
            bestSplit = mid;
            left = mid + 1;
        } else {
            right = mid;
        }
    }
    
    if (bestSplit <= 0) {
        return { firstPart: null, secondPart: element.cloneNode(true) };
    }
    
    if (bestSplit >= text.length) {
        return { firstPart: element.cloneNode(true), secondPart: null };
    }
    
    // Ajustar al último espacio
    const firstPartText = text.slice(0, bestSplit);
    const lastSpaceIndex = firstPartText.lastIndexOf(' ');
    
    let finalSplit = bestSplit;
    if (lastSpaceIndex > 0) {
        finalSplit = lastSpaceIndex;
    }
    
    const firstPartFinalText = text.slice(0, finalSplit).trim();
    const secondPartFinalText = text.slice(finalSplit).trim();
    
    if (firstPartFinalText.length === 0) {
        return { firstPart: null, secondPart: element.cloneNode(true) };
    }
    
    if (secondPartFinalText.length === 0) {
        return { firstPart: element.cloneNode(true), secondPart: null };
    }
    
    const firstPart = element.cloneNode(false);
    firstPart.textContent = firstPartFinalText;
    
    const secondPart = element.cloneNode(false);
    secondPart.textContent = secondPartFinalText;
    
    return { firstPart, secondPart };
}

// Dividir elemento por palabras como fallback
function splitElementByWords(element) {
    const text = element.textContent;
    const words = text.split(/\s+/);
    
    if (words.length <= 1) {
        return { firstPart: element.cloneNode(true), secondPart: null };
    }
    
    const midPoint = Math.floor(words.length / 2);
    
    const firstPartText = words.slice(0, midPoint).join(' ');
    const secondPartText = words.slice(midPoint).join(' ');
    
    const firstPart = element.cloneNode(false);
    firstPart.textContent = firstPartText;
    
    const secondPart = element.cloneNode(false);
    secondPart.textContent = secondPartText;
    
    return { firstPart, secondPart };

// Crear una página individual
function createPage(container, content, pageNumber) {
    const editor = document.getElementById('editor');
    // Usar el mismo ancho que el editor normal (800px)
    const editorWidth = 800;
    
    const page = document.createElement('div');
    page.className = 'page';
    page.style.cssText = `
        width: ${editorWidth}px;
        min-height: 1123px;
        background: white;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
        padding: 40px 50px;
        position: relative;
        display: flex;
        flex-direction: column;
    `;
    
    // Encabezado
    const header = document.createElement('div');
    header.className = 'page-header';
    header.style.cssText = `
        position: absolute;
        top: 20px;
        left: 50px;
        right: 50px;
        padding-bottom: 10px;
        border-bottom: 1px solid #ddd;
        font-size: 10pt;
        color: #666;
        display: flex;
        justify-content: space-between;
    `;
    header.innerHTML = `<span>LL Writer</span><span>Página ${pageNumber}</span>`;
    
    // Contenido
    const pageContent = document.createElement('div');
    pageContent.className = 'page-content';
    pageContent.style.cssText = `
        flex: 1;
        margin-top: 0;
        margin-bottom: 0;
    `;
    pageContent.contentEditable = 'true';
    pageContent.spellcheck = 'false';
    pageContent.innerHTML = content;
    
    // Pie de página
    const footer = document.createElement('div');
    footer.className = 'page-footer';
    footer.style.cssText = `
        position: absolute;
        bottom: 20px;
        left: 50px;
        right: 50px;
        padding-top: 10px;
        border-top: 1px solid #ddd;
        font-size: 10pt;
        color: #666;
        text-align: center;
    `;
    footer.innerHTML = `${pageNumber}`;
    
    page.appendChild(header);
    page.appendChild(pageContent);
    page.appendChild(footer);
    container.appendChild(page);
    
    return page;
}

// Actualización en tiempo real de paginación
let paginationUpdateTimeout = null;
let heightCache = new Map(); // Caché de alturas de elementos

function setupPaginationListeners() {
    const pagesContainer = document.getElementById('pages-container');
    if (!pagesContainer) return;
    
    // Agregar listener a cada página existente
    const pages = pagesContainer.querySelectorAll('.page-content');
    pages.forEach(page => {
        // Remover listeners anteriores si existen
        page.removeEventListener('input', handlePageInput);
        page.addEventListener('input', handlePageInput);
    });
}

function handlePageInput(event) {
    // Verificar si la página actual está llena antes de repaginar
    const currentPage = event.target.closest('.page');
    if (!currentPage) return;
    
    const pageContent = currentPage.querySelector('.page-content');
    if (!pageContent) return;
    
    // Calcular altura del contenido
    const contentHeight = pageContent.scrollHeight;
    
    // Calcular altura máxima disponible dinámicamente
    // Altura total de página (1123) - padding top (60) - padding bottom (60) - margin-top (40) - margin-bottom (40)
    // Header y footer son position: absolute, no afectan el flujo del contenido
    const maxHeight = 1123 - 120 - 80; // 120 = padding, 80 = margins de pageContent
    
    console.log(`Altura contenido: ${contentHeight}, Altura máxima: ${maxHeight}`);
    
    const pagesContainer = document.getElementById('pages-container');
    if (!pagesContainer) return;
    
    // Si la página está llena, mover contenido a la siguiente
    if (contentHeight > maxHeight) {
        clearTimeout(paginationUpdateTimeout);
        paginationUpdateTimeout = setTimeout(() => {
            moveLastLineToNextPage(currentPage);
        }, 100);
    }
    // Si hay espacio disponible (al menos 2 líneas), traer contenido de la siguiente página
    else if (contentHeight < maxHeight - 52) {
        clearTimeout(paginationUpdateTimeout);
        paginationUpdateTimeout = setTimeout(() => {
            balancePages(pagesContainer, maxHeight);
        }, 100);
    }
}

function moveLastLineToNextPage(currentPage) {
    const pagesContainer = document.getElementById('pages-container');
    if (!pagesContainer) return;
    
    // Crear contenedor temporal para medir alturas
    const tempContainer = document.createElement('div');
    tempContainer.style.cssText = `
        position: absolute;
        visibility: hidden;
        width: ${currentPage.clientWidth - 100}px; // Restar padding horizontal
        font-family: 'Linux Libertine O', 'Linux Libertine', serif;
        font-size: 12pt;
        line-height: 1.6;
    `;
    document.body.appendChild(tempContainer);
    
    // Obtener todas las páginas
    const pages = Array.from(pagesContainer.querySelectorAll('.page'));
    
    // Calcular altura máxima disponible (común para todas las páginas)
    // Altura total de página (1123) - padding top (60) - padding bottom (60) - margin-top (40) - margin-bottom (40)
    // Header y footer son position: absolute, no afectan el flujo del contenido
    const maxHeight = 1123 - 120 - 80; // 120 = padding, 80 = margins de pageContent
    
    // Procesar cada página desde la actual hacia adelante
    for (let i = pages.indexOf(currentPage); i < pages.length; i++) {
        const page = pages[i];
        const pageContent = page.querySelector('.page-content');
        if (!pageContent) continue;
        
        // Si la página no está llena, continuar con la siguiente
        if (pageContent.scrollHeight <= maxHeight) continue;
        
        // Verificar si existe una página siguiente
        let nextPage;
        if (i < pages.length - 1) {
            nextPage = pages[i + 1];
        } else {
            // Crear nueva página
            const nextPageNumber = pages.length + 1;
            nextPage = createPage(pagesContainer, '', nextPageNumber);
            // Reconfigurar listeners
            setupPaginationListeners();
            // Actualizar la lista de páginas
            pages.push(nextPage);
        }
        
        const nextPageContent = nextPage.querySelector('.page-content');
        if (!nextPageContent) continue;
        
        // Mover/dividir elementos iterativamente hasta que la página deje de estar llena
        let movedCount = 0;
        while (pageContent.scrollHeight > maxHeight && pageContent.children.length > 0) {
            const children = Array.from(pageContent.children);
            const lastElement = children[children.length - 1];
            
            // Calcular espacio disponible
            const availableHeight = maxHeight - pageContent.scrollHeight + lastElement.offsetHeight;
            
            // Intentar dividir el elemento si hay espacio parcial
            if (availableHeight > 0 && lastElement.offsetHeight > availableHeight) {
                const splitResult = splitElementByHeight(lastElement, availableHeight, tempContainer);
                if (splitResult.secondPart) {
                    // Reemplazar el elemento original con la primera parte
                    pageContent.replaceChild(splitResult.firstPart, lastElement);
                    // Insertar la segunda parte al inicio de la página siguiente
                    nextPageContent.insertBefore(splitResult.secondPart, nextPageContent.firstChild);
                    movedCount++;
                    console.log('Elemento dividido entre páginas');
                } else {
                    // No se pudo dividir, mover elemento completo
                    nextPageContent.insertBefore(lastElement, nextPageContent.firstChild);
                    movedCount++;
                }
            } else {
                // Mover el último elemento al inicio de la página siguiente
                nextPageContent.insertBefore(lastElement, nextPageContent.firstChild);
                movedCount++;
            }
            
            // Límite de seguridad para evitar bucles infinitos
            if (movedCount > 20) {
                console.log('Límite de seguridad alcanzado al mover elementos');
                break;
            }
        }
        
        console.log(`Página ${i + 1}: movidos/divididos ${movedCount} elementos a la página siguiente`);
    }
    
    // Limpiar contenedor temporal
    document.body.removeChild(tempContainer);
    
    // Balancear contenido: traer texto de páginas siguientes si la página actual tiene poco espacio
    balancePages(pagesContainer, maxHeight);
    
    // Log del tamaño de cada página
    const allPages = Array.from(pagesContainer.querySelectorAll('.page'));
    allPages.forEach((page, index) => {
        const content = page.querySelector('.page-content');
        const height = content ? content.scrollHeight : 0;
        console.log(`Página ${index + 1}: altura=${height}px, elementos=${content ? content.children.length : 0}`);
    });
}

// Balancear contenido entre páginas
function balancePages(pagesContainer, maxHeight) {
    const pages = Array.from(pagesContainer.querySelectorAll('.page'));
    
    // Crear contenedor temporal para medir alturas
    const tempContainer = document.createElement('div');
    tempContainer.style.cssText = `
        position: absolute;
        visibility: hidden;
        width: ${pages[0].clientWidth - 100}px;
        font-family: 'Linux Libertine O', 'Linux Libertine', serif;
        font-size: 12pt;
        line-height: 1.6;
    `;
    document.body.appendChild(tempContainer);
    
    // Procesar cada página (excepto la última)
    for (let i = 0; i < pages.length - 1; i++) {
        const currentPage = pages[i];
        const nextPage = pages[i + 1];
        
        const currentPageContent = currentPage.querySelector('.page-content');
        const nextPageContent = nextPage.querySelector('.page-content');
        
        if (!currentPageContent || !nextPageContent) continue;
        
        // Si la página actual tiene mucho espacio disponible, traer elementos de la siguiente
        const currentHeight = currentPageContent.scrollHeight;
        const availableSpace = maxHeight - currentHeight;
        
        // Solo balancear si hay al menos 2 líneas de espacio disponible (~52px)
        if (availableSpace > 52 && nextPageContent.children.length > 0) {
            let movedCount = 0;
            
            while (currentPageContent.scrollHeight < maxHeight - 26 && nextPageContent.children.length > 0) {
                const firstElement = nextPageContent.children[0];
                
                // Medir altura del elemento
                tempContainer.innerHTML = '';
                tempContainer.appendChild(firstElement.cloneNode(true));
                const elementHeight = tempContainer.scrollHeight;
                
                // Verificar si cabe
                if (currentPageContent.scrollHeight + elementHeight <= maxHeight) {
                    currentPageContent.appendChild(firstElement);
                    movedCount++;
                } else {
                    // Intentar dividir el elemento
                    const availableHeight = maxHeight - currentPageContent.scrollHeight;
                    if (availableHeight > 26) {
                        const splitResult = splitElementByHeight(firstElement, availableHeight, tempContainer);
                        if (splitResult.firstPart) {
                            currentPageContent.appendChild(splitResult.firstPart);
                            nextPageContent.replaceChild(splitResult.secondPart, firstElement);
                            movedCount++;
                        } else {
                            break;
                        }
                    } else {
                        break;
                    }
                }
                
                // Límite de seguridad
                if (movedCount > 10) break;
            }
            
            if (movedCount > 0) {
                console.log(`Balanceo: movidos ${movedCount} elementos de página ${i + 2} a página ${i + 1}`);
            }
        }
    }
    
    // Limpiar contenedor temporal
    document.body.removeChild(tempContainer);
    
    // Eliminar páginas vacías al final
    const allPages = Array.from(pagesContainer.querySelectorAll('.page'));
    for (let i = allPages.length - 1; i >= 0; i--) {
        const page = allPages[i];
        const content = page.querySelector('.page-content');
        if (content && content.children.length === 0) {
            page.remove();
        } else {
            break;
        }
    }
}

function redistributeContentRealtime() {
    if (!paginationEnabled) return;
    
    const pagesContainer = document.getElementById('pages-container');
    if (!pagesContainer) return;
    
    // Guardar el número de página activa
    const activeElement = document.activeElement;
    const activePage = activeElement ? activeElement.closest('.page') : null;
    const activePageNumber = activePage ? parseInt(activePage.querySelector('.page-header')?.textContent?.match(/Página (\d+)/)?.[1]) : 1;
    
    // Guardar posición del cursor (caret)
    let caretPosition = 0;
    if (activeElement && activeElement.nodeType === Node.ELEMENT_NODE) {
        const selection = window.getSelection();
        if (selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);
            const preCaretRange = range.cloneRange();
            preCaretRange.selectNodeContents(activeElement);
            preCaretRange.setEnd(range.endContainer, range.endOffset);
            caretPosition = preCaretRange.toString().length;
        }
    }
    
    // Combinar todo el contenido
    const pages = pagesContainer.querySelectorAll('.page-content');
    let content = '';
    pages.forEach(page => {
        content += page.innerHTML;
    });
    
    // Limpiar caché para forzar recálculo
    heightCache.clear();
    
    // Redistribuir el contenido
    pagesContainer.innerHTML = '';
    distributeContentAcrossPages(pagesContainer, content);
    
    // Reconfigurar listeners
    setupPaginationListeners();
    
    // Restaurar foco y cursor en la misma página número
    const newPages = pagesContainer.querySelectorAll('.page');
    if (newPages[activePageNumber - 1]) {
        const pageContent = newPages[activePageNumber - 1].querySelector('.page-content');
        if (pageContent) {
            pageContent.focus();
            
            // Intentar restaurar la posición del cursor
            if (caretPosition > 0) {
                const textContent = pageContent.textContent;
                const targetPosition = Math.min(caretPosition, textContent.length);
                
                // Crear un rango y colocar el cursor
                const range = document.createRange();
                const selection = window.getSelection();
                
                // Encontrar el nodo de texto y posición
                let charCount = 0;
                let found = false;
                
                function findTextNode(node) {
                    if (found) return;
                    if (node.nodeType === Node.TEXT_NODE) {
                        const nodeLength = node.textContent.length;
                        if (charCount + nodeLength >= targetPosition) {
                            range.setStart(node, targetPosition - charCount);
                            range.collapse(true);
                            found = true;
                        } else {
                            charCount += nodeLength;
                        }
                    } else {
                        for (let child of node.childNodes) {
                            findTextNode(child);
                            if (found) return;
                        }
                    }
                }
                
                findTextNode(pageContent);
                
                if (found) {
                    selection.removeAllRanges();
                    selection.addRange(range);
                }
            }
        }
    }
    
    console.log('Paginación actualizada (página llena)');
}

// ==================== VERIFICACIÓN DE GRAMÁTICA ====================

let grammarPanel = null;

async function checkGrammar() {
    console.log('🔍 checkGrammar iniciado');
    const btn = document.getElementById('btn-grammar-check');
    if (!btn) {
        console.log('❌ Botón no encontrado');
        return;
    }
    
    // Obtener editor Tiptap
    const editor = window.tiptapEditor?.getEditor?.();
    if (!editor) {
        console.error('❌ Editor Tiptap no disponible');
        return;
    }
    
    console.log('✅ Editor Tiptap disponible');
    
    // Cambiar estado del botón
    btn.disabled = true;
    btn.innerHTML = '<span style="animation: spin 1s linear infinite;">⏳</span>';
    
    // Obtener texto del editor
    const text = editor.getText();
    console.log('📝 Texto obtenido:', text.substring(0, 50));
    
    if (!text.trim()) {
        mostrarNotificacion('No hay texto para verificar', 'warning');
        btn.disabled = false;
        btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 18px; height: 18px;"><path d="M12 2L2 7l10 5 10-5-10-5z"></path><path d="M2 17l10 5 10-5"></path><path d="M2 12l10 5 10-5"></path></svg>';
        return;
    }
    
    try {
        const res = await fetch('/api/grammar/check', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, language: 'es' })
        });
        
        const data = await res.json();
        
        if (data.status === 'success') {
            mostrarResultadosGramatica(data.matches);
            if (data.matches.length === 0) {
                mostrarNotificacion('✅ No se encontraron errores', 'success');
            } else {
                mostrarNotificacion(`Se encontraron ${data.matches.length} posibles errores`, 'info');
            }
        } else {
            mostrarNotificacion(data.message || 'Error al verificar', 'error');
        }
    } catch (error) {
        console.error('Error verificando gramática:', error);
        mostrarNotificacion('Error de conexión con LanguageTool', 'error');
    }
    
    // Restaurar botón
    btn.disabled = false;
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 18px; height: 18px;"><path d="M12 2L2 7l10 5 10-5-10-5z"></path><path d="M2 17l10 5 10-5"></path><path d="M2 12l10 5 10-5"></path></svg>';
}

function mostrarResultadosGramatica(matches) {
    // Crear o actualizar panel de resultados
    let panel = document.getElementById('grammar-results-panel');
    if (!panel) {
        panel = document.createElement('div');
        panel.id = 'grammar-results-panel';
        panel.className = 'grammar-panel';
        document.body.appendChild(panel);
    }
    
    if (matches.length === 0) {
        panel.innerHTML = '<div class="grammar-empty">✅ Todo correcto</div>';
        return;
    }
    
    let html = '<div class="grammar-header"><h3>Errores encontrados (' + matches.length + ')</h3><button onclick="cerrarPanelGramatica()" class="grammar-close">✕</button></div><div class="grammar-list">';
    
    matches.forEach((match, index) => {
        const message = match.message || 'Error desconocido';
        const context = match.context?.text || '';
        const offset = match.context?.offset || 0;
        const length = match.context?.length || 0;
        
        let suggestions = '';
        if (match.replacements && match.replacements.length > 0) {
            suggestions = match.replacements.slice(0, 5).map(s => 
                `<button class="grammar-suggestion" onclick="aplicarSugerenciaGramatica(${index}, '${s.replace(/'/g, "\\'")}')">${s}</button>`
            ).join('');
        }
        
        html += `
            <div class="grammar-item" data-index="${index}">
                <div class="grammar-message">${message}</div>
                <div class="grammar-context">...${context.substring(Math.max(0, offset - 20), offset)}${'<mark>' + context.substring(offset, offset + length) + '</mark>'}${context.substring(offset + length, offset + length + 20)}...</div>
                ${suggestions ? '<div class="grammar-suggestions">' + suggestions + '</div>' : ''}
            </div>
        `;
    });
    
    html += '</div>';
    panel.innerHTML = html;
    panel.classList.add('active');
    
    // Guardar matches para referencia
    panel.dataset.matches = JSON.stringify(matches);
}

function cerrarPanelGramatica() {
    const panel = document.getElementById('grammar-results-panel');
    if (panel) panel.classList.remove('active');
}

function aplicarSugerenciaGramatica(matchIndex, sugerencia) {
    const panel = document.getElementById('grammar-results-panel');
    const editor = window.tiptapEditor?.getEditor?.();
    if (!panel || !editor) return;
    
    const matches = JSON.parse(panel.dataset.matches || '[]');
    const match = matches[matchIndex];
    
    if (!match) return;
    
    // Obtener posición del error
    const offset = match.offset;
    const length = match.length;
    
    // Reemplazar el texto en el editor Tiptap
    const text = editor.getText();
    const before = text.substring(0, offset);
    const after = text.substring(offset + length);
    const newText = before + sugerencia + after;
    
    editor.commands.setContent(editor.storage.pasteHandler.htmlToProseMirror ? 
        '<p>' + newText.replace(/\n/g, '</p><p>') + '</p>' : 
        newText);
    
    // Actualizar panel
    checkGrammar();
}

// Agregar event listener al botón
document.addEventListener('DOMContentLoaded', () => {
    const grammarBtn = document.getElementById('btn-grammar-check');
    if (grammarBtn) {
        grammarBtn.addEventListener('click', checkGrammar);
    }
});

// Funciones globales
window.checkGrammar = checkGrammar;
window.cerrarPanelGramatica = cerrarPanelGramatica;
window.aplicarSugerenciaGramatica = aplicarSugerenciaGramatica;

// Exportar funciones para uso global
window.prosemirrorEditor = {
    obtenerContenido,
    establecerContenido,
    obtenerConteoPalabras,
    getView: () => editorView
};
