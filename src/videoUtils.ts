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