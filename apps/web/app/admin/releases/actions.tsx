"use client";

import { useState } from "react";

type Version = {
  id: string;
  number: number;
  status: string;
  live: boolean;
  hash: string;
  evalStatus: string | null;
  passRate: number | null;
};

async function readError(res: Response) {
  const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  return body?.error?.message ?? `Request failed (${res.status})`;
}

export function ReleaseActions(props: {
  agentId: string;
  canWrite: boolean;
  canManage: boolean;
  canEval: boolean;
  versions: Version[];
}) {
  const [message, setMessage] = useState<string | null>(null);

  async function post(url: string, body: unknown) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(await readError(res));
    window.location.reload();
  }

  return (
    <>
      {props.canWrite && (
        <button
          type="button"
          onClick={() =>
            post("/api/admin/releases", { action: "candidate", agentId: props.agentId }).catch((e: unknown) =>
              setMessage(e instanceof Error ? e.message : "failed"),
            )
          }
        >
          Create candidate from draft
        </button>
      )}
      <table>
        <thead>
          <tr>
            <th>Version</th>
            <th>Status</th>
            <th>Hash</th>
            <th>Eval</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {props.versions.map((v) => (
            <tr key={v.id}>
              <td>
                v{v.number}
                {v.live ? " live" : ""}
              </td>
              <td>{v.status}</td>
              <td>{v.hash}</td>
              <td>
                {v.evalStatus ?? "—"}
                {v.passRate !== null ? ` ${(v.passRate * 100).toFixed(0)}%` : ""}
              </td>
              <td>
                {props.canEval &&
                  (v.status === "candidate" || v.status === "eval_failed" || v.status === "eval_passed") && (
                    <button
                      type="button"
                      onClick={() =>
                        post("/api/admin/evals", { agentId: props.agentId, versionId: v.id }).catch(
                          (e: unknown) => setMessage(e instanceof Error ? e.message : "failed"),
                        )
                      }
                    >
                      Run eval
                    </button>
                  )}
                {props.canManage && v.status === "eval_passed" && (
                  <button
                    type="button"
                    onClick={() =>
                      post("/api/admin/releases", {
                        action: "approve",
                        agentId: props.agentId,
                        versionId: v.id,
                      }).catch((e: unknown) => setMessage(e instanceof Error ? e.message : "failed"))
                    }
                  >
                    Approve
                  </button>
                )}
                {props.canManage && v.status === "approved" && (
                  <button
                    type="button"
                    onClick={() =>
                      post("/api/admin/releases", {
                        action: "publish",
                        agentId: props.agentId,
                        versionId: v.id,
                      }).catch((e: unknown) => setMessage(e instanceof Error ? e.message : "failed"))
                    }
                  >
                    Publish
                  </button>
                )}
                {props.canManage && (v.status === "published" || v.status === "rolled_back") && !v.live && (
                  <button
                    type="button"
                    onClick={() =>
                      post("/api/admin/releases", {
                        action: "rollback",
                        agentId: props.agentId,
                        versionId: v.id,
                      }).catch((e: unknown) => setMessage(e instanceof Error ? e.message : "failed"))
                    }
                  >
                    Rollback
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {message && <p>{message}</p>}
    </>
  );
}
