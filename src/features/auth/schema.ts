import { z } from "zod";

export const loginSchema = z.object({
  username: z.string().trim().min(1, { error: "v.required" }).max(60),
  password: z.string().min(1, { error: "v.required" }).max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const localeSchema = z.enum(["en", "bn"]);
