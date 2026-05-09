# Tutorial Google Docs Clone - Colaboración en Tiempo Real (Liveblocks)

## Configuración de Liveblocks

### Instalación
```bash
npm install @liveblocks/react@2.10.2 @liveblocks/node@2.10.2 --legacy-peer-deps
```

### Environment Variables
```env
NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_KEY=pk_...
LIVEBLOCKS_SECRET_KEY=sk_...
```

### Configuración de Liveblocks
```typescript
// liveblocks.config.ts
import { createClient } from '@liveblocks/node';

const client = createClient({
  secretKey: process.env.LIVEBLOCKS_SECRET_KEY!,
});

export default client;
```

## Componente Room (Colaboración)

### Estructura básica
```typescript
'use client';

import { ClientSideSuspense, RoomProvider } from '@liveblocks/react';
import { Loader2 } from 'lucide-react';

interface RoomProps {
  children: React.ReactNode;
  documentId: string;
}

export const Room = ({ children, documentId }: RoomProps) => {
  return (
    <RoomProvider id={documentId}>
      <ClientSideSuspense fallback={<Loader2 className="size-6 animate-spin" />}>
        {() => <div>{children}</div>}
      </ClientSideSuspense>
    </RoomProvider>
  );
};
```

### Endpoint dinámico para autenticación
```typescript
// app/documents/[documentId]/room.tsx
'use client';

import { ClientSideSuspense, RoomProvider } from '@liveblocks/react';
import { auth } from '@clerk/nextjs/server';
import { Loader2 } from 'lucide-react';

interface RoomProps {
  children: React.ReactNode;
  params: Promise<{ documentId: string }>;
}

export const Room = async ({ children, params }: RoomProps) => {
  const { documentId } = await params;
  const { userId } = await auth();

  const endpoint = `/api/liveblocks`;
  const room = documentId;

  const response = await fetch(endpoint, {
    method: 'POST',
    body: JSON.stringify({ room }),
  });

  const result = await response.json();

  return (
    <RoomProvider 
      id={room}
      initialPresence={{
        cursor: null,
      }}
      initialStorage={{
        // Storage inicial
      }}
    >
      <ClientSideSuspense fallback={<Loader2 className="size-6 animate-spin" />}>
        {() => <div>{children}</div>}
      </ClientSideSuspense>
    </RoomProvider>
  );
};
```

## API Route para Liveblocks

```typescript
// app/api/liveblocks/route.ts
import { Liveblocks } from '@liveblocks/node';
import { auth } from '@clerk/nextjs/server';

const liveblocks = new Liveblocks({
  secret: process.env.LIVEBLOCKS_SECRET_KEY!,
});

export async function POST(request: Request) {
  const { userId } = await auth();
  
  if (!userId) {
    return new Response('Unauthorized', { status: 401 });
  }

  const body = await request.json();
  const { room } = body;

  const session = liveblocks.prepareSession(userId, {
    userInfo: {
      name: 'User Name',
      avatar: 'https://example.com/avatar.png',
    },
  });

  session.allow(room, session.FULL_ACCESS);

  const { status, body: responseBody } = await session.authorize();

  return new Response(responseBody, { status });
}
```

## Cursor Multi-usuario

### Componente Cursor
```typescript
'use client';

import { useOthers } from '@liveblocks/react';
import { Cursor } from './cursor';

export const Cursors = () => {
  const others = useOthers();

  return (
    <>
      {others.map((other) => (
        <Cursor 
          key={other.connectionId}
          x={other.presence.cursor?.x || 0}
          y={other.presence.cursor?.y || 0}
          name={other.info.name}
          avatar={other.info.avatar}
        />
      ))}
    </>
  );
};
```

### Seguimiento de cursor
```typescript
'use client';

import { useMyPresence } from '@liveblocks/react';

export const CursorTracker = () => {
  const updateMyPresence = useMyPresence();

  const handleMouseMove = (e: MouseEvent) => {
    updateMyPresence({
      cursor: {
        x: e.clientX,
        y: e.clientY,
      },
    });
  };

  useEffect(() => {
    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, [updateMyPresence]);

  return null;
};
```

## Sincronización de Contenido

### Storage de Liveblocks
```typescript
import { LiveMap, LiveObject } from '@liveblocks/client';

// En el RoomProvider
initialStorage: {
  document: new LiveObject({
    title: 'Untitled',
    content: '<p>Hello World</p>',
  }),
}
```

### Acceso al storage
```typescript
import { useStorage } from '@liveblocks/react';

export const DocumentContent = () => {
  const document = useStorage((root) => root.document);

  return (
    <div>
      <h1>{document?.title}</h1>
      <div dangerouslySetInnerHTML={{ __html: document?.content || '' }} />
    </div>
  );
};
```

### Actualización del storage
```typescript
import { useMutation } from '@liveblocks/react';

export const UpdateDocument = () => {
  const updateDocument = useMutation(({ storage }, newContent) => {
    const document = storage.get('document');
    document?.set('content', newContent);
  }, []);

  const handleContentChange = (content: string) => {
    updateDocument(content);
  };

  return <Editor onChange={handleContentChange} />;
};
```

## Resolución de nombres de rooms

### Query en Convex
```typescript
// convex/documents.ts
import { v } from 'convex/values';
import { query } from './_generated/server';

export const getByIds = query({
  args: {
    ids: v.array(v.id('documents')),
  },
  handler: async (ctx, args) => {
    const documents = [];

    for (const id of args.ids) {
      const document = await ctx.db.get(id);
      if (document) {
        documents.push({
          id: document._id,
          name: document.title,
        });
      } else {
        documents.push({
          id: id,
          name: '[Removed]',
        });
      }
    }

    return documents;
  },
});
```

### Acción para obtener documentos
```typescript
// app/documents/[documentId]/actions.ts
'use server';

import { convexQuery } from '@convex-dev/react-query';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';

export const getDocuments = async (ids: Id<'documents'>[]) => {
  return await convexQuery(api.documents.getByIds, { ids });
};
```

### Resolver nombres en Room
```typescript
const resolveRoomsInfo = async (roomIds: string[]) => {
  const documents = await getDocuments(roomIds as Id<'documents'>[]);
  
  return documents.map((doc) => ({
    id: doc.id,
    name: doc.name,
  }));
};
```

## Problemas Comunes

### Error 500 al autenticar
**Causa:** No se está pasando el room correctamente.

**Solución:** Hacer el endpoint asíncrono y pasar el room explícitamente:
```typescript
const endpoint = '/api/liveblocks';
const room = documentId;

const response = await fetch(endpoint, {
  method: 'POST',
  body: JSON.stringify({ room }),
});
```

### Loading stuck en Inbox
**Causa:** El endpoint de autenticación no recibe el room.

**Solución:** Usar una función asíncrona para el endpoint:
```typescript
endpoint: async () => {
  const { documentId } = await params;
  return `/api/liveblocks`;
}
```

## Configuración de Producción

### Cambiar a producción en Liveblocks
1. Ir al dashboard de Liveblocks
2. Cambiar de Development a Production
3. Generar nueva secret key
4. Actualizar environment variable

### Cambiar a producción en Clerk
1. Ir al dashboard de Clerk
2. Crear instancia de producción
3. Clonar instancia de desarrollo
4. Generar nuevas keys
5. Actualizar environment variables

### Dominios Vercel
Los dominios de Vercel (ej: docs-tutorial.vercel.app) no pueden usarse para producción de Clerk. Necesitas un dominio personalizado.
