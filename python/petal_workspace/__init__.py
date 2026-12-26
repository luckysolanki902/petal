"""Launch the bundled Petal application without modifying the project's node_modules."""

import hashlib
import os
from importlib.metadata import version
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


def runtime(npm: str) -> Path:
    release = version("petal-workspace")
    package = Path(__file__).with_name(f"petal-workspace-{release}.tgz")
    digest = hashlib.sha256(package.read_bytes()).hexdigest()[:24]
    cache = Path.home() / ".cache" / "petal-workspace"
    cache.mkdir(parents=True, mode=0o700, exist_ok=True)
    target = cache / f"{release}-{digest}"
    entry = Path("node_modules/petal-workspace/bin/petal.mjs")
    if not (target / entry).is_file():
        with tempfile.TemporaryDirectory(dir=cache) as work:
            stage = Path(work) / "app"
            stage.mkdir()
            subprocess.run(
                [npm, "install", "--prefix", str(stage), "--no-audit", "--no-fund",
                 "--ignore-scripts", "--omit=dev", str(package)],
                cwd=stage, stdout=sys.stderr, check=True,
            )
            if not (stage / entry).is_file():
                raise RuntimeError("Incomplete Petal installation")
            try:
                stage.rename(target)
            except OSError:
                if not (target / entry).is_file():
                    raise
    return target / entry


def main():
    node, npm = shutil.which("node"), shutil.which("npm")
    if not node or not npm:
        sys.exit("Petal requires Node.js 22+ and npm on PATH.")
    try:
        subprocess.run([node, "-e", "process.exit(+process.versions.node.split('.')[0]<22?1:0)"],
                       check=True)
    except subprocess.CalledProcessError:
        sys.exit("Petal requires Node.js 22 or newer.")
    os.execv(node, [node, str(runtime(npm)), *sys.argv[1:]])
