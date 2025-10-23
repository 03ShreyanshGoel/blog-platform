import { z } from 'zod';
import { createTRPCRouter, publicProcedure } from '../trpc';
import { categories } from '../../db/schema';
import { eq } from 'drizzle-orm';
import slugify from 'slugify';

export const categoryRouter = createTRPCRouter({
  // Get all categories
  getAll: publicProcedure.query(async ({ ctx }) => {
    return await ctx.db.select().from(categories);
  }),

  // Get category by ID
  getById: publicProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      const category = await ctx.db.query.categories.findFirst({
        where: eq(categories.id, input.id),
      });
      if (!category) throw new Error('Category not found');
      return category;
    }),

  // Create category
  create: publicProcedure
    .input(
      z.object({
        name: z.string().min(1),
        description: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const slug = slugify(input.name, { lower: true, strict: true });

      const [category] = await ctx.db
        .insert(categories)
        .values({
          name: input.name,
          description: input.description,
          slug,
        })
        .returning();

      return category;
    }),

  // Update category
  update: publicProcedure
    .input(
      z.object({
        id: z.number(),
        name: z.string().min(1).optional(),
        description: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const updateData: any = {};

      if (input.name) {
        updateData.name = input.name;
        updateData.slug = slugify(input.name, { lower: true, strict: true });
      }
      if (input.description !== undefined) {
        updateData.description = input.description;
      }

      const [category] = await ctx.db
        .update(categories)
        .set(updateData)
        .where(eq(categories.id, input.id))
        .returning();

      return category;
    }),

  // Delete category
  delete: publicProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.delete(categories).where(eq(categories.id, input.id));
      return { success: true };
    }),
});