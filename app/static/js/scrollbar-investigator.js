// Investigador del scrollbar del editor para identificar su origen y control
document.addEventListener('DOMContentLoaded', function() {
    console.log('🔍 Iniciando investigación del scrollbar del editor');
    
    function investigarScrollbar() {
        const editor = document.getElementById('editor');
        if (!editor) {
            console.log('❌ Editor no encontrado');
            return;
        }
        
        console.log('🔍 Analizando scrollbar del editor...');
        
        // 1. Buscar el elemento ProseMirror
        const prosemirror = editor.querySelector('.ProseMirror');
        if (prosemirror) {
            console.log('✅ Elemento ProseMirror encontrado:', prosemirror);
            
            // 2. Verificar estilos computados
            const computedStyle = window.getComputedStyle(prosemirror);
            console.log('📊 Estilos computados del scrollbar:');
            console.log('  - scrollbar-width:', computedStyle.scrollbarWidth);
            console.log('  - scrollbar-color:', computedStyle.scrollbarColor);
            console.log('  - overflow-y:', computedStyle.overflowY);
            console.log('  - overflow-x:', computedStyle.overflowX);
            
            // 3. Verificar si tiene estilos inline
            console.log('🎯 Estilos inline:', prosemirror.getAttribute('style'));
            
            // 4. Verificar reglas CSS específicas
            const rules = Array.from(document.styleSheets).flatMap(sheet => {
                try {
                    return Array.from(sheet.cssRules);
                } catch (e) {
                    return [];
                }
            });
            
            const scrollbarRules = rules.filter(rule => {
                return rule.selectorText && (
                    rule.selectorText.includes('.ProseMirror') ||
                    rule.selectorText.includes('::-webkit-scrollbar')
                );
            });
            
            console.log('📋 Reglas CSS de scrollbar encontradas:', scrollbarRules.length);
            scrollbarRules.forEach((rule, index) => {
                console.log(`  ${index + 1}. ${rule.selectorText}:`, rule.cssText);
            });
            
            // 5. Verificar si el scrollbar es visible
            const hasVerticalScrollbar = prosemirror.scrollHeight > prosemirror.clientHeight;
            const hasHorizontalScrollbar = prosemirror.scrollWidth > prosemirror.clientWidth;
            
            console.log('📏 Dimensiones del editor:');
            console.log('  - scrollHeight:', prosemirror.scrollHeight);
            console.log('  - clientHeight:', prosemirror.clientHeight);
            console.log('  - scrollWidth:', prosemirror.scrollWidth);
            console.log('  - clientWidth:', prosemirror.clientWidth);
            console.log('  - Scrollbar vertical visible:', hasVerticalScrollbar);
            console.log('  - Scrollbar horizontal visible:', hasHorizontalScrollbar);
            
            // 6. Intentar forzar estilo de scrollbar
            console.log('🔧 Intentando aplicar estilo directo...');
            const originalStyle = prosemirror.getAttribute('style');
            
            // Aplicar estilo inline para probar
            prosemirror.style.setProperty('--scrollbar-track', 'red', 'important');
            prosemirror.style.backgroundColor = 'rgba(255, 0, 0, 0.1)';
            
            setTimeout(() => {
                console.log('🧪 Verificando si el estilo inline funciona...');
                const newComputedStyle = window.getComputedStyle(prosemirror);
                console.log('  - Nuevo scrollbar-color:', newComputedStyle.scrollbarColor);
                console.log('  - Nuevo background:', newComputedStyle.backgroundColor);
                
                // Restaurar estilo original
                if (originalStyle) {
                    prosemirror.setAttribute('style', originalStyle);
                } else {
                    prosemirror.removeAttribute('style');
                }
            }, 2000);
            
        } else {
            console.log('❌ Elemento ProseMirror no encontrado dentro del editor');
        }
    }
    
    // Esperar a que el editor esté completamente cargado
    setTimeout(() => {
        investigarScrollbar();
    }, 2000);
    
    // También investigar cuando cambia el modo
    const modoEditorSelect = document.getElementById('modo-editor');
    if (modoEditorSelect) {
        modoEditorSelect.addEventListener('change', () => {
            setTimeout(investigarScrollbar, 500);
        });
    }
    
    console.log('✅ Investigador del scrollbar inicializado');
});
