# Tutorial Google Docs Clone - Rutas Next.js

## Rutas Dinámicas

### Crear ruta para documentos
```
app/documents/page.tsx
```

### Ruta dinámica para documento individual
```
app/documents/[documentId]/page.tsx
```

## Acceso a Parámetros de Ruta en Next.js 15

### Cambio importante en Next.js 15
Los parámetros de ruta ahora son asíncronos (Promise).

### Forma antigua (ya no recomendada)
```typescript
interface DocumentIdPageProps {
  params: {
    documentId: string;
  };
}

export default function DocumentIdPage({ params }: DocumentIdPageProps) {
  const { documentId } = params; // Esto mostrará advertencia
}
```

### Forma correcta en Next.js 15
```typescript
interface DocumentIdPageProps {
  params: Promise<{
    documentId: string;
  }>;
}

export default async function DocumentIdPage({ params }: DocumentIdPageProps) {
  const { documentId } = await params;
  console.log(documentId);
}
```

### Mensaje de error si no usas await
```
params should be awaited before using its properties
```

## Layouts

### Layout raíz
```
app/layout.tsx
```
Define:
- Fuentes
- Clases del body
- Estructura HTML base
- Metadata

### Layout anidado
```
app/documents/layout.tsx
```

**Requisitos:**
- Debe tener export default
- Debe recibir `children` como prop
- Los children deben ser de tipo `React.ReactNode`

```typescript
interface DocumentsLayoutProps {
  children: React.ReactNode;
}

export default function DocumentsLayout({ children }: DocumentsLayoutProps) {
  return (
    <div>
      <h1>Documents Layout</h1>
      {children}
    </div>
  );
}
```

## Route Groups

### ¿Qué son?
Carpetas envueltas en paréntesis que organizan rutas sin afectar la URL.

### Ejemplo
```
app/(auth)/signin/page.tsx
app/(auth)/signup/page.tsx
```

**URL resultante:**
- `/signin` (sin `/auth`)
- `/signup` (sin `/auth`)

**Beneficios:**
- Organización de carpetas
- Layouts compartidos para el grupo
- No afecta la URL

### Cambio de nombre de carpeta
Al renombrar una carpeta a route group, VS Code puede pedir actualizar imports. Si aceptas, se actualiza el caché de Next.js automáticamente.

## Archivos Reservados de Next.js

### page.tsx
- Define el contenido de una ruta
- Debe tener export default
- Puede ser server o client component

### layout.tsx
- Define el layout para una ruta y sus hijas
- Debe tener export default
- Debe recibir `children` como prop

### loading.tsx
- Muestra mientras la página carga
- Automático para rutas dinámicas

### error.tsx
- Maneja errores de la ruta

### not-found.tsx
- Muestra cuando una ruta no existe

## Reglas para pages y layouts
1. Deben estar dentro de la carpeta `app`
2. Deben tener export default
3. Para layouts: deben recibir `children` como prop
4. Para páginas: el nombre del export default no importa

## Client vs Server Components

### Marcar como client component
```typescript
'use client';
```

**Cuándo usar:**
- Cuando necesitas interactividad (onClick, useState, etc.)
- Cuando usas hooks de React
- Cuando necesitas acceso al DOM

### Server components (default)
- Renderizado en el servidor
- Más rápido
- No pueden usar hooks de React
