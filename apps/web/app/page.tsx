import Link from "next/link";

export default function Home() {
  return (
    <main>
      <p>Agent Foundation is running.</p>
      <Link href="/admin">Admin</Link>
    </main>
  );
}
