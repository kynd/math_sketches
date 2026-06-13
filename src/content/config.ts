import { defineCollection, z } from 'astro:content';

const pages = defineCollection({
  type: 'content',
  schema: z.object({
    title: z.string(),
    prose: z.boolean().optional(),
  }),
});

export const collections = { pages };
