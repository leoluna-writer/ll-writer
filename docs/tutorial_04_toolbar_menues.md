# Tutorial Google Docs Clone - Toolbar y Menús

## Componente Toolbar

### Botón de Toolbar
```typescript
'use client';

import { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ToolbarButtonProps {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  isActive?: boolean;
}

export const ToolbarButton = ({ icon: Icon, label, onClick, isActive }: ToolbarButtonProps) => {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex items-center gap-2 px-3 py-1.5 rounded-md hover:bg-gray-100',
        isActive && 'bg-gray-200'
      )}
    >
      <Icon className="size-4" />
      <span className="text-sm">{label}</span>
    </button>
  );
};
```

### Estructura del Toolbar
```typescript
'use client';

import { ToolbarButton } from './toolbar-button';
import { Undo2, Redo2, Bold, Italic, Underline, Strikethrough } from 'lucide-react';

interface Section {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  isActive?: boolean;
}

export const Toolbar = () => {
  const sections: Section[][] = [
    [
      {
        label: 'Undo',
        icon: Undo2,
        onClick: () => console.log('Undo clicked'),
      },
      {
        label: 'Redo',
        icon: Redo2,
        onClick: () => console.log('Redo clicked'),
      },
    ],
    [
      {
        label: 'Bold',
        icon: Bold,
        onClick: () => console.log('Bold clicked'),
      },
      {
        label: 'Italic',
        icon: Italic,
        onClick: () => console.log('Italic clicked'),
      },
      {
        label: 'Underline',
        icon: Underline,
        onClick: () => console.log('Underline clicked'),
      },
      {
        label: 'Strikethrough',
        icon: Strikethrough,
        onClick: () => console.log('Strikethrough clicked'),
      },
    ],
  ];

  return (
    <div className="bg-f1f4f9 px-2.5 py-0.5 rounded-2xl min-h-10 flex items-center gap-0.5 overflow-x-auto">
      {sections.map((section, sectionIndex) => (
        <div key={sectionIndex} className="flex items-center gap-0.5">
          {section.map((item) => (
            <ToolbarButton key={item.label} {...item} />
          ))}
        </div>
      ))}
    </div>
  );
};
```

## Utilidad cn (className merge)

Proporcionada por ShadCN, fusiona clases de Tailwind correctamente:
```typescript
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
```

**Por qué usarla:**
- Resuelve conflictos de prioridad de clases de Tailwind
- Maneja clases condicionales correctamente
- Sintaxis limpia para clases dinámicas

## Estado Global con Zustand

### Instalación
```bash
npm install zustand@5.0.1 --legacy-peer-deps
```

### Store del Editor
```typescript
// store/use-editor-store.ts
import { create } from 'zustand';
import type { Editor } from '@tiptap/react';

interface EditorState {
  editor: Editor | null;
  setEditor: (editor: Editor | null) => void;
}

export const useEditorStore = create<EditorState>((set) => ({
  editor: null,
  setEditor: (editor) => set({ editor }),
}));
```

### Uso en el Editor
```typescript
import { useEditorStore } from '@/store/use-editor-store';

const editor = useEditor({
  extensions: [StarterKit],
  content: '<p>Hello World!</p>',
  onCreate: ({ editor }) => {
    useEditorStore.getState().setEditor(editor);
  },
});
```

### Uso en el Toolbar
```typescript
import { useEditorStore } from '@/store/use-editor-store';

const { editor } = useEditorStore();

const handleUndo = () => {
  editor?.chain().focus().undo().run();
};

const handleRedo = () => {
  editor?.chain().focus().redo().run();
};
```

## Comandos de Tiptap

### Formato de texto
```typescript
editor?.chain().focus().toggleBold().run();
editor?.chain().focus().toggleItalic().run();
editor?.chain().focus().toggleUnderline().run();
editor?.chain().focus().toggleStrike().run();
editor?.chain().focus().toggleCode().run();
```

### Headings
```typescript
editor?.chain().focus().toggleHeading({ level: 1 }).run();
editor?.chain().focus().toggleHeading({ level: 2 }).run();
editor?.chain().focus().toggleHeading({ level: 3 }).run();
```

### Listas
```typescript
editor?.chain().focus().toggleBulletList().run();
editor?.chain().focus().toggleOrderedList().run();
editor?.chain().focus().toggleTaskList().run();
```

### Alineación
```typescript
editor?.chain().focus().setTextAlign('left').run();
editor?.chain().focus().setTextAlign('center').run();
editor?.chain().focus().setTextAlign('right').run();
editor?.chain().focus().setTextAlign('justify').run();
```

### Deshacer/Rehacer
```typescript
editor?.chain().focus().undo().run();
editor?.chain().focus().redo().run();
```

### Borrar formato
```typescript
editor?.chain().focus().unsetAllMarks().run();
editor?.chain().focus().clearNodes().run();
```

