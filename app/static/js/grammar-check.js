// ==================== VERIFICACIÓN DE GRAMÁTICA ====================

let grammarPanel = null;

function generarMapaPosiciones(editor) {
    const mapa = [];
    let plainOffset = 0;
    
    editor.state.doc.descendants((node, nodePos) => {
        if (node.isText && node.text) {
            // Normalizar texto para manejar caracteres especiales
            const textNormalized = node.text.normalize('NFC');
            // Guardar la posición inicial de este nodo en el documento Tiptap
            mapa.push({
                plainOffset: plainOffset,
                tiptapPos: nodePos,
                textNormalized: textNormalized
            });
            plainOffset += textNormalized.length;
        }
    });
    
    return mapa;
}

function buscarPosicionTiptap(mapa, targetPlainOffset) {
    if (!mapa || mapa.length === 0) return null;

    // Buscar la posición más cercana menor o igual al offset buscado
    let mejorPosicion = mapa[0];

    for (let i = 0; i < mapa.length; i++) {
        if (mapa[i].plainOffset <= targetPlainOffset) {
            mejorPosicion = mapa[i];
        } else {
            break;
        }
    }

    // Calcular el offset dentro del nodo usando texto normalizado
    const offsetEnNodo = targetPlainOffset - mejorPosicion.plainOffset;
    return mejorPosicion.tiptapPos + offsetEnNodo;
}

// Búsqueda directa mejorada para grammar check
function buscarPosicionErrorDirecta(editor, errorWord, length) {
    let foundPos = null;
    let foundLength = length;

    editor.state.doc.descendants((node, nodePos) => {
        if (foundPos !== null) return false;
        if (node.isText && node.text) {
            const text = node.text;

            // Buscar la palabra exacta primero
            let idx = text.indexOf(errorWord);

            // Si no encuentra, buscar variantes con caracteres especiales
            if (idx === -1) {
                // Intentar sin el primer carácter si es especial
                if (errorWord.startsWith('—') || errorWord.startsWith('—')) {
                    const wordWithoutFirst = errorWord.substring(1);
                    idx = text.indexOf(wordWithoutFirst);
                    if (idx !== -1 && idx > 0 && (text[idx-1] === '—' || text[idx-1] === '—')) {
                        foundPos = nodePos + idx - 1;
                        foundLength = errorWord.length + 1;
                        return false;
                    } else {
                        idx = -1;
                    }
                }
                // Intentar sin el último carácter si es especial
                else if (errorWord.endsWith('—') || errorWord.endsWith('—')) {
                    const wordWithoutLast = errorWord.slice(0, -1);
                    idx = text.indexOf(wordWithoutLast);
                    if (idx !== -1 && idx + wordWithoutLast.length < text.length &&
                        (text[idx + wordWithoutLast.length] === '—' || text[idx + wordWithoutLast.length] === '—')) {
                        foundPos = nodePos + idx;
                        foundLength = errorWord.length + 1;
                        return false;
                    } else {
                        idx = -1;
                    }
                }
            }

            if (idx !== -1) {
                foundPos = nodePos + idx;
                foundLength = errorWord.length;
                return false;
            }
        }
        return true;
    });

    return { pos: foundPos, length: foundLength };
}

// ==================== PALABRAS APRENDIDAS ====================

function getPalabrasAprendidas() {
    try {
        return JSON.parse(localStorage.getItem('palabrasAprendidas') || '[]');
    } catch {
        return [];
    }
}

function guardarPalabraAprendida(palabra) {
    const palabras = getPalabrasAprendidas();
    const palabraLower = palabra.toLowerCase().trim();
    if (!palabras.includes(palabraLower)) {
        palabras.push(palabraLower);
        localStorage.setItem('palabrasAprendidas', JSON.stringify(palabras));
        console.log('Palabra aprendida:', palabraLower);
    }
    return palabras;
}

