import { previewDriveFingerprintImpact } from "../lib/drive-pdf-sync.ts";

try {
  console.log(JSON.stringify(await previewDriveFingerprintImpact(), null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
