import { type CategoryType, CUSTOM_CATEGORY_SORT, UNRECORDED_CATEGORY } from '@finance/shared'
import { and, eq } from 'drizzle-orm'
import { db } from '../db/client'
import { categories } from '../db/schema'

/**
 * The user's "Tak tercatat" category of this type, created on first use. Found by its key, so
 * renaming, restyling or archiving it changes nothing here.
 */
export async function unrecordedCategoryId(userId: string, type: CategoryType): Promise<string> {
  const find = async () => {
    const [row] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(
        and(
          eq(categories.userId, userId),
          eq(categories.type, type),
          eq(categories.systemKey, UNRECORDED_CATEGORY.key),
        ),
      )
    return row?.id
  }

  const existing = await find()
  if (existing) return existing

  const { key, ...looks } = UNRECORDED_CATEGORY
  const [created] = await db
    .insert(categories)
    .values({ ...looks, userId, type, systemKey: key, sortOrder: CUSTOM_CATEGORY_SORT })
    // Two adjustments at once: the unique index lets only one insert through.
    .onConflictDoNothing()
    .returning({ id: categories.id })
  const id = created?.id ?? (await find())
  if (!id) throw new Error('Unrecorded category could not be created')
  return id
}
