# Tutorial Google Docs Clone - Autenticación con Clerk

## Configuración de Clerk

### Instalación
```bash
npm install @clerk/nextjs@latest --legacy-peer-deps
```

### Environment Variables
```env
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_...
CLERK_SECRET_KEY=sk_...
```

### Configuración de Middleware
```typescript
// middleware.ts
import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';

const isPublicRoute = createRouteMatcher([
  '/',
  '/sign-in(.*)',
  '/sign-up(.*)',
]);

export default clerkMiddleware((auth, req) => {
  if (!isPublicRoute(req)) auth().protect();
});

export const config = {
  matcher: ['/((?!.+\\.[\\w]+$|_next).*)', '/', '/(api|trpc)(.*)'],
};
```

## ClerkProvider

### En layout raíz
```typescript
// app/layout.tsx
import { ClerkProvider } from '@clerk/nextjs';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider>
      <html lang="en">
        <body>{children}</body>
      </html>
    </ClerkProvider>
  );
}
```

## Rutas de Autenticación

### Sign In
```typescript
// app/(auth)/sign-in/page.tsx
import { SignIn } from '@clerk/nextjs';

export default function SignInPage() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <SignIn />
    </div>
  );
}
```

### Sign Up
```typescript
// app/(auth)/sign-up/page.tsx
import { SignUp } from '@clerk/nextjs';

export default function SignUpPage() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <SignUp />
    </div>
  );
}
```

## Acceso a Usuario Autenticado

### En Server Components
```typescript
import { auth } from '@clerk/nextjs/server';

export default async function Page() {
  const { userId } = await auth();
  
  if (!userId) {
    redirect('/sign-in');
  }

  return <div>Welcome, user!</div>;
}
```

### En Client Components
```typescript
'use client';

import { useAuth } from '@clerk/nextjs';

export default function Component() {
  const { userId, isSignedIn } = useAuth();

  if (!isSignedIn) {
    return <div>Please sign in</div>;
  }

  return <div>Welcome!</div>;
}
```

## UserInfo de Clerk

### Obtener información del usuario
```typescript
import { currentUser } from '@clerk/nextjs/server';

export default async function Page() {
  const user = await currentUser();

  return (
    <div>
      <p>Name: {user?.firstName} {user?.lastName}</p>
      <p>Email: {user?.emailAddresses[0]?.emailAddress}</p>
      <p>Avatar: {user?.imageUrl}</p>
    </div>
  );
}
```

## Organizaciones

### Habilitar organizaciones en Clerk
1. Ir al dashboard de Clerk
2. Settings → Organizations
3. Enable organizations
4. Crear instancia de producción si es necesario

### Crear organización
```typescript
'use client';

import { useOrganization } from '@clerk/nextjs';

export const CreateOrganization = () => {
  const { createOrganization } = useOrganization();

  const handleCreate = async (name: string) => {
    await createOrganization({ name });
  };

  return <button onClick={() => handleCreate('My Org')}>Create Organization</button>;
};
```

### Unirse a organización
```typescript
'use client';

import { useOrganizationList } from '@clerk/nextjs';

export const JoinOrganization = () => {
  const { userMemberships } = useOrganizationList({
    userMemberships: {
      infinite: true,
    },
  });

  return (
    <div>
      {userMemberships.data?.map((membership) => (
        <div key={membership.id}>
          {membership.organization.name}
        </div>
      ))}
    </div>
  );
};
```

### Sistema de Invitaciones

#### Enviar invitación
```typescript
'use client';

import { useOrganization } from '@clerk/nextjs';

export const InviteMember = () => {
  const { organization } = useOrganization();
  const { invite } = useOrganization();

  const handleInvite = async (email: string) => {
    await invite({
      email,
      role: 'basic_member',
    });
  };

  return (
    <button onClick={() => handleInvite('user@example.com')}>
      Invite Member
    </button>
  );
};
```

#### Aceptar invitación
```typescript
'use client';

import { useOrganization } from '@clerk/nextjs';

export const AcceptInvitation = () => {
  const { acceptInvitation } = useOrganization();

  const handleAccept = async (invitationId: string) => {
    await acceptInvitation({ invitationId });
  };

  return <button onClick={() => handleAccept('inv-id')}>Accept</button>;
};
```

