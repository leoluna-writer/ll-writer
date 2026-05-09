// Override del menú contextual para controlar visibilidad según modo
document.addEventListener('DOMContentLoaded', function() {
    console.log('🔧 Inicializando override del menú contextual');
    
    // Función para remover menú contextual si estamos en modo visualización
    function removerMenuSiModoVisualizacion() {
        const modoEditor = window.estadoGlobal?.modoEditor || 'edicion';
        
        // Buscar y remover menú contextual si existe y estamos en modo visualización
        const contextMenu = document.getElementById('tiptap-context-menu');
        if (contextMenu && modoEditor === 'visualizacion') {
            console.log('🚫 Removiendo menú contextual en modo visualización');
            contextMenu.remove();
        }
    }
    
    // Observador de mutaciones para detectar cuando se crea el menú
    const observer = new MutationObserver(function(mutations) {
        mutations.forEach(function(mutation) {
            mutation.addedNodes.forEach(function(node) {
                // Si se agregó el menú contextual
                if (node.id === 'tiptap-context-menu') {
                    console.log('🔍 Menú contextual detectado:', node);
                    
                    // Verificar modo y remover si es necesario
                    const modoEditor = window.estadoGlobal?.modoEditor || 'edicion';
                    if (modoEditor === 'visualizacion') {
                        console.log('🚫 Modo visualización detectado, removiendo menú');
                        node.remove();
                        return;
                    }
                    
                    // Si estamos en modo edición, agregar clase para estilos
                    node.classList.add('modo-edicion-activo');
                }
            });
        });
    });
    
    // Configurar observador en el body para detectar nuevos elementos
    observer.observe(document.body, {
        childList: true,
        subtree: true
    });
    
    // Verificar periódicamente por si el observador falla
    setInterval(removerMenuSiModoVisualizacion, 100);
    
    // También verificar cuando cambia el modo
    const modoEditorSelect = document.getElementById('modo-editor');
    if (modoEditorSelect) {
        modoEditorSelect.addEventListener('change', function() {
            console.log('🔄 Modo cambiado, verificando menú contextual');
            setTimeout(removerMenuSiModoVisualizacion, 50);
        });
    }
    
    console.log('✅ Override del menú contextual inicializado');
});
