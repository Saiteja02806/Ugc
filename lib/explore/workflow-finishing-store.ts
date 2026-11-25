import "server-only";

import { createClient } from "@supabase/supabase-js";
import { ExploreFinishError, parseExploreFinishReceipt, type ExploreFinishDraft } from "@/worker/src/lib/explore-finishing-contract";

function database() {
  const url = process.env.SUPABASE_URL?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new ExploreFinishError("Video finishing storage is not configured.",503);
  return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
}

/** App-only reservation/recovery. Transcription claims, files and paid API
 * clients stay in the worker; both runtimes use the same pure receipt parser. */
export class ExploreFinishingRequestStore {
  constructor(private readonly db = database()) {}
  async read(owner: string, key: string) {
    const { data,error } = await this.db.from("explore_video_finishes").select("user_id,request_key,fingerprint,draft,job_id,output_asset_id,status,transcript,speech_duration_ms")
      .eq("user_id",owner).eq("request_key",key).maybeSingle();
    if (error) throw new ExploreFinishError("Could not read the saved finishing request.",503);
    return data ? parseExploreFinishReceipt(data,owner,key) : null;
  }
  async create(owner: string, key: string, fingerprint: string, draft: ExploreFinishDraft) {
    // New clip compositions have one additional owned opening soundtrack, and
    // visual block / screenshot overlay drafts reference extra owned videos/images.
    // Existing RPCs verify legacy source fields atomically; verify every nested ID
    // before a finishing request can be created.
    if (draft.composition?.sourceAudioAssetId) await this.asset(owner, draft.composition.sourceAudioAssetId, "audio");
    const extraChecks = new Map<string, "video" | "image">();
    for (const block of draft.blocks ?? []) {
      if (block.kind === "video") extraChecks.set(`video:${block.assetId}`, "video");
      else if (block.kind === "image") extraChecks.set(`image:${block.assetId}`, "image");
    }
    for (const overlay of draft.imageOverlays ?? []) {
      const collection = overlay.mediaKind === "video" ? "video" : "image";
      extraChecks.set(`${collection}:${overlay.assetId}`, collection);
    }
    for (const [entryKey, collection] of extraChecks) {
      const assetId = entryKey.slice(entryKey.indexOf(":") + 1);
      await this.asset(owner, assetId, collection);
    }
    const { data,error } = await this.db.rpc("explore_create_video_finish",{p_user_id:owner,p_request_key:key,p_fingerprint:fingerprint,p_draft:draft});
    if (error) {
      const messages: Record<string,string> = {
        explore_finish_conflict: "This request was already used for different edits.",
        explore_finish_busy: "Wait for your current finishing job to end before applying another edit.",
        explore_finish_asset_unavailable: "A selected media file is no longer available.",
      };
      const code = Object.keys(messages).find(code => error.message.includes(code));
      throw new ExploreFinishError(code ? messages[code] : "Could not save the finishing request.",code ? 409 : 503,code ?? "explore_finish_storage_error");
    }
    const receipt = parseExploreFinishReceipt(data,owner,key);
    if (receipt.fingerprint !== fingerprint || JSON.stringify(receipt.draft) !== JSON.stringify(draft)) throw new ExploreFinishError("The saved finishing draft is different.",409);
    return receipt;
  }
  async asset(owner: string, id: string, collection: "video" | "audio" | "image") {
    let query = this.db.from("media_assets").select("id,user_id,collection,mime_type,status,deleted_at")
      .eq("id",id).eq("user_id",owner).eq("status","ready").is("deleted_at",null);
    query = collection === "image"
      ? query.in("collection", ["image", "influencer"]).like("mime_type", "image/%")
      : query.eq("collection", collection);
    const { data,error } = await query.maybeSingle();
    if (error) throw new ExploreFinishError("Could not check the finished video.",503);
    const collectionMatches = collection === "image"
      ? (data?.collection === "image" || data?.collection === "influencer")
      : data?.collection === collection;
    if (!data || data.id !== id || data.user_id !== owner || !collectionMatches || data.status !== "ready" || data.deleted_at !== null) throw new ExploreFinishError("The finished video is unavailable.",404);
    return data;
  }
}