## Switch entre Personal y Organización

### Selector de organización
```typescript
'use client';

import { useOrganization, useUser } from '@clerk/nextjs';

export const OrganizationSwitcher = () => {
  const { organization } = useOrganization();
  const { user } = useUser();

  return (
    <div>
      <button onClick={() => organization?.setActive(null)}>
        Personal
      </button>
      {user?.organizationMemberships.map((membership) => (
        <button
          key={membership.id}
          onClick={() => organization?.setActive({ organization: membership.organization.id })}
        >
          {membership.organization.name}
        </button>
      ))}
    </div>
  );
};
```

## Integración con Convex

### User ID de Clerk en Convex
```typescript
// convex/users.ts
import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { auth } from '@clerk/nextjs/server';

export const create = mutation({
  args: {
    email: v.string(),
    name: v.string(),
    image: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await auth();
    
    if (!userId) {
      throw new Error('Unauthorized');
    }

    const user = await ctx.db.insert('users', {
      clerkId: userId,
      ...args,
    });

    return user;
  },
});
```

### Schema de usuarios en Convex
```typescript
// schema.ts
export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    email: v.string(),
    name: v.optional(v.string()),
    image: v.optional(v.string()),
  })
    .index('by_clerk_id', ['clerkId']),
});
```

## Sync de Usuarios

### Webhook de Clerk
```typescript
// app/api/clerk-webhook/route.ts
import { Webhook } from 'svix';
import { headers } from 'next/headers';
import { WebhookEvent } from '@clerk/nextjs/server';
import { convexQuery } from '@convex-dev/react-query';
import { api } from '@/convex/_generated/api';

export async function POST(req: Request) {
  const WEBHOOK_SECRET = process.env.CLERK_WEBHOOK_SECRET;

  if (!WEBHOOK_SECRET) {
    throw new Error('WEBHOOK_SECRET is not set');
  }

  const headerPayload = headers();
  const svix_id = headerPayload.get('svix-id');
  const svix_timestamp = headerPayload.get('svix-timestamp');
  const svix_signature = headerPayload.get('svix-signature');

  if (!svix_id || !svix_timestamp || !svix_signature) {
    return new Response('Error occurred', { status: 400 });
  }

  const payload = await req.json();
  const body = JSON.stringify(payload);

  const wh = new Webhook(WEBHOOK_SECRET);

  let evt: WebhookEvent;

  try {
    evt = wh.verify(body, {
      'svix-id': svix_id,
      'svix-timestamp': svix_timestamp,
      'svix-signature': svix_signature,
    }) as WebhookEvent;
  } catch (err) {
    return new Response('Error occurred', { status: 400 });
  }

  const eventType = evt.type;

  if (eventType === 'user.created') {
    const { id, email_addresses, first_name, last_name, image_url } = evt.data;
    
    // Crear usuario en Convex
    await convexQuery(api.users.create, {
      clerkId: id,
      email: email_addresses[0].email_address,
      name: `${first_name} ${last_name}`,
      image: image_url,
    });
  }

  if (eventType === 'user.updated') {
    // Actualizar usuario en Convex
  }

  if (eventType === 'user.deleted') {
    // Eliminar usuario en Convex
  }

  return new Response('OK', { status: 200 });
}
```

## Environment Variables Adicionales

```env
CLERK_WEBHOOK_SECRET=whsec_...
```

## Configuración de Webhook en Clerk

1. Ir al dashboard de Clerk
2. Settings → Webhooks
3. Add webhook endpoint
4. URL: `https://your-domain.com/api/clerk-webhook`
5. Seleccionar eventos: user.created, user.updated, user.deleted
6. Copiar el secret y agregar a environment variables

## Problemas Comunes

### Error: "Unauthorized"
**Causa:** No hay usuario autenticado o el middleware no está configurado correctamente.

**Solución:** Verificar que el middleware esté configurado y que las rutas públicas estén en `isPublicRoute`.

### Error: "Organization not found"
**Causa:** Intentando acceder a una organización que no existe o el usuario no es miembro.

**Solución:** Verificar que el usuario sea miembro de la organización antes de intentar acceder.

### Webhook no funciona
**Causa:** URL incorrecta o secret no configurado.

**Solución:** Verificar que la URL sea accesible públicamente y que el secret coincida.