function eliminarPalabraAprendida(palabra) {
    const palabras = getPalabrasAprendidas();
    const palabraLower = palabra.toLowerCase().trim();
    const nuevas = palabras.filter(p => p !== palabraLower);
    localStorage.setItem('palabrasAprendidas', JSON.stringify(nuevas));
    return nuevas;
}

function filtrarMatchesAprendidos(matches) {
    const palabras = getPalabrasAprendidas();
    if (palabras.length === 0) return matches;
    
    return matches.filter(match => {
        const context = match.context?.text || '';
        const error = match.context?.text?.substring(match.context.offset, (match.context.offset || 0) + (match.context.length || 0)) || '';
        const errorLower = error.toLowerCase();
        
        // No filtrar si la palabra aprendida es parte de una sugerencia válida
        // Solo filtrar si el error mismo es una palabra aprendida
        return !palabras.includes(errorLower);
    });
}

// ==================== VERIFICACIÓN DE GRAMÁTICA ====================

console.log('🔍 grammar-check.js cargado, verificando función...');
console.log('   window.checkGrammar:', typeof window.checkGrammar);
console.log('   checkGrammar (local):', typeof checkGrammar);

// Sobrescribir cualquier función previa
window.checkGrammar = checkGrammar;
console.log('   ✅ window.checkGrammar sobrescrito');

// Agregar event listener directo al botón para evitar problemas con el bundle
document.addEventListener('DOMContentLoaded', () => {
    const grammarBtn = document.getElementById('btn-grammar-check');
    if (grammarBtn) {
        grammarBtn.addEventListener('click', (e) => {
            console.log('🖱️ Click detectado en btn-grammar-check (directo)');
            e.preventDefault();
            e.stopPropagation();
            checkGrammar();
        });
        console.log('✅ Event listener agregado a btn-grammar-check');
    }
});

