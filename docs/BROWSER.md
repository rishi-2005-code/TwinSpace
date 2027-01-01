# Public studio

[Open TwinSpace](https://twinspace-studio.ornatemerit16.chatgpt.site) in a recent desktop or mobile browser. A laptop or desktop with several gigabytes of free memory is recommended for larger sets. The site needs a secure context, browser storage, WebAssembly SIMD, Web Workers, OffscreenCanvas and Web Crypto. The viewer supports WebGL 2 and has a software fallback.

1. Choose **Upload photos** or drop images on the workspace. Select a thumbnail to make it the first photo.
2. Choose **Build twin**. The browser fetches its processing files on demand, up to about 49 MB before compression. Your building photos stay on the device.
3. Leave the tab open. Larger sets can take several minutes. A closed tab interrupts the computation. Reopen the same site in the same browser to restart unfinished jobs.
4. Inspect the result label and aligned photo count. Try **Point Cloud** or **Wireframe** to check the coverage. Use **Twin details → Set model scale** with a known distance before taking measurements.
5. Use **Operations** to check the camera map, locate equipment and manage inspection records. The [operations guide](OPERATIONS.md) includes sensor status, reports, areas and scale checks.
6. Use **Export** for the textured GLB, colored PLY, calibrated IFC4, snapshot, project data or full backup. **Guide → Try a practice build** runs the same pipeline on 24 rendered factory photos.

## Photographs

| Capture | Result |
| --- | --- |
| One photo | A textured estimate of the visible surface. A missing side, roof or interior stays unknown. |
| Several overlapping views | Camera alignment and a fused surface for areas with enough visual evidence. |
| Poor or disconnected coverage | A partial reconstruction or an explicitly labeled first-photo depth preview. |

For a building exterior, move between shots and keep roughly 70% overlap. Take 12–40 views in walking order using one lens and orientation. Cover corners, entrances and both ends of long walls. For interiors, capture transitions through doorways. Prefer soft daylight. Glass, repeated windows, blank walls and moving equipment may result in distorted or missing surfaces. Stay in permitted, safe areas.

The browser accepts up to 80 still images, 32 MiB each and 512 MiB per batch. Use JPEG, PNG, WebP or a browser-supported AVIF, HEIC or TIFF. Convert unsupported files to JPEG. The browser checks that the short side is at least 128 pixels, the aspect ratio at most 6 to 1 and the image at most 66 megapixels. Very large images can still exceed a phone’s memory. For more than 12 images the matcher prioritizes nearby frames and the loop back to the first frame.

Dimensions are estimates even after calibration. Check them on site before using them for construction, safety or maintenance. Photos cannot supply telemetry or certify concealed structure.

## Storage and privacy

The public URL opens a separate workspace in each browser profile. Projects, re-encoded photos, models, manual readings, pins and measurements are stored in IndexedDB. Sample edits use local storage. No account, photo upload endpoint or third-party inference service is needed. The host still receives requests for the page, samples and engine assets. Re-encoding removes EXIF information but visible details remain in the textures.

Anyone with access to the same browser profile can see the projects. Clearing site data, eviction under storage pressure and leaving a private session can erase them. Choose **Export → Project backup** to preserve important projects before clearing storage. Use **On this device → Restore a backup** to open a copy in another browser. Backups are unencrypted and contain photographs. GLB, JSON and IFC can include work records. The URL fragment is a local project identifier. Sharing it does not transfer your project. For synchronized accounts, a persistent project volume or automatic sensor ingestion, use the [server edition](SETUP.md).

## Building and testing

### Build and publish

Use Node.js 24 from the repository root.

```sh
cd web
npm ci
npm run build:browser
npm test
npm run test:browser
npm run test:browser -- --full
```

Publish the **contents of `web/site-dist`** at the root of an HTTPS static host. Serve JavaScript ES modules as JavaScript, `.wasm` as `application/wasm`, and `.bin` as binary. Preserve paths and content. Allow same-origin module workers, WebAssembly compilation, and local blob images and fetches. Do not rewrite missing engine files to HTML. Revalidate the HTML and unversioned engine files when publishing updates. The live site and private GitHub repository have separate releases. A Git push alone does not change production.

The first build downloads the pinned quantized Small ONNX model and checks its SHA-256 digest. For an offline build, cache it at `.data/models/depth-anything-v2-small-q8.onnx` in the repository root or set `TWINSPACE_MODELS` to its directory. Set `TWINSPACE_OFFLINE=1` to require the cached file. See [model and package notices](../THIRD_PARTY.md).

The operations tests exercise 3D measurements, calibration, capture diagnostics, maintenance scheduling, sensor state, reports, IFC output and backup validation. The browser tests run the production worker under Node with a test canvas, worker threads and an in-memory IndexedDB. They check guest uploads, duplicate images, cancellation, retry, data persistence, revision conflicts, model exports and aborted or invalid input. The full test also reconstructs the 24-image factory orbit and checks camera coverage, reprojection error, triangle counts and embedded textures. Test adapters remain outside the website. On the live site, verify **Guide → Try a practice build → Build twin**, revisit a camera and export the GLB.

## Reconstruction

1. The browser corrects image orientation during decoding and saves JPEG copies with a long side up to 1,800 pixels. Identical encoded images are deduplicated. A Web Lock serializes builds across tabs where supported.
2. For multiple views, COLMAP WebAssembly extracts SIFT features from consistently sized images. A SIMD matcher performs nearest-neighbor ratio and reciprocal checks. COLMAP estimates shared camera intrinsics, camera poses and sparse landmarks.
3. ONNX Runtime Web estimates relative inverse depth with Depth Anything V2 Small. The worker fits these estimates to landmark depths using robust regression, then applies local corrections with Delaunay interpolation. Up to 24 distinct views contribute depth maps.
4. Signed distances fuse in a bounded volume. Marching cubes extracts the observed surface. Connected component filtering and Taubin smoothing reduce isolated fragments and voxel artifacts. The worker chooses photo textures using viewing direction, depth agreement and nearby triangles.
5. The worker writes a Y-up textured GLB and a colored binary PLY. The longest bounding-box dimension is ten relative units until the user sets a scale. The server edition uses a different native pipeline with additional depth refinement.

The checked-in matcher is built from `web/src/browser/match.c`. To rebuild it with Zig 0.13.0, run the following from `web/src/browser`.

```sh
zig cc -target wasm32-freestanding -msimd128 -O3 -ffreestanding -nostdlib \
  -Wl,--no-entry -Wl,--export=input -Wl,--export=output -Wl,--export=match \
  -Wl,--export-memory -Wl,--strip-all match.c -o match.wasm
```
