// Integración de ICE con TinyMCE
// Este archivo crea un wrapper para usar ICE con TinyMCE moderno

class IceTinyMCEIntegration {
    constructor(editor) {
        this.editor = editor;
        this.tracker = null;
        this.isTracking = false;
        this.currentUser = {
            id: 'user-' + Date.now(),
            name: 'Usuario'
        };
    }

    init() {
        // Esperar a que el editor esté completamente inicializado
        // Usar setTimeout para asegurar que el DOM esté listo
        setTimeout(() => {
            this.setupICE();
        }, 100);
    }

    setupICE() {
        const editorElement = this.editor.getBody();
        
        if (!editorElement) {
            console.error('Elemento del editor no encontrado');
            return;
        }
        
        // Inicializar ICE
        this.tracker = new ice.InlineChangeEditor({
            element: editorElement,
            handleEvents: true,
            currentUser: this.currentUser,
            isTracking: false,
            changeIdAttribute: 'data-cid',
            userIdAttribute: 'data-userid',
            userNameAttribute: 'data-username',
            timeAttribute: 'data-time',
            deleteTag: 'del',
            insertTag: 'ins',
            deleteClass: 'del',
            insertClass: 'ins'
        });

        this.tracker.startTracking();
        console.log('ICE tracker inicializado correctamente');
    }

    toggleTracking() {
        if (!this.tracker) {
            console.error('ICE tracker no inicializado, intentando inicializar...');
            this.setupICE();
            if (!this.tracker) {
                console.error('No se pudo inicializar ICE tracker');
                return false;
            }
        }

        this.isTracking = !this.isTracking;
        
        if (this.isTracking) {
            this.tracker.enableChangeTracking();
            console.log('ICE tracking habilitado');
        } else {
            this.tracker.disableChangeTracking();
            console.log('ICE tracking deshabilitado');
        }

        return this.isTracking;
    }

    getChanges() {
        if (!this.tracker) return [];
        return this.tracker.getChanges();
    }

    acceptChange(changeId) {
        if (!this.tracker) return;
        this.tracker.acceptChange(changeId);
    }

    rejectChange(changeId) {
        if (!this.tracker) return;
        this.tracker.rejectChange(changeId);
    }

    acceptAll() {
        if (!this.tracker) return;
        this.tracker.acceptAll();
    }

    rejectAll() {
        if (!this.tracker) return;
        this.tracker.rejectAll();
    }

    getCleanContent() {
        if (!this.tracker) return this.editor.getContent();
        return this.tracker.getCleanContent();
    }

    setCurrentUser(user) {
        this.currentUser = user;
        if (this.tracker) {
            this.tracker.setCurrentUser(user);
        }
    }
}

// Exponer globalmente
window.IceTinyMCEIntegration = IceTinyMCEIntegration;
