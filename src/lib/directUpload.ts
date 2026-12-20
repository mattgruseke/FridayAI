// Big files (inspection reports run 10–30 MB) can't pass through our server: Vercel
// refuses request bodies over ~4.5 MB. So the server checks the file's details and
// hands back a one-time pass, and the browser uploads straight to Supabase storage
// with it. Storage's own rules still apply: the pass is only for the signed-in
// person's folder. Local mode (no Supabase) keeps the old multipart upload.

import { createClient } from "@/lib/supabase/server";
import { jsonResponse } from "@/lib/recordStore";

export type UploadRequest = { name: string; type: string; size: number };

export const isUploadRequest = (body: unknown): body is UploadRequest => {
  const b = body as UploadRequest;
  return typeof b?.name === "string" && typeof b?.type === "string" && typeof b?.size === "number" && b.size > 0;
};

// Answers { name, path, bucket, token } for the browser to upload with.
export const startDirectUpload = async (bucket: string, storagePath: string, name: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from(bucket).createSignedUploadUrl(storagePath);
  if (error) return jsonResponse({ message: error.message }, 500);
  return jsonResponse({ name, path: storagePath, bucket, token: data.token }, 201);
};
