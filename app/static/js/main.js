/**
 * LL Writer - Punto de Entrada Principal
 * Integra todos los módulos de la biblioteca
 */

import { FileAPI } from './lib/api.js';
import { FileTree } from './lib/fileTree.js';
import { FileOperations, FileDialogs } from './lib/fileOperations.js';
import { DragDropManager, ContextMenu } from './lib/dragDrop.js';

class LLWriter {
    constructor(options = {}) {
        this.api = options.api || new FileAPI();
        this.container = options.container || document.querySelector('.app-container');

        // Módulos
        this.tree = null;
        this.fileOps = null;
        this.dragDrop = null;
        this.contextMenu = null;

        // Estado
        this.currentFile = null;
        this.autoSaveInterval = null;
        this.autoSaveDelay = options.autoSaveDelay || 30000;

        this.init();
    }

    init() {
        this.initFileTree();
        this.initFileOperations();
        this.initDragDrop();
        this.initContextMenu();
        this.initAutoSave();
        this.bindEvents();
    }

    initFileTree() {
        this.tree = new FileTree({
            container: document.getElementById('file-tree'),
            api: this.api,
            onSelect: (path) => this.openFile(path),
            onContextMenu: (data, event) => this.showContextMenu(data, event)
        });
    }

    initFileOperations() {
        this.fileOps = new FileOperations(this.api, {
            callbacks: {
                onSuccess: (data) => {
                    console.log('Operación exitosa:', data);
                    this.tree.refresh();
                },
                onError: (error) => {
                    console.error('Error:', error);
                    alert(`Error: ${error}`);
                }
            }
        });
    }

    initDragDrop() {
        const treeElement = document.getElementById('file-tree');
        if (treeElement) {
            this.dragDrop = new DragDropManager({
                fileOperations: this.fileOps,
                treeElement: treeElement,
                onDragStart: (data) => this.onDragStarted(data),
                onDragEnd: (data) => this.onDragEnded(data),
                onDrop: (data) => this.onDropped(data),
                onError: (error) => alert(error)
            });
        }
    }

    initContextMenu() {
        this.contextMenu = new ContextMenu({
            items: [],
            onSelect: (action, data) => this.handleContextAction(action, data)
        });
    }

    initAutoSave() {
        // Configurar guardado automático periódicamente
        this.autoSaveInterval = setInterval(() => {
            if (this.currentFile && this.editor) {
                this.saveCurrentFile();
            }
        }, this.autoSaveDelay);
    }

    bindEvents() {
        // Botones de acciones rápidas
        document.getElementById('btn-new-file')?.addEventListener('click', () => this.createNewFile());
        document.getElementById('btn-new-folder')?.addEventListener('click', () => this.createNewFolder());
        document.getElementById('btn-refresh')?.addEventListener('click', () => this.tree.refresh());
        document.getElementById('btn-toggle-sidebar')?.addEventListener('click', () => this.toggleSidebar());
        document.getElementById('btn-toggle-right-panel')?.addEventListener('click', () => this.toggleRightPanel());

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (e.ctrlKey || e.metaKey) {
                switch (e.key) {
                    case 's':
                        e.preventDefault();
                        this.saveCurrentFile();
                        break;
                    case 'n':
                        e.preventDefault();
                        this.createNewFile();
                        break;
                }
            }
        });
    }

    async openFile(path) {
        try {
            const result = await this.fileOps.loadFile(path);
            if (result.success) {
                this.currentFile = path;
                this.updateEditor(result.content, path);
            }
        } catch (error) {
            console.error('Error al abrir archivo:', error);
        }
    }

    updateEditor(content, path) {
        // Actualizar título del editor
        const titleElement = document.getElementById('current-file-title');
        if (titleElement) {
            titleElement.textContent = path.split('/').pop().replace('.html', '');
        }

        // Este método debe ser implementado según el editor usado
        // (TinyMCE, Quill, etc.)
        if (this.editor && this.editor.setContent) {
            this.editor.setContent(content);
        }
    }

    async saveCurrentFile() {
        if (!this.currentFile) return;

        let content = '';
        if (this.editor && this.editor.getContent) {
            content = this.editor.getContent();
        }

        const result = await this.fileOps.saveFile(this.currentFile, content, true);
        if (result.success) {
            this.showSaveIndicator();
        }
    }

    showSaveIndicator() {
        const indicator = document.querySelector('.status-saved');
        if (indicator) {
            indicator.style.opacity = '1';
            setTimeout(() => {
                indicator.style.opacity = '0.5';
            }, 2000);
        }
    }

    showContextMenu(data, event) {
        const items = ContextMenu.getDefaultItems(data.type);
        this.contextMenu.items = items;
        this.contextMenu.show(data, event.clientX, event.clientY);
    }

    async handleContextAction(action, data) {
        switch (action) {
            case 'open':
                if (data.type === 'file') {
                    this.openFile(data.path);
                } else {
                    this.tree.loadTree(data.path);
                }
                break;

            case 'rename':
                const newName = await FileDialogs.showRenameDialog(data.name);
                if (newName) {
                    await this.fileOps.rename(data.path, newName);
                }
                break;

            case 'move':
                const destino = await FileDialogs.showMoveDialog(data.path);
                if (destino !== null) {
                    await this.fileOps.move(data.path, destino);
                }
                break;

            case 'delete':
                const confirmed = FileDialogs.confirmDelete(data.name);
                if (confirmed) {
                    await this.fileOps.delete(data.path);
                }
                break;

            case 'new-file':
                const fileName = await FileDialogs.showCreateDialog('file');
                if (fileName) {
                    // Crear en el directorio donde estamos o en la carpeta seleccionada
                    const parentPath = data.type === 'folder' ? data.path : '';
                    await this.fileOps.createFile(fileName, parentPath);
                }
                break;

            case 'new-folder':
                const folderName = await FileDialogs.showCreateDialog('folder');
                if (folderName) {
                    const parentPath = data.type === 'folder' ? data.path : '';
                    await this.fileOps.createFolder(folderName, parentPath);
                }
                break;
        }
    }

    async createNewFile() {
        const name = await FileDialogs.showCreateDialog('file');
        if (name) {
            await this.fileOps.createFile(name);
        }
    }

    async createNewFolder() {
        const name = await FileDialogs.showCreateDialog('folder');
        if (name) {
            await this.fileOps.createFolder(name);
        }
    }

    toggleSidebar() {
        const sidebar = document.querySelector('.sidebar');
        sidebar?.classList.toggle('collapsed');
    }

    toggleRightPanel() {
        const panel = document.querySelector('.right-panel');
        panel?.classList.toggle('collapsed');
    }

    onDragStarted(data) {
        console.log('Drag started:', data);
    }

    onDragEnded(data) {
        console.log('Drag ended:', data);
    }

    onDropped(data) {
        console.log('Dropped:', data);
        this.tree.refresh();
    }

    setEditor(editor) {
        this.editor = editor;
    }

    destroy() {
        if (this.autoSaveInterval) {
            clearInterval(this.autoSaveInterval);
        }
    }
}

// Exportar para uso como módulo
export { LLWriter };

// También disponible globalmente
if (typeof window !== 'undefined') {
    window.LLWriter = LLWriter;
}

// Función de inicialización rápida
export function initLLWriter(containerSelector = '.app-container', options = {}) {
    return new LLWriter({
        container: document.querySelector(containerSelector),
        ...options
    });
}