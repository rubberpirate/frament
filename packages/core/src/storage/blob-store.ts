import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { AppError } from "../errors.ts";

/** Where uploaded files and release artifacts live. Callers never see paths, only keys. */
export type BlobStore = {
  put(key: string, bytes: Uint8Array): Promise<void>;
  get(key: string): Promise<Uint8Array | null>;
  delete(key: string): Promise<void>;
};

const SAFE_KEY = /^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/;

/** Filesystem-backed store (node:fs so it also runs inside Next.js on Node) (a Docker volume in production). An S3 store would implement the same three methods. */
export function createFsBlobStore(rootDir: string): BlobStore {
  const root = resolve(rootDir);
  const pathFor = (key: string) => {
    const path = resolve(join(root, key));
    if (!SAFE_KEY.test(key) || key.includes("..") || !path.startsWith(`${root}/`)) {
      throw new AppError("VALIDATION_FAILED", "Invalid blob key");
    }
    return path;
  };

  return {
    async put(key, bytes) {
      const path = pathFor(key);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, bytes);
    },
    async get(key) {
      try {
        return new Uint8Array(await readFile(pathFor(key)));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },
    async delete(key) {
      await rm(pathFor(key), { force: true });
    },
  };
}
