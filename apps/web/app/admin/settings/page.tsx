import { getAdminSession } from "@/lib/session";
import { SecretsPanel } from "./secrets-panel";

export default async function SettingsPage() {
  const { principal } = await getAdminSession();
  return (
    <>
      <h1>Settings</h1>
      <h2>Organization secrets</h2>
      <p>Values are encrypted and write-only: once saved, they're never shown again.</p>
      <SecretsPanel orgId={principal.orgId} />
    </>
  );
}
