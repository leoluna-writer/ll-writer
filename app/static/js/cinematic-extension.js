// Extensión CinematicMark para Tiptap - Cargar después de tiptap-editor.bundle.js
// Esta extensión se registra dinámicamente en el editor

(function() {
    'use strict';

    // Esperar a que TiptapEditor esté disponible
    function initCinematicExtension() {
        if (!window.TiptapEditor || !window.TiptapEditor.Editor) {
            console.log('Esperando TiptapEditor...');
            setTimeout(initCinematicExtension, 100);
            return;
        }

        const { Mark } = window.TiptapEditor;

        if (!Mark) {
            console.error('Mark no disponible en TiptapEditor');
            return;
        }

        // Crear la extensión CinematicMark
        const CinematicMark = Mark.create({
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

        // Guardar la extensión globalmente para que pueda usarse
        window.CinematicMark = CinematicMark;
        console.log('CinematicMark registrado correctamente');
    }

    // Iniciar cuando el DOM esté listo
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initCinematicExtension);
    } else {
        initCinematicExtension();
    }
})();
