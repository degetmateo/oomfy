import { execFile } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import ffmpegStatic from 'ffmpeg-static';
import { BadRequestError } from '../../errors/AppError.js';
import { ImageProcessorService } from './ImageProcessorService.js';

const execFileAsync = promisify(execFile);

export interface ProcessedGifVideoResult {
  type: 'gif_video';
  mp4Buffer: Buffer;
  mp4Bytes: number;
  posterBuffer: Buffer;
  posterBytes: number;
  width: number;
  height: number;
  aspectRatio: number;
}

export class GifVideoProcessorService {
  public static resolveFfmpegPath(): string {
    const resolved = (process.env.FFMPEG_PATH || ffmpegStatic || '').trim();
    if (!resolved) {
      throw new BadRequestError('El binario de ffmpeg no está disponible en el servidor.');
    }
    return resolved;
  }

  public static async processGif(gifBuffer: Buffer): Promise<ProcessedGifVideoResult> {
    const ffmpegPath = this.resolveFfmpegPath();
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'oomfy-gif-'));
    const inputPath = path.join(tmpDir, 'input.gif');
    const outputPath = path.join(tmpDir, 'output.mp4');

    try {
      const [, poster] = await Promise.all([
        fs.writeFile(inputPath, gifBuffer),
        ImageProcessorService.extractGifPoster(gifBuffer),
      ]);

      const args = [
        '-y',
        '-f', 'gif',
        '-i', inputPath,
        '-an',
        '-c:v', 'libx264',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        '-preset', 'veryfast',
        '-crf', '23',
        '-vf', "scale='min(1080,iw)':-2:flags=lanczos,scale=trunc(iw/2)*2:trunc(ih/2)*2",
        outputPath,
      ];

      await execFileAsync(ffmpegPath, args, { timeout: 30_000, maxBuffer: 2 * 1024 * 1024 });
      const mp4Buffer = await fs.readFile(outputPath);
      if (mp4Buffer.byteLength === 0) {
        throw new BadRequestError('La conversión del GIF generó un video vacío.');
      }

      return {
        type: 'gif_video',
        mp4Buffer,
        mp4Bytes: mp4Buffer.byteLength,
        posterBuffer: poster.buffer,
        posterBytes: poster.bytes,
        width: poster.width,
        height: poster.height,
        aspectRatio: poster.aspectRatio,
      };
    } catch (err) {
      if (err instanceof BadRequestError) throw err;
      throw new BadRequestError('No se pudo convertir el GIF a video MP4.');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
