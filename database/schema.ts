import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';

export const rooms = sqliteTable('rooms', {
  code: text('code').primaryKey(),
  state: text('state').notNull(),
  revision: integer('revision').notNull().default(0),
  createdAt: integer('created_at').notNull()
});

export const openWorlds = sqliteTable('open_worlds', {
  code: text('code').primaryKey(),
  name: text('name').notNull(),
  isPublic: integer('is_public').notNull().default(1),
  state: text('state').notNull(),
  revision: integer('revision').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull()
});
