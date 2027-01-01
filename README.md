# TwinSpace

Turn overlapping photos of a building, factory, room or industrial site into a textured 3D model. Explore the surface in a browser, set its scale with one known length, mark assets and connect sensor readings to their locations.

**[Open TwinSpace](https://twinspace-studio.ornatemerit16.chatgpt.site)** · [Public studio guide](docs/BROWSER.md) · [Self-hosting](docs/SETUP.md)

The public studio runs in a visitor’s browser without an account. Choose **Upload photos → Build twin**, keep the tab open and use **Export** when it finishes. One photo estimates the visible surface. For a walk-around model, capture 12–40 overlapping views, including the roof and rear where accessible. Only photographed areas can be reconstructed.

Photos and projects stay in the browser profile. Download your work before clearing site data. The server edition below adds accounts, persistent storage across devices, a native reconstruction engine and external sensor ingestion.

![TwinSpace displaying the factory reconstructed from all 24 practice images](docs/reconstruction.png)

*This is a reconstruction from the 24 rendered practice views included in the repository. The original, hand-built sample is shown [here](docs/workspace.png). This screenshot uses the server edition. Each edition runs its own reconstruction pipeline on the practice images and user photos alike.*

## Start locally

Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) or Docker Engine with Compose. From the repository root, run

```sh
docker compose up --build
```

Open **[http://localhost:3000](http://localhost:3000)** once the server starts. The first build downloads the software and a verified 99 MB depth model. Subsequent reconstructions run locally on the CPU. No API key or GPU is required.

- **Try the complete workflow** with **Guide → Try a practice build → Build twin**. Watch the 24 photos become a new project. You can inspect the three marked samples while the job runs.
- **Use your own photos** with **Upload photos**. Drag files into the workspace, paste images, or use the phone camera. Give the twin a name if you like and select **Build twin**.
- **Keep your work** by creating an account from **Guest workspace** before switching browsers. Accounts and data belong to this installation. Sample edits stay in the current browser.
- **Stop and restart** with `docker compose down` and `docker compose up`. The named volume retains projects. Removing the volume deletes its data.

For a native installation, development mode, tests and server configuration, see [Setup and operation](docs/SETUP.md).

## Take photos that reconstruct well

1. Walk around the subject. Take 12–40 sharp pictures from different positions with about 70% overlap between neighboring views. Keep the same lens and exposure where possible. Rotating from a single spot gives very little depth information.
2. Cover corners and transitions. For a room, move along the walls and photograph doorways from both sides. For a large site, first reconstruct one connected area at a time. Avoid unsafe or unauthorized viewpoints.
3. Keep a known distance visible. Measure a doorway or a long straight wall on site. After the build, use **Twin details → Set model scale**, click its two endpoints and enter the length in metres or feet.
4. Check the aligned photo count. Open the photo strip to inspect individual views. Use **Add photos & rebuild** to fill gaps in a new version while keeping the original and its annotations.

| Input | What to expect |
| --- | --- |
| One photo | An estimated depth surface of what the camera could see. Hidden sides and interiors remain unknown. |
| Overlapping photos | A multi-view reconstruction of the largest connected set that can be aligned. Inspect the camera positions, mesh and point cloud. |
| Inconsistent or disconnected photos | Partial coverage is labeled. If a connected surface cannot be recovered, the studio shows a labeled depth preview from the first photo. |

The server accepts **1–80** JPEG, PNG, WebP, HEIC/HEIF, AVIF or TIFF still images. Limits are 32 MiB per file, 512 MiB per batch and 65 megapixels per photo. Each side must be at least 128 pixels and the aspect ratio at most 5:1. Keep sets above 26 images in walking order on the server. The [browser edition](docs/BROWSER.md#photographs) relies on walking order above 12 images and supports formats decoded by the browser.

**Accuracy matters.** Clear glass, shiny equipment, repeated windows, blank walls and moving people can create holes or distorted geometry. The model has relative scale until calibrated. Calibration does not correct local shape errors. Verify critical dimensions independently. This is a visualization and inspection tool. It cannot certify an as-built survey, establish concealed structure or infer equipment telemetry from photos.

## Work with your twin

| Tool | Use |
| --- | --- |
| 3D Model, Point Cloud, Wireframe | Inspect the textured surface, colored vertices or triangle edges. Drag to orbit, right-drag to pan, scroll to zoom and press **F** to reset. |
| Layers and Section cut | Toggle the grid, shadow, annotations and camera positions. Slide a plane along X, Y or Z to examine captured surfaces. |
| Measure **M** | Pick two points to save a distance. A reference length sets the scale for all measurements and geometry exports. |
| Add pin **P** | Attach a note, inspection status or sensor to a picked 3D location. Set thresholds, record readings manually or [connect a device on the server edition](docs/SENSORS.md). |
| Export | Download a textured GLB, binary colored PLY, PNG of the camera view or JSON with camera and annotation data. |

GLB files embed image textures and annotation metadata. JSON also includes annotation text. Review these files before sharing. Sensor write keys are excluded.

## How it works

The public studio runs COLMAP and ONNX Runtime through WebAssembly in local workers and saves projects to IndexedDB. See [how the public build works](docs/BROWSER.md#reconstruction).

In the server edition, the React and Three.js studio talks to one FastAPI instance. SQLite stores projects, accounts and a durable build queue. Each reconstruction runs in a separate, cancellable process.

1. Pillow checks the files, applies orientation, reads a focal-length hint and writes fresh RGB images and thumbnails without EXIF.
2. CPU COLMAP matches features and estimates cameras and sparse points. Architectural lines help orient the reconstruction upright.
3. Depth Anything V2 Small runs via ONNX Runtime. The worker fits relative depth to triangulated landmarks, refines it against neighboring views and fuses up to 24 selected depth maps into a volumetric distance field.
4. Marching cubes extracts the surface. The worker removes disconnected artifacts, projects visible photo textures and writes self-contained GLB and PLY files.
5. The studio loads project assets through owner-checked endpoints. It uses WebGL 2 with a CPU renderer for browsers where WebGL is unavailable.

The default Docker installation listens only on the local computer. Hosting it for other users requires a protected, persistent server with HTTPS. Review the [deployment notes](docs/SETUP.md#hosting-and-privacy) first.

[Setup, testing and configuration](docs/SETUP.md) · [Sensor API](docs/SENSORS.md) · [Dependencies and attribution](THIRD_PARTY.md)
