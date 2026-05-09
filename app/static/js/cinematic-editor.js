// Editor de efecto cinemático para ajustar parámetros en tiempo real
(function() {
    'use strict';

    let previewInterval = null;

    function createCinematicEditor() {
        // Verificar si ya existe
        if (document.getElementById('cinematic-editor-modal')) return;

        const modal = document.createElement('div');
        modal.id = 'cinematic-editor-modal';
        modal.innerHTML = `
            <div class="cinematic-editor-overlay">
                <div class="cinematic-editor-panel">
                    <div class="cinematic-editor-header">
                        <h3>Editor de Efecto Cinemático</h3>
                        <button class="cinematic-editor-close">&times;</button>
                    </div>
                    <div class="cinematic-editor-body">
                        <div class="cinematic-preview-section">
                            <label>Preview:</label>
                            <div id="cinematic-preview-text" class="cinematic-preview-text">Texto de ejemplo</div>
                        </div>
                        
                        <div class="cinematic-controls">
                            <div class="control-section">
                                <h4>General</h4>
                                <div class="control-row">
                                    <label>Efecto:</label>
                                    <select id="cinematic-effect-type">
                                        <option value="double-shadow">Sombras dobles</option>
                                        <option value="gradient">Gradiente</option>
                                        <option value="classic">Clásico</option>
                                    </select>
                                </div>
                                <div class="control-row">
                                    <label>Duración:</label>
                                    <input type="range" id="cinematic-duration" min="2" max="20" value="8" step="0.5">
                                    <span id="duration-value">8s</span>
                                </div>
                                <div class="control-row">
                                    <label>Desplazamiento:</label>
                                    <input type="range" id="cinematic-shadow-offset" min="0.5" max="10" value="2" step="0.5">
                                    <span id="shadow-offset-value">2px</span>
                                </div>
                            </div>
                            
                            <div class="control-section" id="letter-spacing-section">
                                <h4>Interletrado</h4>
                                <div class="control-row">
                                    <label>Inicio:</label>
                                    <input type="range" id="cinematic-letter-spacing-start" min="0" max="1" value="0.3" step="0.05">
                                    <span id="letter-spacing-start-value">0.3</span>
                                </div>
                                <div class="control-row">
                                    <label>Fin:</label>
                                    <input type="range" id="cinematic-letter-spacing-end" min="0" max="0.5" value="0" step="0.05">
                                    <span id="letter-spacing-end-value">0</span>
                                </div>
                            </div>
                            
                            <div class="control-section" id="phases-section">
                                <h4>Tiempos (%)</h4>
                                <div class="control-row">
                                    <label>S.Izq entra:</label>
                                    <input type="range" id="cinematic-phase-1" min="0" max="20" value="12.5" step="2.5">
                                    <span id="phase-1-value">12.5</span>
                                </div>
                                <div class="control-row">
                                    <label>S.Izq sale:</label>
                                    <input type="range" id="cinematic-phase-2" min="30" max="70" value="50" step="5">
                                    <span id="phase-2-value">50</span>
                                </div>
                                <div class="control-row">
                                    <label>S.Der entra:</label>
                                    <input type="range" id="cinematic-phase-3" min="20" max="40" value="25" step="2.5">
                                    <span id="phase-3-value">25</span>
                                </div>
                                <div class="control-row">
                                    <label>S.Der sale:</label>
                                    <input type="range" id="cinematic-phase-4" min="50" max="90" value="62.5" step="2.5">
                                    <span id="phase-4-value">62.5</span>
                                </div>
                                <div class="control-row">
                                    <label>Texto negro:</label>
                                    <input type="range" id="cinematic-text-phase" min="40" max="80" value="62.5" step="2.5">
                                    <span id="text-phase-value">62.5</span>
                                </div>
                            </div>
                        </div>
                        
                        <div class="cinematic-code-output">
                            <label>CSS Generado:</label>
                            <textarea id="cinematic-css-output" readonly></textarea>
                            <button id="cinematic-apply-btn" class="btn btn-primary">Aplicar al Editor</button>
                        </div>
                    </div>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        // Agregar estilos
        const styles = document.createElement('style');
        styles.textContent = `
            .cinematic-editor-overlay {
                position: fixed;
                top: 0;
                left: 0;
                right: 0;
                bottom: 0;
                background: rgba(0,0,0,0.7);
                display: flex;
                align-items: center;
                justify-content: center;
                z-index: 10000;
            }
            .cinematic-editor-panel {
                background: var(--bg-primary, #fff);
                border-radius: 12px;
                width: 95%;
                max-width: 500px;
                max-height: 85vh;
                overflow-y: auto;
                box-shadow: 0 20px 60px rgba(0,0,0,0.3);
            }
            .cinematic-editor-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                padding: 12px 16px;
                border-bottom: 1px solid var(--border-color, #ddd);
            }
            .cinematic-editor-header h3 {
                margin: 0;
                font-size: 16px;
                color: var(--text-primary, #333);
            }
            .cinematic-editor-close {
                background: none;
                border: none;
                font-size: 20px;
                cursor: pointer;
                color: var(--text-secondary, #666);
            }
            .cinematic-editor-body {
                padding: 12px;
            }
            .cinematic-preview-section {
                margin-bottom: 12px;
                padding: 12px;
                background: var(--bg-secondary, #f5f5f5);
                border-radius: 6px;
                text-align: center;
            }
            .cinematic-preview-section label {
                display: block;
                margin-bottom: 6px;
                font-weight: 600;
                font-size: 12px;
                color: var(--text-primary, #333);
            }
            .cinematic-preview-text {
                font-size: 20px;
                font-weight: bold;
                font-family: Georgia, serif;
            }
            .cinematic-controls {
                display: flex;
                flex-direction: column;
                gap: 8px;
                margin-bottom: 12px;
            }
            .control-section {
                background: var(--bg-secondary, #f8f8f8);
                border-radius: 6px;
                padding: 8px 10px;
            }
            .control-section h4 {
                margin: 0 0 6px 0;
                font-size: 11px;
                text-transform: uppercase;
                color: var(--text-muted, #888);
                letter-spacing: 0.5px;
            }
            .control-row {
                display: grid;
                grid-template-columns: 90px 1fr 40px;
                gap: 6px;
                align-items: center;
                margin-bottom: 4px;
            }
            .control-row:last-child {
                margin-bottom: 0;
            }
            .control-row label {
                font-size: 11px;
                color: var(--text-secondary, #666);
            }
            .control-row input[type="range"] {
                width: 100%;
                height: 20px;
            }
            .control-row select {
                grid-column: 2 / 4;
                padding: 3px 6px;
                font-size: 11px;
                border-radius: 3px;
                border: 1px solid #ddd;
            }
            .control-row span {
                font-size: 10px;
                color: var(--text-muted, #999);
                text-align: right;
            }
            .cinematic-code-output {
                border-top: 1px solid var(--border-color, #ddd);
                padding-top: 10px;
            }
            .cinematic-code-output label {
                display: block;
                margin-bottom: 6px;
                font-weight: 600;
                font-size: 12px;
                color: var(--text-primary, #333);
            }
            #cinematic-css-output {
                width: 100%;
                height: 100px;
                font-family: monospace;
                font-size: 10px;
                padding: 8px;
                border: 1px solid var(--border-color, #ddd);
                border-radius: 4px;
                background: var(--bg-secondary, #f5f5f5);
                resize: vertical;
                margin-bottom: 8px;
            }
            #cinematic-apply-btn {
                width: 100%;
                padding: 10px;
                font-size: 13px;
            }
        `;
        document.head.appendChild(styles);
        
        // Event listeners
        modal.querySelector('.cinematic-editor-close').addEventListener('click', closeEditor);
        modal.querySelector('.cinematic-editor-overlay').addEventListener('click', (e) => {
            if (e.target === modal.querySelector('.cinematic-editor-overlay')) closeEditor();
        });
        
        // Input listeners para actualizar preview
        const inputs = modal.querySelectorAll('input[type="range"], select');
        inputs.forEach(input => {
            input.addEventListener('input', updatePreview);
        });
        
        // Mostrar/ocultar controles según tipo de efecto
        document.getElementById('cinematic-effect-type').addEventListener('change', (e) => {
            const effectType = e.target.value;
            const letterSpacingSection = document.getElementById('letter-spacing-section');
            const phasesSection = document.getElementById('phases-section');
            
            if (effectType === 'double-shadow') {
                letterSpacingSection.style.display = 'block';
                phasesSection.style.display = 'block';
            } else {
                letterSpacingSection.style.display = 'none';
                phasesSection.style.display = 'none';
            }
            updatePreview();
        });
        
        // Inicializar visibilidad de secciones (por defecto double-shadow está seleccionado)
        const letterSpacingSection = document.getElementById('letter-spacing-section');
        const phasesSection = document.getElementById('phases-section');
        if (letterSpacingSection) letterSpacingSection.style.display = 'block';
        if (phasesSection) phasesSection.style.display = 'block';
        
        modal.querySelector('#cinematic-apply-btn').addEventListener('click', applyToEditor);
        
        // Inicializar preview
        updatePreview();
    }
    
    function closeEditor() {
        const modal = document.getElementById('cinematic-editor-modal');
        if (modal) {
            modal.remove();
        }
        if (previewInterval) {
            clearInterval(previewInterval);
        }
    }
    
    function updatePreview() {
        const duration = document.getElementById('cinematic-duration').value;
        const effectType = document.getElementById('cinematic-effect-type').value;
        const shadowOffset = document.getElementById('cinematic-shadow-offset').value;
        const letterSpacingStart = document.getElementById('cinematic-letter-spacing-start').value;
        const letterSpacingEnd = document.getElementById('cinematic-letter-spacing-end').value;
        const phase1 = document.getElementById('cinematic-phase-1').value;
        const phase2 = document.getElementById('cinematic-phase-2').value;
        const phase3 = document.getElementById('cinematic-phase-3').value;
        const phase4 = document.getElementById('cinematic-phase-4').value;
        const textPhase = document.getElementById('cinematic-text-phase').value;
        
        // Actualizar labels
        document.getElementById('duration-value').textContent = duration + 's';
        document.getElementById('shadow-offset-value').textContent = shadowOffset + 'px';
        document.getElementById('letter-spacing-start-value').textContent = letterSpacingStart;
        document.getElementById('letter-spacing-end-value').textContent = letterSpacingEnd;
        document.getElementById('phase-1-value').textContent = phase1;
        document.getElementById('phase-2-value').textContent = phase2;
        document.getElementById('phase-3-value').textContent = phase3;
        document.getElementById('phase-4-value').textContent = phase4;
        document.getElementById('text-phase-value').textContent = textPhase;
        
        // Generar CSS según tipo
        let css;
        if (effectType === 'double-shadow') {
            css = generateDoubleShadowCSS(duration, shadowOffset, letterSpacingStart, letterSpacingEnd, 
                                         phase1, phase2, phase3, phase4, textPhase);
        } else if (effectType === 'gradient') {
            css = generateGradientCSS(duration, shadowOffset, 1, phase1, phase2, phase3, phase4);
        } else {
            css = generateClassicCSS(duration, shadowOffset, 1, phase1, phase2, phase3);
        }
        document.getElementById('cinematic-css-output').value = css;
        
        // Aplicar al preview
        const preview = document.getElementById('cinematic-preview-text');
        
        // Remover keyframes anteriores
        const oldStyle = document.getElementById('cinematic-preview-keyframes');
        if (oldStyle) oldStyle.remove();
        
        if (effectType === 'double-shadow') {
            // Preview del efecto de sombras dobles
            preview.style.cssText = `
                font-size: 24px;
                font-weight: bold;
                font-family: Georgia, serif;
                color: white;
                mix-blend-mode: multiply;
                position: relative;
                display: inline-block;
                letter-spacing: ${letterSpacingStart}em;
                animation: cinematicPreviewText ${duration}s ease-in-out infinite;
            `;
            
            const keyframes = document.createElement('style');
            keyframes.id = 'cinematic-preview-keyframes';
            keyframes.textContent = `
                @keyframes cinematicPreviewText {
                    0% { color: white; letter-spacing: ${letterSpacingStart}em; }
                    ${phase2}% { color: white; letter-spacing: ${letterSpacingStart * 0.6}em; }
                    ${textPhase}% { color: black; letter-spacing: ${letterSpacingEnd + (letterSpacingStart * 0.2)}em; }
                    100% { color: black; letter-spacing: ${letterSpacingEnd}em; }
                }
            `;
            document.head.appendChild(keyframes);
        } else if (effectType === 'gradient') {
            // Preview del efecto gradiente
            preview.style.cssText = `
                font-size: 24px;
                font-weight: bold;
                font-family: Georgia, serif;
                color: white;
                mix-blend-mode: multiply;
                text-shadow: -${shadowOffset}px 0 1px #ccc;
                background: linear-gradient(90deg, white 0%, white 30%, #999 50%, black 70%, black 100%);
                -webkit-background-clip: text;
                background-clip: text;
                background-size: 300% 100%;
                background-position: 0% center;
                animation: cinematicPreviewGradient ${duration}s ease-in-out infinite;
            `;
            
            const keyframes = document.createElement('style');
            keyframes.id = 'cinematic-preview-keyframes';
            keyframes.textContent = `
                @keyframes cinematicPreviewGradient {
                    0% {
                        text-shadow: -${shadowOffset}px 0 1px #ddd;
                        background-position: 0% center;
                        color: white;
                    }
                    ${phase2}% {
                        text-shadow: -${shadowOffset/2}px 0 1px #bbb;
                        background-position: 30% center;
                        color: transparent;
                    }
                    ${phase3}% {
                        text-shadow: ${shadowOffset}px 0 1px #999;
                        background-position: 60% center;
                        color: transparent;
                    }
                    ${phase4}% {
                        text-shadow: ${shadowOffset/2}px 0 1px #666;
                        background-position: 85% center;
                        color: transparent;
                    }
                    100% {
                        text-shadow: none;
                        background-position: 100% center;
                        color: transparent;
                    }
                }
            `;
            document.head.appendChild(keyframes);
        } else {
            // Preview del efecto clásico
            preview.style.cssText = `
                font-size: 24px;
                font-weight: bold;
                font-family: Georgia, serif;
                color: white;
                mix-blend-mode: multiply;
                text-shadow: -${shadowOffset}px 0 1px #ccc;
                animation: cinematicPreviewClassic ${duration}s ease-in-out infinite;
            `;
            
            const keyframes = document.createElement('style');
            keyframes.id = 'cinematic-preview-keyframes';
            keyframes.textContent = `
                @keyframes cinematicPreviewClassic {
                    0% { color: white; text-shadow: -${shadowOffset}px 0 1px #ccc; }
                    50% { color: black; text-shadow: ${shadowOffset}px 0 1px #666; }
                    100% { color: black; text-shadow: none; }
                }
            `;
            document.head.appendChild(keyframes);
        }
    }
    
    function applyToEditor() {
        const editor = window.tiptapEditor;
        if (!editor) {
            alert('Editor no disponible');
            return;
        }

        const effectType = document.getElementById('cinematic-effect-type').value;
        const duration = document.getElementById('cinematic-duration').value;
        const shadowOffset = document.getElementById('cinematic-shadow-offset').value;
        const letterSpacingStart = document.getElementById('cinematic-letter-spacing-start').value;
        const letterSpacingEnd = document.getElementById('cinematic-letter-spacing-end').value;
        const phase1 = document.getElementById('cinematic-phase-1').value;
        const phase2 = document.getElementById('cinematic-phase-2').value;
        const phase3 = document.getElementById('cinematic-phase-3').value;
        const phase4 = document.getElementById('cinematic-phase-4').value;
        const textPhase = document.getElementById('cinematic-text-phase').value;

        let css;
        if (effectType === 'double-shadow') {
            css = generateDoubleShadowCSS(duration, shadowOffset, letterSpacingStart, letterSpacingEnd, 
                                         phase1, phase2, phase3, phase4, textPhase);
        } else if (effectType === 'gradient') {
            css = generateGradientCSS(duration, shadowOffset, 1, phase1, phase2, phase3, phase4);
        } else {
            css = generateClassicCSS(duration, shadowOffset, 1, phase1, phase2, phase3);
        }

        // Aplicar CSS al documento
        const oldStyle = document.getElementById('cinematic-dynamic-css');
        if (oldStyle) oldStyle.remove();

        const style = document.createElement('style');
        style.id = 'cinematic-dynamic-css';
        style.textContent = css;
        document.head.appendChild(style);

        // Aplicar clase cinematic-text al texto seleccionado
        const { from, to } = editor.state.selection;
        if (from === to) {
            alert('Por favor selecciona texto primero');
            return;
        }

        editor.chain().focus().setMark('cinematicMark').run();
        closeEditor();
    }
    
    function generateSpecificKeyframes(type, duration, transTime) {
        const entryPct = ((transTime / duration) * 100).toFixed(1);
        const exitPct = (100 - ((transTime / duration) * 100)).toFixed(1);
        
        switch(type) {
            case 'slide-up':
                return `
/* Slide Up Animation */
@keyframes seqSlideUp {
    0% { opacity: 0; transform: translateY(50px); }
    ${entryPct}% { opacity: 1; transform: translateY(0); }
    ${exitPct}% { opacity: 1; transform: translateY(0); }
    100% { opacity: 0; transform: translateY(-50px); }
}`;
            case 'slide-left':
                return `
/* Slide Left Animation */
@keyframes seqSlideLeft {
    0% { opacity: 0; transform: translateX(-60px); }
    ${entryPct}% { opacity: 1; transform: translateX(0); }
    ${exitPct}% { opacity: 1; transform: translateX(0); }
    100% { opacity: 0; transform: translateX(60px); }
}`;
            case 'zoom':
                return `
/* Zoom Animation */
@keyframes seqZoom {
    0% { opacity: 0; transform: scale(0.5); }
    ${entryPct}% { opacity: 1; transform: scale(1); }
    ${exitPct}% { opacity: 1; transform: scale(1); }
    100% { opacity: 0; transform: scale(1.5); }
}`;
            case 'blur':
                return `
/* Blur Animation */
@keyframes seqBlur {
    0% { opacity: 0; filter: blur(10px); }
    ${entryPct}% { opacity: 1; filter: blur(0); }
    ${exitPct}% { opacity: 1; filter: blur(0); }
    100% { opacity: 0; filter: blur(10px); }
}`;
            default: // fade
                return `
/* Fade Animation */
@keyframes seqFade {
    0% { opacity: 0; }
    ${entryPct}% { opacity: 1; }
    ${exitPct}% { opacity: 1; }
    100% { opacity: 0; }
}`;
        }
    }
    
    function getTransformStart(type) {
        switch(type) {
            case 'slide-up': return 'transform: translateY(30px);';
            case 'slide-left': return 'transform: translateX(-40px);';
            case 'zoom': return 'transform: scale(0.7);';
            case 'blur': return 'filter: blur(8px);';
            default: return 'transform: none;';
        }
    }
    
    function getTransformEnd(type) {
        switch(type) {
            case 'slide-up': return 'transform: translateY(-30px);';
            case 'slide-left': return 'transform: translateX(40px);';
            case 'zoom': return 'transform: scale(1.3);';
            case 'blur': return 'filter: blur(8px);';
            default: return 'transform: none;';
        }
    }
    
    function generateDoubleShadowCSS(duration, shadowOffset, letterSpacingStart, letterSpacingEnd, 
                                       phase1, phase2, phase3, phase4, textPhase) {
        return `/* ==================== EFECTO CINEMÁTICO ==================== */
/* Sombras dobles con interletrado animado */
/* Sombra desplazamiento: ${shadowOffset}px */
/* Interletrado: ${letterSpacingStart}em -> ${letterSpacingEnd}em */
/* Duración: ${duration} segundos */

body.modo-visualizacion .cinematic-text {
    position: relative;
    display: inline-block;
    color: white;
    mix-blend-mode: multiply;
    overflow: visible;
    letter-spacing: ${letterSpacingStart}em;
    animation: textReveal ${duration}s ease-in-out forwards;
}

/* Sombra izquierda (-${shadowOffset}px) */
body.modo-visualizacion .cinematic-text::before {
    content: attr(data-content);
    position: absolute;
    left: -${shadowOffset}px;
    top: 50%;
    transform: translateY(-50%);
    color: white;
    z-index: -1;
    pointer-events: none;
    white-space: nowrap;
    height: 1em;
    line-height: 1;
    animation: shadowLeftCycle ${duration}s ease-in-out forwards;
}

/* Sombra derecha (+${shadowOffset}px) */
body.modo-visualizacion .cinematic-text::after {
    content: attr(data-content);
    position: absolute;
    left: ${shadowOffset}px;
    top: 50%;
    transform: translateY(-50%);
    color: white;
    z-index: -1;
    pointer-events: none;
    white-space: nowrap;
    height: 1em;
    line-height: 1;
    animation: shadowRightCycle ${duration}s ease-in-out forwards;
}

/* Sombra izquierda: blanco -> negro -> blanco */
@keyframes shadowLeftCycle {
    0%, ${phase1}% {
        color: white;
    }
    ${Math.min(phase1 * 2, 30)}%, ${phase2}% {
        color: black;
    }
    ${Math.min(parseFloat(phase2) + 12.5, 100)}%, 100% {
        color: white;
    }
}

/* Sombra derecha: blanco -> negro -> blanco */
@keyframes shadowRightCycle {
    0%, ${phase3}% {
        color: white;
    }
    ${Math.min(phase3 * 1.5, 50)}%, ${phase4}% {
        color: black;
    }
    ${Math.min(parseFloat(phase4) + 12.5, 100)}%, 100% {
        color: white;
    }
}

/* Texto: blanco -> negro + interletrado */
@keyframes textReveal {
    0% {
        color: white;
        letter-spacing: ${letterSpacingStart}em;
    }
    ${textPhase}% {
        color: white;
        letter-spacing: ${(parseFloat(letterSpacingStart) + parseFloat(letterSpacingEnd)) / 2}em;
    }
    ${Math.min(parseFloat(textPhase) + 25, 100)}%, 100% {
        color: black;
        letter-spacing: ${letterSpacingEnd}em;
    }
}`;
    }

    function generateGradientCSS(duration, shadowOffset, blur, phase1, phase2, phase3, phase4) {
        return `/* ==================== EFECTO CINEMÁTICO ==================== */
/* Sombra desplazante + Gradiente revelador */
/* Duración: ${duration} segundos */

body.modo-visualizacion .cinematic-text {
    position: relative;
    display: inline;
    color: white;
    mix-blend-mode: multiply;
    text-shadow: -${shadowOffset}px 0 ${blur}px #ccc;
    background: linear-gradient(
        90deg,
        white 0%,
        white 30%,
        #999 50%,
        black 70%,
        black 100%
    );
    -webkit-background-clip: text;
    background-clip: text;
    background-size: 300% 100%;
    background-position: 0% center;
    animation: cinematicShadowMove ${duration}s ease-in-out forwards;
}

@keyframes cinematicShadowMove {
    0% {
        text-shadow: -${shadowOffset}px 0 ${blur}px #ddd;
        background-position: 0% center;
        color: white;
    }
    ${phase2}% {
        text-shadow: -${shadowOffset/2}px 0 ${blur}px #bbb;
        background-position: 30% center;
        color: transparent;
    }
    ${phase3}% {
        text-shadow: ${shadowOffset}px 0 ${blur}px #999;
        background-position: 60% center;
        color: transparent;
    }
    ${phase4}% {
        text-shadow: ${shadowOffset/2}px 0 ${blur}px #666;
        background-position: 85% center;
        color: transparent;
    }
    100% {
        text-shadow: none;
        background-position: 100% center;
        color: transparent;
    }
}`;
    }

    function generateClassicCSS(duration, shadowOffset, blur, phase1, phase2, phase3) {
        return `/* ==================== EFECTO CINEMÁTICO ==================== */
/* Sombra fija + Transición directa */
/* Duración: ${duration} segundos */

body.modo-visualizacion .cinematic-text {
    position: relative;
    display: inline;
    color: white;
    mix-blend-mode: multiply;
    text-shadow: ${shadowOffset}px 0 ${blur}px white;
    animation: cinematicClassic ${duration}s ease-in-out forwards;
}

@keyframes cinematicClassic {
    0% {
        color: white;
        text-shadow: ${shadowOffset}px 0 ${blur}px white;
    }
    ${phase2}% {
        color: white;
        text-shadow: ${shadowOffset}px 0 ${blur}px black;
    }
    ${phase3}% {
        color: black;
        text-shadow: ${shadowOffset}px 0 ${blur}px black;
    }
    100% {
        color: black;
        text-shadow: none;
    }
}`;
    }
    
    function applyToEditor() {
        const css = document.getElementById('cinematic-css-output').value;
        
        // Remover CSS anterior
        const oldStyle = document.getElementById('cinematic-dynamic-css');
        if (oldStyle) oldStyle.remove();
        
        // Aplicar nuevo CSS
        const style = document.createElement('style');
        style.id = 'cinematic-dynamic-css';
        style.textContent = css;
        document.head.appendChild(style);
        
        alert('CSS aplicado. Los textos con efecto cinemático usarán la nueva configuración.');
        closeEditor();
    }
    
    function generateSpecificKeyframes(type, duration, transTime) {
        const entryPct = ((transTime / duration) * 100).toFixed(1);
        const exitPct = (100 - ((transTime / duration) * 100)).toFixed(1);
        
        switch(type) {
            case 'slide-up':
                return `
/* Slide Up Animation */
@keyframes seqSlideUp {
    0% { color: white; transform: translateY(20px); }
    ${entryPct}% { color: white; transform: translateY(0); }
    ${exitPct}% { color: black; transform: translateY(0); }
    100% { color: black; transform: translateY(-20px); }
}`;
            case 'slide-left':
                return `
/* Slide Left Animation */
@keyframes seqSlideLeft {
    0% { color: white; transform: translateX(-30px); }
    ${entryPct}% { color: white; transform: translateX(0); }
    ${exitPct}% { color: black; transform: translateX(0); }
    100% { color: black; transform: translateX(30px); }
}`;
            case 'zoom':
                return `
/* Zoom Animation */
@keyframes seqZoom {
    0% { color: white; transform: scale(0.8); }
    ${entryPct}% { color: white; transform: scale(1); }
    ${exitPct}% { color: black; transform: scale(1); }
    100% { color: black; transform: scale(1.2); }
}`;
            case 'blur':
                return `
/* Blur Animation */
@keyframes seqBlur {
    0% { color: white; filter: blur(4px); }
    ${entryPct}% { color: white; filter: blur(0); }
    ${exitPct}% { color: black; filter: blur(0); }
    100% { color: black; filter: blur(4px); }
}`;
            default:
                return `
/* Fade Animation */
@keyframes seqFade {
    0% { color: white; }
    ${entryPct}% { color: white; }
    ${exitPct}% { color: black; }
    100% { color: black; }
}`;
        }
    }
    
    // Hacer disponibles globalmente
    window.openCinematicEditor = createCinematicEditor;
})();
