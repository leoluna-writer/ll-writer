# Tutorial Google Docs Clone - Comentarios y Menciones

## Sistema de Comentarios

### Componente de Comentario
```typescript
'use client';

import { useState } from 'react';
import { X, Send } from 'lucide-react';

interface CommentProps {
  id: string;
  author: string;
  content: string;
  timestamp: Date;
  onDelete: (id: string) => void;
}

export const Comment = ({ id, author, content, timestamp, onDelete }: CommentProps) => {
  return (
    <div className="bg-gray-50 rounded-lg p-3 mb-2">
      <div className="flex justify-between items-start mb-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-blue-500 rounded-full flex items-center justify-center text-white text-sm">
            {author[0]}
          </div>
          <span className="font-medium text-sm">{author}</span>
        </div>
        <button onClick={() => onDelete(id)} className="text-gray-400 hover:text-gray-600">
          <X className="size-4" />
        </button>
      </div>
      <p className="text-sm text-gray-700">{content}</p>
      <span className="text-xs text-gray-400">
        {new Date(timestamp).toLocaleString()}
      </span>
    </div>
  );
};
```

### Input de Comentario
```typescript
'use client';

import { useState } from 'react';
import { Send } from 'lucide-react';

interface CommentInputProps {
  onSubmit: (content: string) => void;
}

export const CommentInput = ({ onSubmit }: CommentInputProps) => {
  const [content, setContent] = useState('');

  const handleSubmit = () => {
    if (content.trim()) {
      onSubmit(content);
      setContent('');
    }
  };

  return (
    <div className="flex gap-2">
      <input
        type="text"
        value={content}
        onChange={(e) => setContent(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
        placeholder="Add a comment..."
        className="flex-1 px-3 py-2 border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
      />
      <button
        onClick={handleSubmit}
        className="p-2 bg-blue-500 text-white rounded-md hover:bg-blue-600"
      >
        <Send className="size-4" />
      </button>
    </div>
  );
};
```

## Sistema de Menciones (@usuario)

### Detectar menciones en el texto
```typescript
const detectMentions = (text: string): string[] => {
  const mentionRegex = /@(\w+)/g;
  const mentions = [];
  let match;

  while ((match = mentionRegex.exec(text)) !== null) {
    mentions.push(match[1]);
  }

  return mentions;
};
```

### Resaltar menciones en el texto
```typescript
const highlightMentions = (text: string): string => {
  return text.replace(/@(\w+)/g, '<span class="text-blue-500 font-medium">@$1</span>');
};
```

### Storage de menciones en Liveblocks
```typescript
import { LiveMap } from '@liveblocks/client';

initialStorage: {
  document: new LiveObject({
    title: 'Untitled',
    content: '<p>Hello World</p>',
  }),
  comments: new LiveMap<string, Comment>(),
  mentions: new LiveMap<string, Mention>(),
}
```

### Estructura de Comment
```typescript
interface Comment {
  id: string;
  authorId: string;
  authorName: string;
  content: string;
  timestamp: number;
  mentions: string[];
}
```

### Estructura de Mention
```typescript
interface Mention {
  id: string;
  mentionedBy: string;
  mentionedUser: string;
  commentId: string;
  timestamp: number;
  read: boolean;
}
```

### Crear comentario con menciones
```typescript
import { useMutation } from '@liveblocks/react';

export const CreateComment = () => {
  const createComment = useMutation(({ storage }, content: string, authorId: string, authorName: string) => {
    const comments = storage.get('comments');
    const mentions = storage.get('mentions');
    
    const commentId = crypto.randomUUID();
    const timestamp = Date.now();
    const detectedMentions = detectMentions(content);

    const comment: Comment = {
      id: commentId,
      authorId,
      authorName,
      content,
      timestamp,
      mentions: detectedMentions,
    };

    comments.set(commentId, comment);

    // Crear notificaciones de menciones
    detectedMentions.forEach((mentionedUser) => {
      const mentionId = crypto.randomUUID();
      mentions.set(mentionId, {
        id: mentionId,
        mentionedBy: authorName,
        mentionedUser,
        commentId,
        timestamp,
        read: false,
      });
    });
  }, []);

  return null;
};
```

### Marcar mención como leída
```typescript
const markMentionAsRead = useMutation(({ storage }, mentionId: string) => {
  const mentions = storage.get('mentions');
  const mention = mentions.get(mentionId);
  
  if (mention) {
    mention.set('read', true);
  }
}, []);
```

## UI de Comentarios

