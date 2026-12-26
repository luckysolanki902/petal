#!/usr/bin/env bash
set -eu
# Build the JS app and run verify:package first.
release=$(node -p 'require("./package.json").version')
grep -Fxq "version = \"$release\"" python/pyproject.toml
npm pack --ignore-scripts --pack-destination python/petal_workspace
python -m build python
python -m twine check --strict python/dist/*
python -m venv "$RUNNER_TEMP/petal-wheel"
"$RUNNER_TEMP/petal-wheel/bin/pip" install --no-deps python/dist/*.whl
test "$("$RUNNER_TEMP/petal-wheel/bin/petal" --version)" = "$release"
"$RUNNER_TEMP/petal-wheel/bin/petal" sessions tools
