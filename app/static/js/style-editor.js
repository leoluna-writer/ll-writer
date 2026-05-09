// Editor de estilos CSS visual para el editor Tiptap

let currentStyles = null;
let currentStyleKey = null;
let currentAlign = 'left';

// Cargar configuración de estilos
async function loadStyleConfig() {
    try {
        const response = await fetch('/static/config/editor-styles.json');
        const config = await response.json();
        currentStyles = config.styles;
        return config.styles;
    } catch (error) {
        console.error('Error al cargar configuración de estilos:', error);
        return null;
    }
}

// Convertir objeto de propiedades a string CSS
function propertiesToCSS(properties) {
    return Object.entries(properties)
        .map(([key, value]) => `${key}: ${value};`)
        .join('\n');
}

// Convertir string CSS a objeto de propiedades
function cssToProperties(cssString) {
    const properties = {};
    const lines = cssString.split(';');
    lines.forEach(line => {
        const trimmed = line.trim();
        if (trimmed) {
            const [key, ...valueParts] = trimmed.split(':');
            if (key && valueParts.length > 0) {
                properties[key.trim()] = valueParts.join(':').trim();
            }
        }
    });
    return properties;
}

// Aplicar cambios de estilo al CSS dinámico
function applyStyleToCSS(styleKey, properties) {
    const styleConfig = currentStyles[styleKey];
    if (!styleConfig) return;

    const selector = styleConfig.selector;
    const cssString = propertiesToCSS(properties);
    
    // Buscar o crear un elemento style dinámico
    let dynamicStyle = document.getElementById('dynamic-editor-styles');
    if (!dynamicStyle) {
        dynamicStyle = document.createElement('style');
        dynamicStyle.id = 'dynamic-editor-styles';
        document.head.appendChild(dynamicStyle);
    }
    
    // Actualizar o agregar la regla CSS
    let cssRules = dynamicStyle.textContent;
    const rulePattern = new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{[^}]*\\}`, 'g');
    
    const newRule = `${selector} {\n${cssString}\n}`;
    
    if (rulePattern.test(cssRules)) {
        cssRules = cssRules.replace(rulePattern, newRule);
    } else {
        cssRules += '\n' + newRule;
    }
    
    dynamicStyle.textContent = cssRules;
}

// Actualizar vista previa en tiempo real
function updatePreview() {
    const preview = document.getElementById('estilo-preview');
    if (!preview) return;
    
    const fontSize = document.getElementById('style-font-size').value;
    const fontWeight = document.getElementById('style-font-weight').value;
    const fontStyle = document.getElementById('style-font-style').value;
    const lineHeight = document.getElementById('style-line-height').value;
    const letterSpacing = document.getElementById('style-letter-spacing').value;
    const wordSpacing = document.getElementById('style-word-spacing').value;
    const paragraphSpacing = document.getElementById('style-paragraph-spacing').value;
    const textAlign = currentAlign;
    const textIndent = document.getElementById('style-text-indent').value;
    const marginLeft = document.getElementById('style-margin-left').value;
    const marginRight = document.getElementById('style-margin-right').value;
    const maxWidth = document.getElementById('style-max-width').value;
    const color = document.getElementById('style-color').value;
    
    preview.style.fontSize = fontSize ? fontSize + 'px' : '';
    preview.style.fontWeight = fontWeight;
    preview.style.fontStyle = fontStyle;
    preview.style.lineHeight = lineHeight;
    preview.style.letterSpacing = letterSpacing ? letterSpacing + 'px' : '';
    preview.style.wordSpacing = wordSpacing ? wordSpacing + 'px' : '';
    preview.style.marginBottom = paragraphSpacing ? paragraphSpacing + 'px' : '';
    preview.style.textAlign = textAlign;
    preview.style.textIndent = textIndent ? textIndent + 'em' : '';
    preview.style.marginLeft = marginLeft ? marginLeft + 'px' : '';
    preview.style.marginRight = marginRight ? marginRight + 'px' : '';
    preview.style.maxWidth = maxWidth ? maxWidth + '%' : '';
    preview.style.color = color;
}

// Cargar estilo en el editor visual
function loadStyleToEditor(styleKey) {
    const styleConfig = currentStyles[styleKey];
    if (!styleConfig) return;
    
    const properties = styleConfig.properties;
    
    // Mapear propiedades CSS a inputs
    // Extraer tamaño de fuente
    const fontSize = properties['font-size'] || '16px';
    document.getElementById('style-font-size').value = parseInt(fontSize) || 16;
    
    // Peso de fuente
    document.getElementById('style-font-weight').value = properties['font-weight'] || 'normal';
    
    // Estilo (italica)
    document.getElementById('style-font-style').value = properties['font-style'] || 'normal';
    
    // Line height
    document.getElementById('style-line-height').value = properties['line-height'] || '1.6';
    
    // Letter spacing
    const letterSpacing = properties['letter-spacing'] || '0px';
    document.getElementById('style-letter-spacing').value = parseFloat(letterSpacing) || 0;
    
    // Word spacing
    const wordSpacing = properties['word-spacing'] || '0px';
    document.getElementById('style-word-spacing').value = parseFloat(wordSpacing) || 0;
    
    // Paragraph spacing (margin)
    const margin = properties['margin'] || '1em 0';
    const marginParts = margin.split(' ');
    document.getElementById('style-paragraph-spacing').value = parseFloat(marginParts[0]) || 16;
    
    // Alineación
    currentAlign = properties['text-align'] || 'left';
    updateAlignButtons();
    
    // Sangría
    const textIndent = properties['text-indent'] || '0em';
    document.getElementById('style-text-indent').value = parseFloat(textIndent) || 0;
    
    // Márgenes
    const marginLeft = properties['margin-left'] || '0px';
    const marginRight = properties['margin-right'] || '0px';
    document.getElementById('style-margin-left').value = parseFloat(marginLeft) || 0;
    document.getElementById('style-margin-right').value = parseFloat(marginRight) || 0;
    
    // Ancho máximo
    const maxWidth = properties['max-width'] || '100%';
    document.getElementById('style-max-width').value = parseFloat(maxWidth) || 100;
    
    // Color
    document.getElementById('style-color').value = properties['color'] || '#2c2c2c';
    
    document.getElementById('estilo-editor').style.display = 'block';
    
    currentStyleKey = styleKey;
    updatePreview();
}

// Actualizar botones de alineación
function updateAlignButtons() {
    document.querySelectorAll('[data-align]').forEach(btn => {
        const align = btn.dataset.align;
        if (align === currentAlign) {
            btn.style.background = 'var(--accent-color)';
            btn.style.color = 'white';
        } else {
            btn.style.background = '';
            btn.style.color = '';
        }
    });
}

// Obtener propiedades desde los inputs visuales
function getPropertiesFromInputs() {
    const properties = {};
    
    const fontSize = document.getElementById('style-font-size').value;
    if (fontSize) properties['font-size'] = fontSize + 'px';
    
    const fontWeight = document.getElementById('style-font-weight').value;
    if (fontWeight) properties['font-weight'] = fontWeight;
    
    const fontStyle = document.getElementById('style-font-style').value;
    if (fontStyle !== 'normal') properties['font-style'] = fontStyle;
    
    const lineHeight = document.getElementById('style-line-height').value;
    if (lineHeight) properties['line-height'] = lineHeight;
    
    const letterSpacing = document.getElementById('style-letter-spacing').value;
    if (letterSpacing && parseFloat(letterSpacing) !== 0) properties['letter-spacing'] = letterSpacing + 'px';
    
    const wordSpacing = document.getElementById('style-word-spacing').value;
    if (wordSpacing && parseFloat(wordSpacing) !== 0) properties['word-spacing'] = wordSpacing + 'px';
    
    const paragraphSpacing = document.getElementById('style-paragraph-spacing').value;
    if (paragraphSpacing) properties['margin'] = paragraphSpacing + 'px 0';
    
    properties['text-align'] = currentAlign;
    
    const textIndent = document.getElementById('style-text-indent').value;
    if (textIndent && parseFloat(textIndent) !== 0) properties['text-indent'] = textIndent + 'em';
    
    const marginLeft = document.getElementById('style-margin-left').value;
    if (marginLeft && parseFloat(marginLeft) !== 0) properties['margin-left'] = marginLeft + 'px';
    
    const marginRight = document.getElementById('style-margin-right').value;
    if (marginRight && parseFloat(marginRight) !== 0) properties['margin-right'] = marginRight + 'px';
    
    const maxWidth = document.getElementById('style-max-width').value;
    if (maxWidth && parseFloat(maxWidth) !== 100) properties['max-width'] = maxWidth + '%';
    
    const color = document.getElementById('style-color').value;
    if (color) properties['color'] = color;
    
    return properties;
}

// Inicializar editor de estilos visual
async function initStyleEditor() {
    const styleSelector = document.getElementById('estilo-selector');
    const aplicarBtn = document.getElementById('btn-aplicar-estilo');
    const guardarBtn = document.getElementById('btn-guardar-estilos');
    const verPreviewBtn = document.getElementById('btn-ver-preview');
    const previewModal = document.getElementById('modal-preview-estilo');
    
    // Cargar configuración
    await loadStyleConfig();
    
    // Event listener para abrir modal de vista previa
    if (verPreviewBtn) {
        verPreviewBtn.addEventListener('click', () => {
            previewModal.classList.add('active');
            updatePreview();
        });
    }
    
    // Cerrar modal con botón de cerrar
    const closeBtn = previewModal.querySelector('.modal-close');
    if (closeBtn) {
        closeBtn.addEventListener('click', () => {
            previewModal.classList.remove('active');
        });
    }
    
    // Cerrar modal al hacer clic fuera
    previewModal.addEventListener('click', (e) => {
        if (e.target === previewModal) {
            previewModal.classList.remove('active');
        }
    });
    
    // Event listener para selector de estilos
    styleSelector.addEventListener('change', (e) => {
        const styleKey = e.target.value;
        if (styleKey) {
            loadStyleToEditor(styleKey);
        } else {
            document.getElementById('estilo-editor').style.display = 'none';
        }
    });
    
    // Event listeners para actualización en tiempo real de la vista previa
    const inputIds = [
        'style-font-size', 'style-font-weight', 'style-font-style',
        'style-line-height', 'style-letter-spacing', 'style-word-spacing', 'style-paragraph-spacing',
        'style-text-indent', 'style-margin-left', 'style-margin-right', 'style-max-width', 'style-color'
    ];
    
    inputIds.forEach(id => {
        const input = document.getElementById(id);
        if (input) {
            input.addEventListener('input', updatePreview);
        }
    });
    
    // Event listeners para botones de alineación
    document.querySelectorAll('[data-align]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            currentAlign = e.target.dataset.align;
            updateAlignButtons();
            updatePreview();
        });
    });
    
    // Event listener para aplicar cambios
    aplicarBtn.addEventListener('click', () => {
        if (!currentStyleKey) return;
        
        const properties = getPropertiesFromInputs();
        
        // Actualizar configuración en memoria
        currentStyles[currentStyleKey].properties = properties;
        
        // Aplicar cambios al CSS dinámico
        applyStyleToCSS(currentStyleKey, properties);
        
        alert('Estilo aplicado correctamente');
    });
    
    // Event listener para guardar estilos (requiere backend)
    guardarBtn.addEventListener('click', async () => {
        if (!currentStyles) return;
        
        try {
            const response = await fetch('/api/save-styles', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ styles: currentStyles }),
            });
            
            if (response.ok) {
                alert('Estilos guardados correctamente');
            } else {
                alert('Error al guardar estilos');
            }
        } catch (error) {
            console.error('Error al guardar estilos:', error);
            alert('Error al guardar estilos. Verifica que el backend esté configurado.');
        }
    });
}

// Inicializar cuando el DOM esté listo
document.addEventListener('DOMContentLoaded', () => {
    // Verificar si estamos en la página del editor
    if (document.getElementById('estilo-selector')) {
        initStyleEditor();
    }
});
