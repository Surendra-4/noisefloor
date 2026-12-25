import 'server-only';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { emailTokens, users } from '@/db/schema';
import { randomToken, sha256Hex } from '@/server/crypto';

type Purpose = 'verify' | 'reset';

const TTL_MS: Record<Purpose, number> = { verify: 24 * 60 * 60 * 1000, reset: 60 * 60 * 1000 };

/** Issues a link token and revokes the user's earlier unused ones for the same purpose, so only the newest email works. */
export async function createEmailToken(db: Db, userId: string, purpose: Purpose, now = Date.now()): Promise<string> {
  const token = randomToken();
  await db.batch([
    db.delete(emailTokens).where(and(eq(emailTokens.userId, userId), eq(emailTokens.purpose, purpose), isNull(emailTokens.usedAt))),
    db.insert(emailTokens).values({ id: sha256Hex(token), userId, purpose, expiresAt: new Date(now + TTL_MS[purpose]) }),
  ]);
  return token;
}

/** The account a live (unused, unexpired) token belongs to, without spending it; null otherwise. */
export async function emailTokenUser(
  db: Db,
  token: string,
  purpose: Purpose,
  now = Date.now(),
): Promise<{ id: string; email: string; passwordHash: string } | null> {
  const [row] = await db
    .select({ id: users.id, email: users.email, passwordHash: users.passwordHash })
    .from(emailTokens)
    .innerJoin(users, eq(users.id, emailTokens.userId))
    .where(
      and(
        eq(emailTokens.id, sha256Hex(token)),
        eq(emailTokens.purpose, purpose),
        isNull(emailTokens.usedAt),
        gt(emailTokens.expiresAt, new Date(now)),
      ),
    );
  return row ?? null;
}

/** Marks the token used and returns its user, or null if it is unknown, expired, already used or for another purpose. */
export async function consumeEmailToken(db: Db, token: string, purpose: Purpose, now = Date.now()): Promise<string | null> {
  // One conditional UPDATE, so two simultaneous clicks cannot both succeed.
  const [row] = await db
    .update(emailTokens)
    .set({ usedAt: new Date(now) })
    .where(
      and(
        eq(emailTokens.id, sha256Hex(token)),
        eq(emailTokens.purpose, purpose),
        isNull(emailTokens.usedAt),
        gt(emailTokens.expiresAt, new Date(now)),
      ),
    )
    .returning({ userId: emailTokens.userId });
  return row?.userId ?? null;
}
