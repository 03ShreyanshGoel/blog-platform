import { z } from 'zod';
import { createTRPCRouter, publicProcedure } from '../trpc';
import { posts, postCategories, categories } from '../../db/schema';
import { eq, desc, sql, and, inArray } from 'drizzle-orm';
import slugify from 'slugify';

export const postRouter = createTRPCRouter({
  // Get all posts with optional category filter
  getAll: publicProcedure
    .input(
      z.object({
        categoryId: z.number().optional(),
        published: z.boolean().optional(),
      }).optional()
    )
    .query(async ({ ctx, input }) => {
      let query = ctx.db
        .select({
          id: posts.id,
          title: posts.title,
          excerpt: posts.excerpt,
          slug: posts.slug,
          published: posts.published,
          authorName: posts.authorName,
          createdAt: posts.createdAt,
          updatedAt: posts.updatedAt,
        })
        .from(posts)
        .orderBy(desc(posts.createdAt));

      const allPosts = await query;

      // Get categories for each post
      const postsWithCategories = await Promise.all(
        allPosts.map(async (post) => {
          const postCats = await ctx.db
            .select({
              id: categories.id,
              name: categories.name,
              slug: categories.slug,
            })
            .from(postCategories)
            .innerJoin(categories, eq(postCategories.categoryId, categories.id))
            .where(eq(postCategories.postId, post.id));

          return {
            ...post,
            categories: postCats,
          };
        })
      );

      // Filter by category if specified
      if (input?.categoryId) {
        return postsWithCategories.filter((post) =>
          post.categories.some((cat) => cat.id === input.categoryId)
        );
      }

      // Filter by published status if specified
      if (input?.published !== undefined) {
        return postsWithCategories.filter((post) => post.published === input.published);
      }

      return postsWithCategories;
    }),

  // Get single post by slug
  getBySlug: publicProcedure
    .input(z.object({ slug: z.string() }))
    .query(async ({ ctx, input }) => {
      const post = await ctx.db.query.posts.findFirst({
        where: eq(posts.slug, input.slug),
      });

      if (!post) {
        throw new Error('Post not found');
      }

      // Get categories
      const postCats = await ctx.db
        .select({
          id: categories.id,
          name: categories.name,
          slug: categories.slug,
        })
        .from(postCategories)
        .innerJoin(categories, eq(postCategories.categoryId, categories.id))
        .where(eq(postCategories.postId, post.id));

      return {
        ...post,
        categories: postCats,
      };
    }),

  // Get post by ID
  getById: publicProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      const post = await ctx.db.query.posts.findFirst({
        where: eq(posts.id, input.id),
      });

      if (!post) {
        throw new Error('Post not found');
      }

      const postCats = await ctx.db
        .select({
          id: categories.id,
          name: categories.name,
          slug: categories.slug,
        })
        .from(postCategories)
        .innerJoin(categories, eq(postCategories.categoryId, categories.id))
        .where(eq(postCategories.postId, post.id));

      return {
        ...post,
        categories: postCats,
      };
    }),

  // Create post
  create: publicProcedure
    .input(
      z.object({
        title: z.string().min(1),
        content: z.string().min(1),
        excerpt: z.string().optional(),
        authorName: z.string().min(1),
        published: z.boolean().default(false),
        categoryIds: z.array(z.number()).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const slug = slugify(input.title, { lower: true, strict: true });

      const [post] = await ctx.db
        .insert(posts)
        .values({
          title: input.title,
          content: input.content,
          excerpt: input.excerpt,
          slug,
          authorName: input.authorName,
          published: input.published,
        })
        .returning();

      // Add categories if provided
      if (input.categoryIds && input.categoryIds.length > 0) {
        await ctx.db.insert(postCategories).values(
          input.categoryIds.map((categoryId) => ({
            postId: post.id,
            categoryId,
          }))
        );
      }

      return post;
    }),

  // Update post
  update: publicProcedure
    .input(
      z.object({
        id: z.number(),
        title: z.string().min(1).optional(),
        content: z.string().min(1).optional(),
        excerpt: z.string().optional(),
        authorName: z.string().optional(),
        published: z.boolean().optional(),
        categoryIds: z.array(z.number()).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const updateData: any = {
        updatedAt: new Date(),
      };

      if (input.title) {
        updateData.title = input.title;
        updateData.slug = slugify(input.title, { lower: true, strict: true });
      }
      if (input.content !== undefined) updateData.content = input.content;
      if (input.excerpt !== undefined) updateData.excerpt = input.excerpt;
      if (input.authorName) updateData.authorName = input.authorName;
      if (input.published !== undefined) updateData.published = input.published;

      const [post] = await ctx.db
        .update(posts)
        .set(updateData)
        .where(eq(posts.id, input.id))
        .returning();

      // Update categories if provided
      if (input.categoryIds !== undefined) {
        // Delete existing relationships
        await ctx.db
          .delete(postCategories)
          .where(eq(postCategories.postId, input.id));

        // Add new relationships
        if (input.categoryIds.length > 0) {
          await ctx.db.insert(postCategories).values(
            input.categoryIds.map((categoryId) => ({
              postId: input.id,
              categoryId,
            }))
          );
        }
      }

      return post;
    }),

  // Delete post
  delete: publicProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.delete(posts).where(eq(posts.id, input.id));
      return { success: true };
    }),
});