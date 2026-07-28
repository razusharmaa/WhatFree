import crypto from "crypto";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { getAppConfig } from "@/server/config/app-config";
import { authenticateCredentials, resolveOAuthUser } from "@/server/auth/credentials";
import type { Role } from "@/server/auth/roles";

// NextAuth (Auth.js) — username/password (Credentials) always on; Google turned
// on from Admin settings (toggle + client id/secret stored in DB). One derived
// secret means no AUTH_SECRET env is required (falls back to MONGODB_URI).
const secret = crypto
  .createHash("sha256")
  .update(process.env.AUTH_SECRET || process.env.MONGODB_URI || "insecure-dev-secret")
  .digest("hex");

if (!process.env.AUTH_SECRET) {
  console.warn(
    "[auth] AUTH_SECRET is not set — the JWT signing secret is derived from MONGODB_URI. Set AUTH_SECRET to a dedicated random value in production.",
  );
}

export const { handlers, signIn, signOut, auth } = NextAuth(async () => {
  const cfg = await getAppConfig();
  const googleOn = cfg.googleAuthOn === "true" && !!cfg.googleClientId && !!cfg.googleClientSecret;

  return {
    trustHost: true,
    secret,
    session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
    pages: { signIn: "/login", error: "/login" },
    providers: [
      Credentials({
        name: "Credentials",
        credentials: { username: {}, password: {} },
        authorize: async (c, req) => {
          const ip = req?.headers?.get?.("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
          const u = await authenticateCredentials(
            String(c?.username || ""),
            String(c?.password || ""),
            ip,
          );
          return u ? { id: u.id, name: u.name, email: u.email || undefined, role: u.role } : null;
        },
      }),
      ...(googleOn
        ? [
            Google({
              clientId: cfg.googleClientId,
              clientSecret: cfg.googleClientSecret,
              allowDangerousEmailAccountLinking: true,
            }),
          ]
        : []),
    ],
    callbacks: {
      async signIn({ user, account }) {
        if (account?.provider !== "google") return true; // credentials already vetted in authorize
        const email = user.email?.toLowerCase();
        if (!email) return false;
        const resolved = await resolveOAuthUser(email, user.name || email);
        if (!resolved) return false; // not on the approved list → NextAuth shows "not authorized"
        (user as { role?: Role; id?: string }).role = resolved.role;
        (user as { id?: string }).id = resolved.id;
        return true;
      },
      async jwt({ token, user }) {
        if (user) {
          token.role = (user as { role?: Role }).role;
          token.uid = (user as { id?: string }).id;
        }
        return token;
      },
      async session({ session, token }) {
        if (session.user) {
          (session.user as { role?: Role }).role = token.role as Role;
          (session.user as { id?: string }).id = token.uid as string;
        }
        return session;
      },
    },
  };
});
