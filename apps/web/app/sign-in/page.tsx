"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import s from "./sign-in.module.css";

export default function SignInPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    const { error } = await authClient.signIn.email({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
    setPending(false);
    if (error) return setError(error.message ?? "Sign-in failed");
    router.push("/admin");
    router.refresh();
  }

  return (
    <div className={s.page}>
      <section className={s.art} aria-hidden="true">
        <blockquote className={s.quote}>
          <p>Drafts never touch live traffic. Only a frozen, evaluated version can be published.</p>
          <footer>Agent Foundation</footer>
        </blockquote>
      </section>
      <section className={s.panel}>
        <Link href="/" className={s.logo}>
          Agent Foundation
        </Link>
        <h1>Sign in</h1>
        <p className={s.lede}>Use your organization account to open the admin console and Studio.</p>
        <form onSubmit={onSubmit} className={s.form}>
          <label>
            Email
            <input name="email" type="email" autoComplete="email" required placeholder="admin@orbitly.test" />
          </label>
          <label>
            Password
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          {error && (
            <p role="alert" className={s.error}>
              {error}
            </p>
          )}
          <button type="submit" disabled={pending}>
            {pending ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </section>
    </div>
  );
}
