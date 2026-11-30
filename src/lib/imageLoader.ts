import { fitWithin } from './layout';

/** 端末のメモリ不足を防ぐため、読み込み画像の長辺をこのサイズまで縮小する */
export const MAX_IMAGE_SIDE = 2048;

export const ACCEPT_TYPES = 'image/png,image/jpeg,image/webp,image/heic,image/heif,image/*';

export interface LoadedDesign {
  name: string;
  width: number;
  height: number;
  /** 元画像のピクセル（背景除去の復元用）。端末メモリ内のみに保持 */
  pixels: ImageData;
  /** 元サイズ（縮小前） */
  originalWidth: number;
  originalHeight: number;
}

export class ImageLoadError extends Error {}

function isHeic(file: File): boolean {
  return /image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
}

function decode(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    // Object URL は端末内の参照であり、外部送信はされない。デコード後すぐ解放する。
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    const done = () => {
      img.onload = null;
      img.onerror = null;
      URL.revokeObjectURL(url);
    };
    img.onload = () => {
      done();
      resolve(img);
    };
    img.onerror = () => {
      done();
      reject(new Error('decode failed'));
    };
    img.src = url;
  });
}

/** 形式チェックとデコード（失敗時は日本語メッセージの ImageLoadError） */
async function decodeChecked(file: File): Promise<HTMLImageElement> {
  if (file.type && !file.type.startsWith('image/') && !isHeic(file)) {
    throw new ImageLoadError('画像ファイルを選択してください（PNG / JPEG / WebP / HEIC）。');
  }
  let img: HTMLImageElement;
  try {
    img = await decode(file);
  } catch {
    if (isHeic(file)) {
      throw new ImageLoadError(
        'このブラウザでは HEIC 画像を表示できません。写真アプリで画像を JPEG / PNG として保存し直すか、スクリーンショットを撮って読み込んでください。',
      );
    }
    throw new ImageLoadError('画像を読み込めませんでした。別の画像（PNG / JPEG / WebP）でお試しください。');
  }
  return img;
}

/**
 * 画像ファイルを指定の Canvas に（長辺 maxSide 以下に縮小して）描画する。
 * 基準写真の読み込みに使用。端末内のみで処理する。
 */
export async function drawFileToCanvas(
  file: File,
  canvas: HTMLCanvasElement,
  maxSide = MAX_IMAGE_SIDE,
): Promise<{ width: number; height: number }> {
  const img = await decodeChecked(file);
  if (!img.naturalWidth || !img.naturalHeight) throw new ImageLoadError('画像のサイズを取得できませんでした。');
  const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight, maxSide);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ImageLoadError('画像の処理に失敗しました（Canvas が利用できません）。');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);
  img.removeAttribute('src');
  return { width, height };
}

/**
 * 画像ファイルを端末内で読み込み、必要に応じて縮小したピクセルデータを返す。
 * サーバーへのアップロードは一切行わない。
 */
export async function loadDesignFile(file: File): Promise<LoadedDesign> {
  const img = await decodeChecked(file);
  const ow = img.naturalWidth;
  const oh = img.naturalHeight;
  if (!ow || !oh) throw new ImageLoadError('画像のサイズを取得できませんでした。');
  const { width, height } = fitWithin(ow, oh, MAX_IMAGE_SIDE);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new ImageLoadError('画像の処理に失敗しました（Canvas が利用できません）。');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height);
  // 作業用 Canvas のメモリを即解放（iOS Safari は Canvas メモリ上限が厳しいため）
  canvas.width = 0;
  canvas.height = 0;
  img.removeAttribute('src');
  return { name: file.name, width, height, pixels, originalWidth: ow, originalHeight: oh };
}