## Navbar con Menús

### Estructura del Navbar
```typescript
'use client';

import { Inbox, Bell, User } from 'lucide-react';
import { InboxMenu } from './inbox-menu';

export const Navbar = () => {
  return (
    <nav className="bg-white border-b px-4 py-2 flex items-center justify-between">
      <div className="flex items-center gap-4">
        {/* Menús aquí */}
      </div>
      <div className="flex items-center gap-4">
        <InboxMenu />
        <User className="size-5" />
      </div>
    </nav>
  );
};
```

### Menú de Archivo (File)
```typescript
import { Printer, FileText, Download } from 'lucide-react';

// Dentro del navbar
<MenuBar>
  <MenuBarTrigger>File</MenuBarTrigger>
  <MenuBarContent>
    <MenuBarItem icon={<Printer className="size-4 mr-2" />} onClick={handlePrint}>
      Print
    </MenuBarItem>
    <MenuBarShortcut>⌘P</MenuBarShortcut>
    <MenuBarItem icon={<FileText className="size-4 mr-2" />} onClick={handleExport}>
      Export
    </MenuBarItem>
  </MenuBarContent>
</MenuBar>
```

### Menú de Edición (Edit)
```typescript
import { Undo2, Redo2 } from 'lucide-react';

<MenuBar>
  <MenuBarTrigger>Edit</MenuBarTrigger>
  <MenuBarContent>
    <MenuBarItem icon={<Undo2 className="size-4 mr-2" />} onClick={handleUndo}>
      Undo
    </MenuBarItem>
    <MenuBarShortcut>⌘Z</MenuBarShortcut>
    <MenuBarItem icon={<Redo2 className="size-4 mr-2" />} onClick={handleRedo}>
      Redo
    </MenuBarItem>
    <MenuBarShortcut>⌘Y</MenuBarShortcut>
  </MenuBarContent>
</MenuBar>
```

### Menú de Insertar (Insert)
```typescript
<MenuBar>
  <MenuBarTrigger>Insert</MenuBarTrigger>
  <MenuBarContent>
    <MenuBarSub>
      <MenuBarSubTrigger>Table</MenuBarSubTrigger>
      <MenuBarSubContent>
        <MenuBarItem onClick={() => insertTable(1, 1)}>1 × 1</MenuBarItem>
        <MenuBarItem onClick={() => insertTable(2, 2)}>2 × 2</MenuBarItem>
        <MenuBarItem onClick={() => insertTable(3, 3)}>3 × 3</MenuBarItem>
        <MenuBarItem onClick={() => insertTable(4, 4)}>4 × 4</MenuBarItem>
      </MenuBarSubContent>
    </MenuBarSub>
  </MenuBarContent>
</MenuBar>
```

### Menú de Formato (Format)
```typescript
import { Text, Bold, Italic, Underline, Strikethrough, RemoveFormatting } from 'lucide-react';

<MenuBar>
  <MenuBarTrigger>Format</MenuBarTrigger>
  <MenuBarContent>
    <MenuBarSub>
      <MenuBarSubTrigger>
        <Text className="size-4 mr-2" />
        Text
      </MenuBarSubTrigger>
      <MenuBarSubContent>
        <MenuBarItem icon={<Bold className="size-4 mr-2" />} onClick={handleBold}>
          Bold
        </MenuBarItem>
        <MenuBarShortcut>⌘B</MenuBarShortcut>
        <MenuBarItem icon={<Italic className="size-4 mr-2" />} onClick={handleItalic}>
          Italic
        </MenuBarItem>
        <MenuBarShortcut>⌘I</MenuBarShortcut>
        <MenuBarItem icon={<Underline className="size-4 mr-2" />} onClick={handleUnderline}>
          Underline
        </MenuBarItem>
        <MenuBarShortcut>⌘U</MenuBarShortcut>
        <MenuBarItem icon={<Strikethrough className="size-4 mr-2" />} onClick={handleStrike}>
          Strike
        </MenuBarShortcut>
        <MenuBarShortcut>⌘S</MenuBarShortcut>
      </MenuBarSubContent>
    </MenuBarSub>
    <MenuBarItem icon={<RemoveFormatting className="size-4 mr-2" />} onClick={handleClearFormat}>
      Clear formatting
    </MenuBarItem>
  </MenuBarContent>
</MenuBar>
```

## Imprimir Documento
```typescript
const handlePrint = () => {
  window.print();
};
```

**Estilos CSS para impresión:**
```css
@media print {
  .no-print {
    display: none !important;
  }
  
  body {
    background: white;
  }
}
```

## Insertar Tabla
```typescript
const insertTable = (rows: number, cols: number) => {
  editor?.chain().focus().insertTable({ rows, cols, withHeaderRow: true }).run();
};
```
