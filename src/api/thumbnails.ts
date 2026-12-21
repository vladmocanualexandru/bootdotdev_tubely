import { getBearerToken, validateJWT } from "../auth";
import { respondWithJSON } from "./json";
import { getVideo, updateVideo } from "../db/videos";
import type { ApiConfig } from "../config";
import { pathToFileURL, type BunRequest } from "bun";
import { BadRequestError, NotFoundError, UserForbiddenError } from "./errors";
import { newDatabase } from "../db/db";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { bundlerModuleNameResolver } from "typescript";

const MAX_UPLOAD_SIZE = 10 << 20; //equivalent to 10 * 1024 * 1024
const PERMITTED_THUMBNAIL_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png"
];

// type Thumbnail = {
//   data: ArrayBuffer;
//   mediaType: string;
// };

// const videoThumbnails: Map<string, Thumbnail> = new Map();

// export async function handlerGetThumbnail(cfg: ApiConfig, req: BunRequest) {
//   const { videoId } = req.params as { videoId?: string };
//   if (!videoId) {
//     throw new BadRequestError("Invalid video ID");
//   }

//   const video = getVideo(cfg.db, videoId);
//   if (!video) {
//     throw new NotFoundError("Couldn't find video");
//   }

//   const thumbnail = videoThumbnails.get(videoId);
//   if (!thumbnail) {
//     throw new NotFoundError("Thumbnail not found");
//   }

//   return new Response(thumbnail.data, {
//     headers: {
//       "Content-Type": thumbnail.mediaType,
//       "Cache-Control": "no-store",
//     },
//   });
// }

export async function handlerUploadThumbnail(cfg: ApiConfig, req: BunRequest) {
  const { videoId } = req.params as { videoId?: string };
  if (!videoId) {
    throw new BadRequestError("Invalid video ID");
  }

  const token = getBearerToken(req.headers);
  const userID = validateJWT(token, cfg.jwtSecret);

  console.log("uploading thumbnail for video", videoId, "by user", userID);

  const formData = await req.formData();
  const file = formData.get("thumbnail");
  
  if (!(file instanceof File)) {
    throw new BadRequestError("Thumbnail file missing");
  }

  if (!PERMITTED_THUMBNAIL_TYPES.includes(file.type)) {
    throw new BadRequestError("Unsupported extension.");  
  }
  
  if (file.size > MAX_UPLOAD_SIZE) {
    throw new BadRequestError("File too large");  
  }

  const db = newDatabase("tubely.db");
  const videoMetadata = getVideo(db, videoId);
  if (videoMetadata?.userID != userID) {
    throw new UserForbiddenError ("Not allowed to upload thumbnails for other users.");
  }

  const fileArrayBuffer = await file.arrayBuffer();
  // const assetName = `${videoId}.${file.type.split('/')[1]}`
  const assetName = `${randomBytes(32).toString("base64url")}.${file.type.split('/')[1]}`
  const assetPath = path.join(cfg.assetsRoot, assetName);

  Bun.write(assetPath, fileArrayBuffer);

  videoMetadata.thumbnailURL= `http://localhost:${cfg.port}/assets/${assetName}`;

  updateVideo(db, videoMetadata);

  return respondWithJSON(200, videoMetadata);
}
