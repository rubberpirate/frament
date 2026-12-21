import { toNextJsHandler } from "better-auth/next-js";
import { server } from "@/lib/server";

export const { GET, POST } = toNextJsHandler(server.auth);