async function checkGrammar() {
    console.log('✅ checkGrammar de grammar-check.js ejecutado');
    const btn = document.getElementById('btn-grammar-check');
    if (!btn) {
        console.log('Boton no encontrado');
        return;
    }
    
    // Obtener editor Tiptap
    const editor = window.tiptapEditor?.getEditor?.();
    if (!editor) {
        console.error('Editor Tiptap no disponible');
        return;
    }
    
    console.log('Editor Tiptap disponible');
    
    // Cambiar estado del botón
    btn.disabled = true;
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 18px; height: 18px; animation: spin 1s linear infinite;"><path d="M21 12a9 9 0 1 1-6.219-8.56"></path></svg>';
    
    // Obtener texto del editor y normalizar para caracteres especiales
    const text = editor.getText().normalize('NFC');
    console.log('Texto obtenido:', text.substring(0, 50));
    
    if (!text.trim()) {
        mostrarNotificacion('No hay texto para verificar', 'warning');
        btn.disabled = false;
        btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 18px; height: 18px;"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path><path d="M8 7h8"></path><path d="M8 11h6"></path></svg>';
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
            // Generar mapa de posiciones para traducir offsets
            const mapaPosiciones = generarMapaPosiciones(editor);
            console.log('Mapa de posiciones generado:', mapaPosiciones.length, 'nodos');
            
            // Filtrar palabras aprendidas
            const matchesFiltrados = filtrarMatchesAprendidos(data.matches);
            const filtradosCount = data.matches.length - matchesFiltrados.length;
            
            if (filtradosCount > 0) {
                console.log(`Se filtraron ${filtradosCount} palabras aprendidas`);
            }
            
            mostrarResultadosGramatica(matchesFiltrados, data.matches.length, mapaPosiciones);
            if (data.matches.length === 0) {
                mostrarNotificacion('No se encontraron errores', 'success');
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
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 18px; height: 18px;"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path><path d="M8 7h8"></path><path d="M8 11h6"></path></svg>';
}

function mostrarResultadosGramatica(matches, totalOriginal = null, mapaPosiciones = null) {
    let panel = document.getElementById('grammar-results-panel');
    if (!panel) {
        panel = document.createElement('div');
        panel.id = 'grammar-results-panel';
        panel.className = 'grammar-panel';
        document.body.appendChild(panel);
    }
    
    // Guardar el mapa de posiciones en el dataset del panel
    if (mapaPosiciones) {
        panel.dataset.mapaPosiciones = JSON.stringify(mapaPosiciones);
    }
    
    const total = totalOriginal !== null ? totalOriginal : matches.length;
    const filtradas = total - matches.length;
    
    if (matches.length === 0) {
        const msg = filtradas > 0 
            ? `Todo correcto (${filtradas} palabras aprendidas ignoradas)` 
            : 'Todo correcto';
        panel.innerHTML = `<div class="grammar-empty">${msg}</div>`;
        return;
    }
    
    let html = '<div class="grammar-header">';
    if (filtradas > 0) {
        html += `<h3>Errores (${matches.length} de ${total}, ${filtradas} aprendidas ignoradas)</h3>`;
    } else {
        html += `<h3>Errores encontrados (${matches.length})</h3>`;
    }
    html += `
        <div class="grammar-header-actions">
            <button class="grammar-header-btn" onclick="mostrarPalabrasAprendidas()" title="Ver palabras aprendidas">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 18px; height: 18px;">
                    <path d="M12 2L2 7l10 5 10-5-10-5z"></path>
                    <path d="M2 17l10 5 10-5"></path>
                    <path d="M2 12l10 5 10-5"></path>
                </svg>
            </button>
            <button onclick="cerrarPanelGramatica()" class="grammar-close">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 18px; height: 18px;">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
            </button>
        </div>
    </div><div class="grammar-list">`;
    
    matches.forEach((match, index) => {
        const message = match.message || 'Error desconocido';
        const context = match.context?.text || '';
        const offset = match.context?.offset || 0;
        const length = match.context?.length || 0;
        const errorWord = context.substring(offset, offset + length);
        
        let suggestions = '';
        if (match.replacements && match.replacements.length > 0) {
            suggestions = match.replacements.slice(0, 5).map(s => {
                // LanguageTool puede devolver strings o objetos con propiedad 'value'
                const value = typeof s === 'string' ? s : (s.value || s.replacement || '');
                if (!value) return '';
                return `<button class="grammar-suggestion" onclick="aplicarSugerenciaGramatica(${index}, '${value.replace(/'/g, "\\'")}')">${value}</button>`;
            }).join('');
        }
        
        // Botón para aprender la palabra
        const learnButton = `<button class="grammar-learn" onclick="aprenderPalabraGramatica('${errorWord.replace(/'/g, "\\'")}', ${index})" title="Aprender esta palabra para ignorar en futuras verificaciones">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 14px; height: 14px;">
                <path d="M12 2L2 7l10 5 10-5-10-5z"></path>
                <path d="M2 17l10 5 10-5"></path>
                <path d="M2 12l10 5 10-5"></path>
            </svg>
            Aprender
        </button>`;
        
        html += `
            <div class="grammar-item" data-index="${index}" onclick="irAPosicionErrorPorIndex(${index})" style="cursor: pointer;">
                <div class="grammar-message">${message}</div>
                <div class="grammar-context">...${context.substring(Math.max(0, offset - 20), offset)}${'<mark>' + context.substring(offset, offset + length) + '</mark>'}${context.substring(offset + length, offset + length + 20)}...</div>
                <div class="grammar-actions">
                    ${suggestions ? '<div class="grammar-suggestions">' + suggestions + '</div>' : ''}
                    ${learnButton}
                </div>
            </div>
        `;
    });
    
    html += '</div>';
    panel.innerHTML = html;
    panel.classList.add('active');
    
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

    // Obtener la palabra del error desde el contexto
    const errorWord = match.context?.text?.substring(match.context.offset, (match.context.offset || 0) + (match.context.length || 0));
    const length = match.context?.length || match.length || 0;

    if (!errorWord) {
        editor.chain().focus().insertContent(sugerencia).run();
        checkGrammar();
        return;
    }

    // Usar búsqueda directa para encontrar la posición
    const result = buscarPosicionErrorDirecta(editor, errorWord, length);

    if (!result || result.pos === null) {
        console.log('DEBUG - Grammar: Búsqueda directa falló, usando mapa de posiciones');
        // Fallback: usar el mapa de posiciones
        const mapaPosiciones = JSON.parse(panel.dataset.mapaPosiciones || '[]');
        const targetOffset = match.offset;
        let pos = null;

        if (mapaPosiciones.length > 0) {
            pos = buscarPosicionTiptap(mapaPosiciones, targetOffset);
        }

        if (!pos) {
            editor.chain().focus().insertContent(sugerencia).run();
            checkGrammar();
            return;
        }

        const maxPos = editor.state.doc.content.size;
        const safePos = Math.min(Math.max(0, pos), maxPos - 1);
        const safeLength = Math.min(length, maxPos - safePos);

        try {
            editor.chain()
                .focus()
                .setTextSelection({ from: safePos, to: safePos + safeLength })
                .insertContent(sugerencia)
                .run();
        } catch (e) {
            console.log('Error al posicionar:', e);
            editor.chain().focus().insertContent(sugerencia).run();
        }
    } else {
        // Posición encontrada por búsqueda directa
        const maxPos = editor.state.doc.content.size;
        const safePos = Math.min(Math.max(0, result.pos), maxPos - 1);
        const safeLength = Math.min(result.length, maxPos - safePos);

        console.log('DEBUG - Grammar: Encontrada por búsqueda directa:', {
            pos: result.pos,
            length: result.length,
            errorWord
        });

        try {
            editor.chain()
                .focus()
                .setTextSelection({ from: safePos, to: safePos + safeLength })
                .insertContent(sugerencia)
                .run();
        } catch (e) {
            console.log('Error al posicionar:', e);
            editor.chain().focus().insertContent(sugerencia).run();
        }
    }

    // Actualizar el panel para remover el error corregido
    const newMatches = matches.filter((_, i) => i !== matchIndex);
    panel.dataset.matches = JSON.stringify(newMatches);
    mostrarResultadosGramatica(newMatches, matches.length);
}

function irAPosicionErrorPorIndex(index) {
    const editor = window.tiptapEditor?.getEditor?.();
    if (!editor) return;

    const panel = document.getElementById('grammar-results-panel');
    if (!panel) return;

    // Obtener el match directamente por índice
    const matches = JSON.parse(panel.dataset.matches || '[]');
    const match = matches[index];

    if (!match || !match.context) return;

    const offset = match.context.offset || 0;
    const length = match.context.length || 0;
    const errorWord = match.context.text?.substring(offset, offset + length);
    if (!errorWord) return;

    console.log('DEBUG - Grammar: Navegando al error por índice:', { index, offset, length, errorWord });

    // Usar búsqueda directa para encontrar la posición
    const result = buscarPosicionErrorDirecta(editor, errorWord, length);

    if (!result || result.pos === null) {
        console.log('DEBUG - Grammar: Búsqueda directa falló en navegación, usando mapa');
        // Fallback: usar el mapa de posiciones
        const mapaPosiciones = JSON.parse(panel.dataset.mapaPosiciones || '[]');
        let pos = null;

        if (mapaPosiciones.length > 0) {
            pos = buscarPosicionTiptap(mapaPosiciones, offset);
        }

        if (!pos) return;

        const maxPos = editor.state.doc.content.size;
        const safePos = Math.min(Math.max(0, pos), maxPos - 1);
        const safeLength = Math.min(length, maxPos - safePos);

        try {
            editor.chain()
                .focus()
                .setTextSelection({ from: safePos, to: safePos + safeLength })
                .run();
        } catch (e) {
            console.log('Error al posicionar:', e);
        }
    } else {
        // Posición encontrada por búsqueda directa
        const maxPos = editor.state.doc.content.size;
        const safePos = Math.min(Math.max(0, result.pos), maxPos - 1);
        const safeLength = Math.min(result.length, maxPos - safePos);

        console.log('DEBUG - Grammar: Navegación por búsqueda directa:', {
            pos: result.pos,
            length: result.length,
            errorWord
        });

        try {
            editor.chain()
                .focus()
                .setTextSelection({ from: safePos, to: safePos + safeLength })
                .run();
        } catch (e) {
            console.log('Error al posicionar:', e);
        }
    }
}

function aprenderPalabraGramatica(palabra, matchIndex) {
    guardarPalabraAprendida(palabra);
    mostrarNotificacion(`"${palabra}" aprendida. No aparecerá como error.`, 'success');
    
    // Volver a verificar para actualizar la lista
    checkGrammar();
}

function mostrarPalabrasAprendidas() {
    const palabras = getPalabrasAprendidas();
    let panel = document.getElementById('grammar-results-panel');
    if (!panel) {
        panel = document.createElement('div');
        panel.id = 'grammar-results-panel';
        panel.className = 'grammar-panel';
        document.body.appendChild(panel);
    }
    
    if (palabras.length === 0) {
        panel.innerHTML = `
            <div class="grammar-header">
                <h3>Palabras Aprendidas</h3>
                <button onclick="cerrarPanelGramatica()" class="grammar-close">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 18px; height: 18px;">
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                </button>
            </div>
            <div class="grammar-empty">No hay palabras aprendidas aún.</div>
            <div style="padding: 16px; text-align: center;">
                <button class="btn btn-primary" onclick="checkGrammar()">Verificar Gramática</button>
            </div>
        `;
    } else {
        const palabrasHTML = palabras.map(p => `
            <div class="learned-word-item">
                <span>${p}</span>
                <button class="learned-word-delete" onclick="eliminarPalabraGramatica('${p}')" title="Eliminar">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 14px; height: 14px;">
                        <polyline points="3 6 5 6 21 6"></polyline>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                    </svg>
                </button>
            </div>
        `).join('');
        
        panel.innerHTML = `
            <div class="grammar-header">
                <h3>Palabras Aprendidas (${palabras.length})</h3>
                <button onclick="cerrarPanelGramatica()" class="grammar-close">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 18px; height: 18px;">
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                </button>
            </div>
            <div class="learned-words-list">
                ${palabrasHTML}
            </div>
            <div style="padding: 16px; display: flex; gap: 8px; justify-content: center;">
                <button class="btn btn-secondary" onclick="checkGrammar()">Verificar Gramática</button>
                <button class="btn btn-danger" onclick="limpiarPalabrasAprendidas()">Limpiar Todo</button>
            </div>
        `;
    }
    
    panel.classList.add('active');
}

function eliminarPalabraGramatica(palabra) {
    eliminarPalabraAprendida(palabra);
    mostrarNotificacion(`"${palabra}" eliminada de la lista.`, 'info');
    mostrarPalabrasAprendidas();
}

function limpiarPalabrasAprendidas() {
    if (confirm('¿Eliminar todas las palabras aprendidas?')) {
        localStorage.setItem('palabrasAprendidas', '[]');
        mostrarNotificacion('Todas las palabras aprendidas fueron eliminadas.', 'info');
        mostrarPalabrasAprendidas();
    }
}

// Funciones globales
window.checkGrammar = checkGrammar;
window.cerrarPanelGramatica = cerrarPanelGramatica;
window.aplicarSugerenciaGramatica = aplicarSugerenciaGramatica;
window.aprenderPalabraGramatica = aprenderPalabraGramatica;
window.getPalabrasAprendidas = getPalabrasAprendidas;
window.mostrarPalabrasAprendidas = mostrarPalabrasAprendidas;
window.eliminarPalabraGramatica = eliminarPalabraGramatica;
window.limpiarPalabrasAprendidas = limpiarPalabrasAprendidas;
window.irAPosicionErrorPorIndex = irAPosicionErrorPorIndex;

console.log('Grammar check functions loaded');
