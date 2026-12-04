import { packager } from "@electron/packager";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const arch = process.argv[2] ?? process.arch;
if (process.platform !== "darwin" || !["arm64", "x64"].includes(arch) || process.argv.length > 3) {
  throw new Error("Run on macOS: npm run package:mac -- [arm64|x64]");
}

const root = fileURLToPath(new URL("..", import.meta.url));
const { productName, version } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const out = path.join(root, "release-mac", arch);
fs.mkdirSync(out, { recursive: true });
const stage = fs.mkdtempSync(path.join(out, ".stage-"));
const run = (tool, args) => execFileSync(tool, args, { stdio: "inherit" });

try {
  const iconset = path.join(stage, "AppIcon.iconset");
  const icon = path.join(stage, "AppIcon.icns");
  fs.mkdirSync(iconset);
  for (const size of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      const pixels = String(size * scale);
      const filename = `icon_${size}x${size}${scale === 2 ? "@2x" : ""}.png`;
      execFileSync("sips", ["-z", pixels, pixels, path.join(root, "resources/icon.png"), "--out", path.join(iconset, filename)]);
    }
  }
  run("iconutil", ["-c", "icns", iconset, "-o", icon]);

  const [appDir] = await packager({
    dir: root,
    name: productName,
    platform: "darwin",
    arch,
    out,
    download: { checksums: JSON.parse(fs.readFileSync(path.join(root, "node_modules/electron/checksums.json"), "utf8")) },
    overwrite: true,
    asar: true,
    prune: false,
    appVersion: version,
    buildVersion: version.split("-")[0],
    appBundleId: "com.andrewbabo.muse4ai",
    appCategoryType: "public.app-category.productivity",
    icon,
    extraResource: ["resources/icon.png", "resources/trayTemplate.png", "resources/trayTemplate@2x.png", "LICENSES/muse2api.txt", "LICENSES/VibesAI-api.txt"].map((file) => path.join(root, file)),
    ignore: (file) => file !== "" && !/^\/(package\.json$|dist(?:\/|$)|LICENSES(?:\/|$))/.test(file),
    osxSign: {
      identity: "-",
      identityValidation: false,
      preAutoEntitlements: false,
      continueOnError: false,
      // Ad-hoc signatures carry no Team ID for hardened runtime library validation.
      optionsForFile: () => ({ hardenedRuntime: false }),
    },
  });

  const app = path.join(appDir, `${productName}.app`);
  run("codesign", ["--verify", "--deep", "--strict", app]);
  const imageSource = path.join(stage, "image");
  fs.mkdirSync(imageSource);
  run("ditto", [app, path.join(imageSource, path.basename(app))]);
  fs.symlinkSync("/Applications", path.join(imageSource, "Applications"));

  const imageName = `${productName}-${version}-mac-${arch}.dmg`;
  const image = path.join(stage, imageName);
  run("hdiutil", ["create", "-srcfolder", imageSource, "-volname", productName, "-format", "UDZO", image]);
  const checksum = execFileSync("shasum", ["-a", "256", imageName], { cwd: stage });
  fs.writeFileSync(path.join(stage, `${imageName}.sha256.txt`), checksum);
  fs.renameSync(image, path.join(out, imageName));
  fs.renameSync(path.join(stage, `${imageName}.sha256.txt`), path.join(out, `${imageName}.sha256.txt`));
  console.log(path.join(out, imageName));
} finally {
  fs.rmSync(stage, { recursive: true, force: true });
}
