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
import { getVideoAspectRation, processVideoForFastStart } from "../videoUtils";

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

    const fastStartVideo = await processVideoForFastStart(assetPath);
    
    const prefix = await getVideoAspectRation(fastStartVideo);
    const objectKey = `${prefix}/${assetName}`;
    const s3file: S3File = cfg.s3Client.file(objectKey, {type: file.type});
    
    await s3file.write(Bun.file(fastStartVideo));

    await Bun.file(assetPath).delete();
    await Bun.file(fastStartVideo).delete();

    // videoMetadata.videoURL= `https://${cfg.s3Bucket}.s3.${cfg.s3Region}.amazonaws.com/${objectKey}`;
    // videoMetadata.videoURL= `${objectKey}`;
    videoMetadata.videoURL= `https://${cfg.s3CfDistribution}/${objectKey}`;
  
    updateVideo(db, videoMetadata);
  
    return respondWithJSON(200, videoMetadata);
}
