import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { username } from 'better-auth/plugins';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';

const LAST_LOGIN_PATHS = new Set([
  '/sign-in/email',
  '/sign-in/username',
  '/sign-up/email',
]);

const SIGN_IN_PATHS = new Set(['/sign-in/email', '/sign-in/username']);

async function assertUserCanSignIn(
  lookup: { username?: string; email?: string },
): Promise<void> {
  const username = lookup.username?.trim().toLowerCase();
  const email = lookup.email?.trim().toLowerCase();
  if (!username && !email) {
    return;
  }
  const user = await prisma.user.findFirst({
    where: username ? { username } : { email },
    select: { deletedAt: true, status: true },
  });
  if (!user) {
    return;
  }
  if (user.deletedAt) {
    throw new APIError('FORBIDDEN', {
      message: 'Akun telah dihapus. Hubungi administrator.',
    });
  }
  if (user.status === 'inactive') {
    throw new APIError('FORBIDDEN', {
      message: 'Akun nonaktif. Hubungi administrator.',
    });
  }
}

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL || frontendUrl,
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: [frontendUrl],
  database: prismaAdapter(prisma, { provider: 'postgresql' }),
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (!SIGN_IN_PATHS.has(ctx.path)) {
        return;
      }
      const body = ctx.body as { username?: string; email?: string } | undefined;
      await assertUserCanSignIn({
        username: body?.username,
        email: body?.email,
      });
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (!LAST_LOGIN_PATHS.has(ctx.path)) {
        return;
      }
      const userId = ctx.context.newSession?.user?.id;
      if (!userId) {
        return;
      }
      try {
        await prisma.user.update({
          where: { id: userId },
          data: { lastLogin: new Date() },
        });
      } catch (e) {
        ctx.context.logger?.error?.('Failed to update lastLogin', e);
      }
    }),
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
  },
  plugins: [
    username({ minUsernameLength: 3, maxUsernameLength: 50 }),
  ],
  user: {
    additionalFields: {
      role: { type: 'string', defaultValue: 'developer' },
      status: { type: 'string', defaultValue: 'active' },
      phoneNumber: { type: 'string', required: false },
      company: { type: 'string', required: false },
      clientId: { type: 'string', required: false },
      department: { type: 'string', required: false },
      position: { type: 'string', required: false },
      yearsOfExperience: { type: 'string', required: false },
      campus: { type: 'string', required: false },
      faculty: { type: 'string', required: false },
      major: { type: 'string', required: false },
      angkatan: { type: 'string', required: false },
      bio: { type: 'string', required: false },
      linkedin: { type: 'string', required: false },
      github: { type: 'string', required: false },
      timezone: { type: 'string', defaultValue: 'Asia/Jakarta' },
      lastLogin: { type: 'date', required: false },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
});

export type Auth = typeof auth;
