#!/bin/sh
# Stamp a copy of the bundle with the version displayed by its backend.
set -eu
cd "$1"
dev=false
if [ -n "${PKG_VERSION_PRERELEASE:-}" ]; then dev=true; fi
sed -e "s|__PACKAGE_VERSION__|${PKG_VERSION_DISPLAY:?}|g" \
    -e "s|__PACKAGE_IS_DEV__|$dev|g" index.html > index.tmp
mv index.tmp index.html
