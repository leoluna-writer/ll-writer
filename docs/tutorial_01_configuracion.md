# Tutorial Google Docs Clone - Configuración Inicial

## Stack Tecnológico
- **Next.js 15.0.3** con React 19 (Release Candidate)
- **Tailwind CSS** para estilos
- **ShadCN UI** para componentes UI
- **Tiptap 2.10.2** (editor de texto basado en ProseMirror)
- **Convex** (base de datos)
- **Liveblocks** (colaboración en tiempo real)
- **Clerk** (autenticación)
- **Zustand** (estado global)

## Requisitos del Sistema
- Node.js 18.18 o superior
- npm y npx disponibles

## Instalación del Proyecto

### Comando de instalación
```bash
npx create-next-app@15.03
```

### Opciones de configuración
- TypeScript: Sí
- ESLint: Sí
- Tailwind CSS: Sí
- Source directory: Sí
- App Router: Sí
- Turbo Pack: No
- Import alias: No (usar @ por defecto)

## Problema con React 19 RC

React 19 es un Release Candidate y muchos paquetes no lo tienen en peer dependencies.

### Solución para npm
```bash
npm install --legacy-peer-deps
```

### Alternativa: usar `--force`
```bash
npm install --force
```

### Nota para usuarios de bun/pnpm
Estos gestores de paquetes solo muestran una advertencia silenciosa, por lo que no necesitan estas flags.

## Instalación de ShadCN UI

```bash
npx shadcn@2.1.6 init
```

### Configuración de ShadCN
- Style: New York
- Base color: Neutral
- CSS variables: Sí

### Instalación de todos los componentes
```bash
npx shadcn@2.1.6 add --all
```

## Estructura del Proyecto

```
source/
├── app/
│   ├── page.tsx (página raíz)
│   ├── layout.tsx (layout raíz)
│   ├── globals.css (estilos globales)
│   └── documents/ (rutas de documentos)
├── components/ (componentes de ShadCN)
├── lib/ (utilidades)
├── ui/ (componentes UI)
└── hooks/ (hooks personalizados)
```

## Configuración de Tailwind

**Importante:** Tailwind solo funciona en las carpetas especificadas en `tailwind.config.ts`. Si creas carpetas nuevas fuera de estas, Tailwind no funcionará a menos que actualices la configuración.

## Extensiones de VS Code recomendadas
- Tailwind CSS Intelligence (muy importante)
- Color Highlight
- Error Lens
- Git Lens
- Material Icon Theme
- Monokai Pro Theme
- Simple React Snippets

## Paquetes instalados inicialmente
- next: 15.0.3
- react: 19.0.0-rc
- react-dom: 19.0.0-rc
- tailwindcss
- tailwind-merge
- tailwindcss-animate
- class-variance-authority
- clsx
- lucide-react
