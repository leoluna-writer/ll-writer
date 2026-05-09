# Tutorial Google Docs Clone - Tiptap Editor

## Instalación de Tiptap

```bash
npm install @tiptap/react@2.10.2 @tiptap/prosemirror@2.10.2 @tiptap/starter-kit@2.10.2 --legacy-peer-deps
```

**Versión importante:** Usar 2.10.2 para evitar problemas de compatibilidad.

## Configuración Básica del Editor

### Componente Editor
```typescript
'use client';

import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';

export const Editor = () => {
  const editor = useEditor({
    extensions: [StarterKit],
    content: '<p>Hello World!</p>',
  });

  return <EditorContent editor={editor} />;
};
```

## Estilizado del Editor (Apariencia de Hoja A4)

### Estilos del contenedor externo
```typescript
<div className="min-h-screen bg-fafbfd">
  <div className="size-full overflow-x-auto bg-f9fbfd px-4 py-4 print:px-0 print:bg-white print:overflow-visible">
    <div className="min-w-[816px] flex justify-center py-4 print:py-0 mx-auto print:min-w-0 print:w-full">
      {/* Editor aquí */}
    </div>
  </div>
</div>
```

### Estilos del editor interno
```typescript
<EditorContent
  editor={editor}
  className="focus:outline-none print:border-0 bg-white border-c7c7c7 flex flex-col min-h-[1054px] w-[816px] pt-10 pr-14 pb-10 cursor-text"
  style={{
    paddingLeft: '56px',
    paddingRight: '56px',
  }}
/>
```

**Dimensiones A4:**
- Ancho: 816px
- Altura mínima: 1054px
- Padding horizontal: 56px (dinámico para márgenes)

## Extensiones del Starter Kit

El Starter Kit incluye:
- **Nodes:** Blockquote, BulletList, CodeBlock, Document, HardBreak, Heading, HorizontalRule, Image, ListItem, OrderedList, Paragraph, Table
- **Marks:** Bold, Code, Italic, Strike
- **Extensions:** History, DropCursor

## Extensiones Adicionales Instaladas

### Task List (Checklists)
```bash
npm install @tiptap/extension-task-list@2.10.2 @tiptap/extension-task-item@2.10.2 --legacy-peer-deps
```

```typescript
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';

// En useEditor
extensions: [
  StarterKit,
  TaskItem.configure({ nested: true }),
  TaskList,
]
```

**Estilos CSS para Task List:**
```css
.tiptap ul[data-type="taskList"] {
  list-style: none;
  padding: 0;
}

.tiptap ul[data-type="taskList"] li {
  display: flex;
  align-items: flex-start;
}

.tiptap ul[data-type="taskList"] li > label {
  flex: 0 0 auto;
  margin-right: 0.5rem;
  user-select: none;
}

.tiptap ul[data-type="taskList"] li > div {
  flex: 1 1 auto;
}

.tiptap ul[data-type="taskList"] li input[type="checkbox"] {
  cursor: pointer;
}
```

### Tablas
```bash
npm install @tiptap/extension-table@2.10.2 --legacy-peer-deps
```

```typescript
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';

extensions: [
  StarterKit,
  Table.configure({
    resizable: true,
  }),
  TableRow,
  TableHeader,
  TableCell,
]
```

### Imágenes
```bash
npm install @tiptap/extension-image@2.10.2 --legacy-peer-deps
```

```typescript
import Image from '@tiptap/extension-image';

extensions: [
  StarterKit,
  Image.configure({
    inline: true,
    allowBase64: true,
  }),
]
```

### Resize de Imágenes (paquete no oficial)
```bash
npm install @tiptap/extension-resize-image@1.2.1 --legacy-peer-deps
```

```typescript
import ImageResize from '@tiptap/extension-resize-image';

extensions: [
  StarterKit,
  Image,
  ImageResize,
]
```

## Estilos CSS para Tiptap

### Listas
```css
.tiptap ul {
  list-style-type: disc;
  padding: 0.25rem 1rem;
}

.tiptap ol {
  list-style-type: decimal;
  padding: 0.25rem 1rem;
}

.tiptap ul,
.tiptap ol {
  margin: 0.25em 0;
}
```

### Headings
```css
.tiptap h1 {
  font-size: 2.25em;
  margin-top: 0.5em;
  margin-bottom: 0.5em;
}

.tiptap h2 {
  font-size: 1.75em;
  margin-top: 0.5em;
  margin-bottom: 0.5em;
}

.tiptap h3 {
  font-size: 1.5em;
  margin-top: 0.5em;
  margin-bottom: 0.5em;
}

.tiptap h4,
.tiptap h5,
.tiptap h6 {
  font-size: 1.25em;
  margin-top: 0.5em;
  margin-bottom: 0.5em;
}
```

### Tablas
```css
.tiptap table {
  border-collapse: collapse;
  table-layout: fixed;
  width: 100%;
  margin: 0;
  overflow: hidden;
}

.tiptap table td,
.tiptap table th {
  min-width: 1em;
  border: 2px solid #c7c7c7;
  padding: 3px 5px;
  vertical-align: top;
  box-sizing: border-box;
  position: relative;
}

.tiptap table th {
  font-weight: bold;
  text-align: left;
  background-color: #f1f4f9;
}

.tiptap .selectedCell:after {
  z-index: 2;
  position: absolute;
  content: "";
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background: rgba(200, 200, 255, 0.4);
  pointer-events: none;
}

.tiptap .column-resize-handle {
  position: absolute;
  right: -2px;
  top: 0;
  bottom: -2px;
  width: 4px;
  background-color: #adf;
  pointer-events: none;
}
```

### Imágenes
```css
.tiptap img {
  max-width: 100%;
  height: auto;
  border-radius: 0.375rem;
}

.tiptap .ProseMirror-selectednode {
  outline: 3px solid #68cef8;
}
```

## onCreate Prop

Para acceder al editor cuando se crea:
```typescript
const editor = useEditor({
  extensions: [StarterKit],
  content: '<p>Hello World!</p>',
  onCreate: ({ editor }) => {
    // Editor está disponible aquí
    console.log('Editor created:', editor);
  },
});
```

## Autofocus

Mejora la experiencia al abrir un documento:
```typescript
const editor = useEditor({
  extensions: [StarterKit],
  content: '<p>Hello World!</p>',
  autofocus: true, // El cursor se posiciona automáticamente
});
```

## Atajos de Teclado (Starter Kit)
- **Cmd/Ctrl + B**: Bold
- **Cmd/Ctrl + I**: Italic
- **Cmd/Ctrl + U**: Underline
- **Cmd/Ctrl + S**: Strike
- **Cmd/Ctrl + Z**: Undo
- **Cmd/Ctrl + Shift + Z**: Redo
- **- + espacio**: Bullet list
- **1. + espacio**: Ordered list
- **[] + espacio**: Task list
- **# + espacio**: Heading 1
- **## + espacio**: Heading 2
- etc.
