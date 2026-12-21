import { respondWithJSON } from "./json";

import { type ApiConfig } from "../config";
import { S3Client, type BunRequest } from "bun";
import { BadRequestError, UserForbiddenError } from "./errors";
import { getBearerToken, validateJWT } from "../auth";
import { newDatabase } from "../db/db";
import { getVideo, updateVideo } from "../db/videos";
import path from "node:path";
import { randomBytes } from "node:crypto";
import type { S3File } from "bun";
import { getVideoAspectRation } from "../videoUtils";

const MAX_UPLOAD_SIZE = 1 << 30; //equivalent to 1GB
const PERMITTED_VIDEO_TYPES = [
  "video/mp4"
];

export async function handlerUploadVideo(cfg: ApiConfig, req: BunRequest) {
    const { videoId } = req.params as { videoId?: string };
    if (!videoId) {
      throw new BadRequestError("Invalid video ID");
    }
  
    const token = getBearerToken(req.headers);
    const userID = validateJWT(token, cfg.jwtSecret);
  
    console.log("uploading video", videoId, "by user", userID);
  
    const formData = await req.formData();
    const file = formData.get("video");
    
    if (!(file instanceof File)) {
      throw new BadRequestError("Video file missing");
    }
  
    if (!PERMITTED_VIDEO_TYPES.includes(file.type)) {
      throw new BadRequestError("Unsupported extension.");  
    }
    
    if (file.size > MAX_UPLOAD_SIZE) {
      throw new BadRequestError("File too large");  
    }
  
    const db = newDatabase("tubely.db");
    const videoMetadata = getVideo(db, videoId);
    if (videoMetadata?.userID != userID) {
      throw new UserForbiddenError ("Not allowed to upload videos for other users.");
    }
  
    const fileArrayBuffer = await file.arrayBuffer();
    // const assetName = `${videoId}.${file.type.split('/')[1]}`
    const assetName = `${randomBytes(32).toString("base64url")}.${file.type.split('/')[1]}`
    const assetPath = path.join(cfg.tempRoot, assetName);
  
    await Bun.write(assetPath, fileArrayBuffer); 
    // REFACTOR - SAVE FILE LOCALLY, OPEN IT, UPLOAD TO S3, DELETE LOCAL FILE

    /*
import { randomUUID } from "crypto";
import { tmpdir } from "os";
import path from "path";

// 1. Parse the form and pull out the file
const formData = await req.formData();
const file = formData.get("video");
if (!(file instanceof File)) {
  throw new BadRequestError("Video file missing");
}

// 2. Validate size and type
if (file.size > UPLOAD_LIMIT) {
  throw new BadRequestError("File exceeds the 1 GB limit");
}
if (file.type !== "video/mp4") {
  throw new BadRequestError("Invalid file type, only MP4 allowed");
}

// 3. Save to a temp file
const tempPath = path.join(tmpdir(), `${randomUUID()}.mp4`);

try {
  await Bun.write(tempPath, file);

  // 4. Upload the temp file to S3
  const key = `${videoId}.mp4`;
  await cfg.s3Client.file(key).write(Bun.file(tempPath), {
    type: file.type,
  });

  // 5. Update the DB with the S3 URL
  video.videoURL = `https://${cfg.s3Bucket}.s3.${cfg.s3Region}.amazonaws.com/${key}`;
  updateVideo(cfg.db, video);
} finally {
  // 6. Cleanup, runs on success and on failure
  await Bun.file(tempPath).delete();
}

return respondWithJSON(200, video);
    */

    // const localFileBuffer = await Bun.file(assetPath).arrayBuffer();

    const prefix = await getVideoAspectRation(assetPath);
    const objectKey = `${prefix}/${assetName}`;
    const s3file: S3File = cfg.s3Client.file(objectKey, {type: file.type});
    // await s3file.write(localFileBuffer);
    await s3file.write(Bun.file(assetPath));

    await Bun.file(assetPath).delete();

    // videoMetadata.videoURL= `http://localhost:${cfg.port}/assets/${assetName}`;
    videoMetadata.videoURL= `https://${cfg.s3Bucket}.s3.${cfg.s3Region}.amazonaws.com/${objectKey}`;
  
    updateVideo(db, videoMetadata);
  
    return respondWithJSON(200, videoMetadata);
}
