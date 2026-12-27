import type * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

/**
 * Exports ONLY the standalone Blackwater County world module (excluding the
 * temporary drone camera controller) so it can be archived or imported directly
 * into PlayCanvas Editor or any glTF 2.0-compatible 3D pipeline.
 */

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function exportWorldAsGlb(
  worldGroup: THREE.Group,
  filename = 'blackwater_county_1926.glb',
): Promise<void> {
  const exporter = new GLTFExporter();
  return new Promise((resolve, reject) => {
    exporter.parse(
      worldGroup,
      (result) => {
        if (result instanceof ArrayBuffer) {
          const blob = new Blob([result], { type: 'model/gltf-binary' });
          triggerDownload(blob, filename);
          resolve();
        } else {
          const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
          triggerDownload(blob, filename.replace(/\.glb$/i, '.gltf'));
          resolve();
        }
      },
      (err) => reject(err),
      { binary: true, onlyVisible: true },
    );
  });
}

export function exportWorldManifestJson(
  manifest: Record<string, unknown>,
  filename = 'blackwater_county_manifest.json',
): void {
  const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
  triggerDownload(blob, filename);
}
