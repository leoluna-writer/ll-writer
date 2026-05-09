// Manejador del modo de editor (edición/visualización)
document.addEventListener('DOMContentLoaded', function() {
    console.log('🔧 Inicializando manejador del modo de editor');
    
    // Buscar el select del modo de editor
    const modoEditorSelect = document.getElementById('modo-editor');
    if (!modoEditorSelect) {
        console.error('❌ No se encontró el select #modo-editor');
        return;
    }
    
    console.log('✅ Select #modo-editor encontrado');
    
    // Establecer el valor inicial desde el estado global
    if (window.estadoGlobal && window.estadoGlobal.modoEditor) {
        modoEditorSelect.value = window.estadoGlobal.modoEditor;
        console.log('📋 Valor inicial establecido:', window.estadoGlobal.modoEditor);
    }
    
    // Event listener para cambios en el modo
    modoEditorSelect.addEventListener('change', function(e) {
        const nuevoModo = e.target.value;
        console.log('🔄 Cambio de modo detected:', nuevoModo);
        
        // Actualizar el estado global
        if (window.estadoGlobal) {
            window.estadoGlobal.modoEditor = nuevoModo;
            console.log('✅ Estado global actualizado:', window.estadoGlobal.modoEditor);
        }
        
        // Aplicar el modo al editor
        aplicarModoEditor(nuevoModo);
    });
    
    // Función para aplicar el modo del editor
    function aplicarModoEditor(modo) {
        console.log('🎯 Aplicando modo:', modo);
        
        // Actualizar clases del body para estilos CSS
        document.body.classList.remove('modo-edicion', 'modo-visualizacion');
        document.body.classList.add('modo-' + modo);
        
        // Manejar el editor Tiptap
        if (window.tiptapEditor) {
            console.log('📝 Editor Tiptap encontrado, aplicando modo');
            
            if (modo === 'visualizacion') {
                // Modo visualización: no editable
                window.tiptapEditor.setEditable(false);
                console.log('🔒 Editor puesto en modo solo lectura');
                
                // Ocultar toolbar de edición
                const toolbar = document.getElementById('editor-toolbar');
                if (toolbar) {
                    toolbar.style.display = 'none';
                    console.log('👁️ Toolbar oculto en modo visualización');
                }
                
                // Aplicar estilos de visualización
                aplicarEstilosVisualizacion();
                
            } else {
                // Modo edición: editable
                window.tiptapEditor.setEditable(true);
                console.log('✏️ Editor puesto en modo edición');
                
                // Mostrar toolbar de edición
                const toolbar = document.getElementById('editor-toolbar');
                if (toolbar) {
                    toolbar.style.display = '';
                    console.log('🔧 Toolbar visible en modo edición');
                }
                
                // Remover estilos de visualización
                removerEstilosVisualizacion();
            }
        } else {
            console.warn('⚠️ Editor Tiptap no encontrado');
        }
        
        // Guardar preferencia en localStorage
        localStorage.setItem('ll-writer-modo-editor', modo);
        console.log('💾 Preferencia guardada en localStorage');
    }
    
    // Función para aplicar estilos de visualización
    function aplicarEstilosVisualizacion() {
        const editor = document.getElementById('editor');
        if (editor) {
            // Estilos para modo visualización
            editor.style.backgroundColor = 'var(--page-bg)';
            editor.style.padding = '60px';
            editor.style.maxWidth = '800px';
            editor.style.margin = '0 auto';
            editor.style.fontFamily = 'Georgia, serif';
            editor.style.lineHeight = '1.8';
            editor.style.fontSize = '18px';
            editor.style.color = 'var(--text-primary)';
            editor.style.border = 'none';
            editor.style.boxShadow = 'none';
            console.log('🎨 Estilos de visualización aplicados');
        }
    }
    
    // Función para remover estilos de visualización
    function removerEstilosVisualizacion() {
        const editor = document.getElementById('editor');
        if (editor) {
            // Restaurar estilos por defecto
            editor.style.padding = '';
            editor.style.maxWidth = '';
            editor.style.margin = '';
            editor.style.fontFamily = '';
            editor.style.lineHeight = '';
            editor.style.fontSize = '';
            editor.style.border = '';
            editor.style.boxShadow = '';
            console.log('🧹 Estilos de visualización removidos');
        }
    }
    
    // Función para inicializar el modo desde localStorage o estado global
    function inicializarModo() {
        const modoGuardado = localStorage.getItem('ll-writer-modo-editor');
        const modoGlobal = window.estadoGlobal?.modoEditor;
        const modoInicial = modoGuardado || modoGlobal || 'edicion';
        
        console.log('🚀 Modo inicial:', modoInicial);
        
        // Establecer en el select
        modoEditorSelect.value = modoInicial;
        
        // Aplicar el modo
        aplicarModoEditor(modoInicial);
    }
    
    // Esperar a que el editor esté completamente inicializado
    setTimeout(() => {
        inicializarModo();
    }, 1500);
    
    // Exponer funciones globalmente
    window.aplicarModoEditor = aplicarModoEditor;
    window.inicializarModoEditor = inicializarModo;
    
    console.log('✅ Manejador del modo de editor inicializado');
});
