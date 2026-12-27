// import { generatePresignedURL } from "./auth";
import type { ApiConfig } from "./config";
import type { Video } from "./db/videos";

export async function getVideoAspectRation(filePath:string) : Promise<string>{
    
    const proc = Bun.spawn(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", filePath])
    
    const stdoutText = await new Response(proc.stdout).text();
    const stderrText = await new Response(proc.stderr).text();
    const exitCode = await proc.exited;

    if (exitCode != 0) {
        throw new Error(`Error processing video ${stderrText}`);
    }

    const meta = JSON.parse(stdoutText).streams[0];

    if (Math.floor(meta.height*16/9) == meta.width) {
        return "landscape";
    } else if (Math.floor(meta.width*16/9) == meta.height) {
        return "portrait";
    } else {
        return "other";
    }
}

export async function processVideoForFastStart(filePath:string) : Promise<string> {
    const tkns = filePath.split(".");
    const newPath = `${tkns[0]}.processed.mp4`;

    const proc = Bun.spawn(["ffmpeg", "-i", filePath, "-movflags", "faststart", "-map_metadata", "0", "-codec", "copy", "-f", "mp4", newPath])
    
    // const stdoutText = await new Response(proc.stdout).text();
    const stderrText = await new Response(proc.stderr).text();
    const exitCode = await proc.exited;

    if (exitCode != 0) {
        throw new Error(`Error processing video ${stderrText}`);
    }

    return newPath;

}

// export function dbVideoToSignedVideo(cfg: ApiConfig, video: Video) {
//     if (video.videoURL) {
//         video.videoURL = generatePresignedURL(cfg, video.videoURL, 3600);
//     }

//     return video;
// }