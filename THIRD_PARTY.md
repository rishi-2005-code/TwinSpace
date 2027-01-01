# Dependencies and attribution

The browser and server dependency versions are recorded in [web/package-lock.json](web/package-lock.json) and [uv.lock](uv.lock). License information for the browser libraries, icons and fonts is also included in [the bundled notices](web/public/licenses.txt).

## Depth model

TwinSpace uses the **Small** variant of [Depth Anything V2](https://github.com/DepthAnything/Depth-Anything-V2) by Lihe Yang and collaborators, released under [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0). The [original Small model card](https://huggingface.co/depth-anything/Depth-Anything-V2-Small-hf) and the [ONNX Community conversion](https://huggingface.co/onnx-community/depth-anything-v2-small) document the source. Other sizes have separate terms.

[The downloader](server/reconstruction/depth.py) fetches the ONNX Community file `onnx/model.onnx` from revision `4472b7362082ad9968fee890ca0f1e5aca36b93d`. It checks the 99,060,839-byte size and SHA-256 digest `afb6a5c28f3b6bf1618c6e43f02073ef9dfdc70e937502d51603e57b0a1df10c` before installing. The repository contains no weights. The Docker build installs a verified copy for offline inference.

The [static asset packager](web/scripts/engine-assets.mjs) uses the same Small model revision, file `onnx/model_quantized.onnx`, with SHA-256 digest `fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d`. The 27,258,801 original bytes are split into four static files for transport and reassembled and checked on the device. The Apache 2.0 license accompanies the deployment in `/engine/licenses.txt`.

## Software

- [COLMAP and pycolmap](https://github.com/colmap/colmap) provide camera recovery and feature matching. See Schönberger and Frahm, *Structure-from-Motion Revisited*, CVPR 2016.
- [ONNX Runtime](https://onnxruntime.ai/), [OpenCV](https://opencv.org/), [NumPy](https://numpy.org/), [SciPy](https://scipy.org/) and [scikit-image](https://scikit-image.org/) provide numerical, image and inference routines. Pillow and pillow-heif decode images.
- FastAPI, Starlette, Uvicorn, python-multipart and argon2-cffi provide the HTTP server, form handling and password hashing.
- The browser build includes [colmap-wasm](https://github.com/obraia/colmap-wasm), ONNX Runtime Web, Delaunator, robust-predicates and idb. The published engine notices include COLMAP’s third-party notices. The SIMD matcher is compiled from [the included C source](web/src/browser/match.c). Three.js supplies the marching cubes lookup tables.
- React, Three.js, Lucide, Inter and Manrope power the studio. [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) accelerates camera and character collisions on the original scan. Vite and TypeScript build the web application.
- Optional tools include Trimesh, Embreex, pytest, Playwright, Prettier, Ruff, @napi-rs/canvas and fake-indexeddb.

The included architectural scenes, practice frames and screenshots were created for TwinSpace. The [COLMAP South Building dataset](https://colmap.github.io/datasets.html) was used separately for manual validation. It is not redistributed with this project.