### Panel de Comentarios
```typescript
'use client';

import { Comment } from './comment';
import { CommentInput } from './comment-input';
import { useStorage } from '@liveblocks/react';

export const CommentsPanel = () => {
  const comments = useStorage((root) => {
    const commentsMap = root.get('comments');
    return Array.from(commentsMap.values()).sort((a, b) => b.timestamp - a.timestamp);
  });

  const handleDeleteComment = (id: string) => {
    // Implementar eliminación
  };

  const handleSubmitComment = (content: string) => {
    // Implementar creación
  };

  return (
    <div className="w-80 bg-white border-l p-4 overflow-y-auto">
      <h3 className="font-semibold mb-4">Comments</h3>
      <CommentInput onSubmit={handleSubmitComment} />
      <div className="mt-4">
        {comments.map((comment) => (
          <Comment
            key={comment.id}
            id={comment.id}
            author={comment.authorName}
            content={comment.content}
            timestamp={new Date(comment.timestamp)}
            onDelete={handleDeleteComment}
          />
        ))}
      </div>
    </div>
  );
};
```

## Notificaciones de Menciones

### Componente de Notificación
```typescript
'use client';

import { Bell, Check, Trash2 } from 'lucide-react';

interface NotificationProps {
  id: string;
  mentionedBy: string;
  commentId: string;
  timestamp: number;
  read: boolean;
  onMarkAsRead: (id: string) => void;
  onDelete: (id: string) => void;
}

export const Notification = ({ id, mentionedBy, commentId, timestamp, read, onMarkAsRead, onDelete }: NotificationProps) => {
  return (
    <div className={`p-3 border-b ${read ? 'bg-gray-50' : 'bg-blue-50'}`}>
      <div className="flex justify-between items-start">
        <div className="flex-1">
          <p className="text-sm">
            <span className="font-medium">{mentionedBy}</span> mentioned you
          </p>
          <span className="text-xs text-gray-400">
            {new Date(timestamp).toLocaleString()}
          </span>
        </div>
        <div className="flex gap-2">
          {!read && (
            <button onClick={() => onMarkAsRead(id)} className="text-blue-500 hover:text-blue-600">
              <Check className="size-4" />
            </button>
          )}
          <button onClick={() => onDelete(id)} className="text-gray-400 hover:text-gray-600">
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
```

### Lista de Notificaciones
```typescript
'use client';

import { Notification } from './notification';
import { useStorage } from '@liveblocks/react';

export const NotificationList = () => {
  const mentions = useStorage((root) => {
    const mentionsMap = root.get('mentions');
    return Array.from(mentionsMap.values())
      .filter(m => m.mentionedUser === currentUser)
      .sort((a, b) => b.timestamp - a.timestamp);
  });

  const handleMarkAsRead = (id: string) => {
    // Implementar
  };

  const handleDelete = (id: string) => {
    // Implementar
  };

  if (mentions.length === 0) {
    return <div className="p-4 text-center text-gray-500">No notifications</div>;
  }

  return (
    <div className="w-96 bg-white border rounded-lg shadow-lg">
      <div className="p-3 border-b font-semibold">Notifications</div>
      {mentions.map((mention) => (
        <Notification
          key={mention.id}
          id={mention.id}
          mentionedBy={mention.mentionedBy}
          commentId={mention.commentId}
          timestamp={mention.timestamp}
          read={mention.read}
          onMarkAsRead={handleMarkAsRead}
          onDelete={handleDelete}
        />
      ))}
    </div>
  );
};
```

## Inbox en Navbar

### Componente Inbox
```typescript
'use client';

import { useState } from 'react';
import { Bell } from 'lucide-react';
import { NotificationList } from './notification-list';

export const InboxMenu = () => {
  const [isOpen, setIsOpen] = useState(false);
  const unreadCount = 0; // Calcular desde storage

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 hover:bg-gray-100 rounded-md"
      >
        <Bell className="size-5" />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full" />
        )}
      </button>
      {isOpen && (
        <div className="absolute right-0 top-full mt-2 z-50">
          <NotificationList />
        </div>
      )}
    </div>
  );
};
```

## Problema de Z-Index con Dropdowns

Al usar ShadCN Dropdown con Liveblocks, puede haber conflictos de z-index.

**Solución CSS:**
```css
/* globals.css */
div[data-radix-popper-content-wrapper] {
  z-index: 50 !important;
}
```

## Integración con Convex

### Guardar comentarios en Convex
```typescript
// convex/comments.ts
import { v } from 'convex/values';
import { mutation, query } from './_generated/server';

export const create = mutation({
  args: {
    documentId: v.id('documents'),
    authorId: v.string(),
    authorName: v.string(),
    content: v.string(),
    mentions: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const commentId = await ctx.db.insert('comments', {
      ...args,
      timestamp: Date.now(),
    });

    return commentId;
  },
});

export const list = query({
  args: {
    documentId: v.id('documents'),
  },
  handler: async (ctx, args) => {
    const comments = await ctx.db
      .query('comments')
      .withIndex('by_document', (q) => q.eq('documentId', args.documentId))
      .collect();

    return comments;
  },
});
```

### Schema de Convex para comentarios
```typescript
// schema.ts
export default defineSchema({
  // ... otros esquemas
  comments: defineTable({
    documentId: v.id('documents'),
    authorId: v.string(),
    authorName: v.string(),
    content: v.string(),
    mentions: v.array(v.string()),
    timestamp: v.number(),
  })
    .index('by_document', ['documentId']),
    .index('by_author', ['authorId']),
});
```
