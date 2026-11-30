export const BLUR_VARIANCE_THRESHOLD = 20;
const MAX_BLUR_CHECK_DIMENSION = 800;
const MAX_UPLOAD_DIMENSION = 1600;
const JPEG_QUALITY = 0.8;
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

export interface ProcessedImageResult {
  file: File;
  isBlurry: boolean;
  variance: number;
}

export async function processAndCheckImage(file: File): Promise<ProcessedImageResult> {
  if (!file.type.startsWith('image/')) {
    return { file, isBlurry: false, variance: BLUR_VARIANCE_THRESHOLD };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode error'));
      el.src = objectUrl;
    });

    const originalWidth = img.width;
    const originalHeight = img.height;

    // 1. Resize and compress to max 1600px JPEG quality 0.8 on canvas
    const uploadScale = Math.min(1, MAX_UPLOAD_DIMENSION / Math.max(originalWidth, originalHeight, 1));
    const uploadW = Math.max(16, Math.round(originalWidth * uploadScale));
    const uploadH = Math.max(16, Math.round(originalHeight * uploadScale));

    const canvas = document.createElement('canvas');
    canvas.width = uploadW;
    canvas.height = uploadH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { file, isBlurry: false, variance: BLUR_VARIANCE_THRESHOLD };
    }

    ctx.drawImage(img, 0, 0, uploadW, uploadH);

    // Blur check calculation using lower res scale (max 800px)
    const blurScale = Math.min(1, MAX_BLUR_CHECK_DIMENSION / Math.max(originalWidth, originalHeight, 1));
    const blurW = Math.max(8, Math.round(originalWidth * blurScale));
    const blurH = Math.max(8, Math.round(originalHeight * blurScale));

    const blurCanvas = document.createElement('canvas');
    blurCanvas.width = blurW;
    blurCanvas.height = blurH;
    const blurCtx = blurCanvas.getContext('2d');
    let variance = BLUR_VARIANCE_THRESHOLD;
    let isBlurry = false;

    if (blurCtx) {
      blurCtx.drawImage(img, 0, 0, blurW, blurH);
      const { data } = blurCtx.getImageData(0, 0, blurW, blurH);

      const gray = new Float32Array(blurW * blurH);
      for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
        gray[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
      }

      const gridCols = 8;
      const gridRows = 8;
      const tileW = Math.max(3, Math.floor((blurW - 2) / gridCols));
      const tileH = Math.max(3, Math.floor((blurH - 2) / gridRows));
      const tileVariances: number[] = [];

      for (let gy = 0; gy < gridRows; gy++) {
        const yStart = 1 + gy * tileH;
        const yEnd = gy === gridRows - 1 ? blurH - 1 : Math.min(blurH - 1, yStart + tileH);
        for (let gx = 0; gx < gridCols; gx++) {
          const xStart = 1 + gx * tileW;
          const xEnd = gx === gridCols - 1 ? blurW - 1 : Math.min(blurW - 1, xStart + tileW);

          let sum = 0;
          let sumSq = 0;
          let count = 0;

          for (let y = yStart; y < yEnd; y++) {
            const rowOffset = y * blurW;
            for (let x = xStart; x < xEnd; x++) {
              const idx = rowOffset + x;
              const lap =
                gray[idx - blurW] +
                gray[idx + blurW] +
                gray[idx - 1] +
                gray[idx + 1] -
                4 * gray[idx];
              sum += lap;
              sumSq += lap * lap;
              count++;
            }
          }

          if (count > 0) {
            const mean = sum / count;
            tileVariances.push(Math.max(0, sumSq / count - mean * mean));
          }
        }
      }

      if (tileVariances.length > 0) {
        tileVariances.sort((a, b) => b - a);
        const topCount = Math.max(1, Math.ceil(tileVariances.length * 0.25));
        let topSum = 0;
        for (let i = 0; i < topCount; i++) {
          topSum += tileVariances[i];
        }
        variance = topSum / topCount;
        isBlurry = variance < BLUR_VARIANCE_THRESHOLD;
      }
    }

    const compressedBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/jpeg', JPEG_QUALITY);
    });

    const finalFile = compressedBlob
      ? new File([compressedBlob], file.name.replace(/\.[^/.]+$/, '') + '.jpg', {
          type: 'image/jpeg',
          lastModified: Date.now(),
        })
      : file;

    return {
      file: finalFile,
      isBlurry,
      variance,
    };
  } catch {
    return { file, isBlurry: false, variance: BLUR_VARIANCE_THRESHOLD };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function checkImageBlur(file: File): Promise<{ isBlurry: boolean; variance: number }> {
  const res = await processAndCheckImage(file);
  return { isBlurry: res.isBlurry, variance: res.variance };
}
